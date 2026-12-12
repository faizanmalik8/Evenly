-- Phase 3: Groups (Database-Schema.md sections 2, 4, 8, 9, 10; decisions in NOTES.md 2026-12-12).
-- Differences from the schema draft:
--   * join_group(code) is a Postgres security definer function, not an Edge Function
--   * all writes to groups / group_members go through the functions below (no direct writes)
--   * creator role passes to the longest-standing member when the creator leaves
-- Also widens Phase 1 read access: members of a shared group can see each other's
-- profile and payment methods (Friends were dropped, so groups are the only link).

create type public.group_status  as enum ('active', 'archived');
create type public.member_role   as enum ('creator', 'member');
create type public.member_status as enum ('active', 'left');

-- ------------------------------------------------------------------ tables

create table public.groups (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(btrim(name)) between 1 and 60),
  created_by   uuid not null references public.profiles (id),
  -- 10 characters, no look-alikes (no 0/O/1/I/L)
  join_code    text not null unique check (join_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$'),
  join_enabled boolean not null default true,
  status       public.group_status not null default 'active',
  created_at   timestamptz not null default now(),
  archived_at  timestamptz
);

create table public.group_members (
  group_id  uuid not null references public.groups (id) on delete cascade,
  user_id   uuid not null references public.profiles (id),
  role      public.member_role not null default 'member',
  status    public.member_status not null default 'active',
  joined_at timestamptz not null default now(),
  left_at   timestamptz,
  primary key (group_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id);

-- used to rate limit guessing of join codes
create table public.join_attempts (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  code_tried text not null,
  success    boolean not null,
  created_at timestamptz not null default now()
);
create index join_attempts_user_idx on public.join_attempts (user_id, created_at);

-- --------------------------------------------------------- access helpers
-- security definer so RLS policies can ask about membership without recursing.

create function public.is_group_member(p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members
     where group_id = p_group and user_id = (select auth.uid()) and status = 'active'
  );
$$;

-- True when the other user is (or was) in a group you are an active member of.
-- Former members stay visible so history can show their names.
create function public.shares_group_with(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.group_members me
      join public.group_members them on them.group_id = me.group_id
     where me.user_id = (select auth.uid()) and me.status = 'active'
       and them.user_id = p_user
  );
$$;

revoke execute on function public.is_group_member(uuid) from public, anon;
revoke execute on function public.shares_group_with(uuid) from public, anon;
grant execute on function public.is_group_member(uuid) to authenticated;
grant execute on function public.shares_group_with(uuid) to authenticated;

-- ---------------------------------------------------------------------- RLS

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.join_attempts enable row level security;

create policy "groups: members read"
  on public.groups for select to authenticated
  using (public.is_group_member(id));

create policy "group_members: members read"
  on public.group_members for select to authenticated
  using (public.is_group_member(group_id));

-- join_attempts: no policies, so nobody reads it directly.

revoke all on public.groups, public.group_members, public.join_attempts from anon;
revoke insert, update, delete, truncate on public.groups, public.group_members from authenticated;
revoke all on public.join_attempts from authenticated;
grant select on public.groups, public.group_members to authenticated;

create policy "profiles: group members read"
  on public.profiles for select to authenticated
  using (public.shares_group_with(id));

create policy "payment_methods: group members read"
  on public.payment_methods for select to authenticated
  using (public.shares_group_with(user_id));

-- ---------------------------------------------------------------- functions

-- Random 10-character code from 31 letters/digits. Uses gen_random_uuid() (cryptographically
-- random in Postgres 13+) as the byte source; bytes >= 248 are skipped so every character is
-- equally likely.
create function public.generate_join_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text := '';
  bytes bytea;
  b int;
  i int;
begin
  while char_length(code) < 10 loop
    bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    for i in 0..15 loop
      -- skip the 6 fixed version/variant bits' bytes (6 and 8)
      continue when i in (6, 8);
      b := get_byte(bytes, i);
      continue when b >= 248;
      code := code || substr(alphabet, (b % 31) + 1, 1);
      exit when char_length(code) = 10;
    end loop;
  end loop;
  return code;
end;
$$;

revoke execute on function public.generate_join_code() from public, anon, authenticated;

-- Creates a group with a fresh code; the caller becomes its creator.
create function public.create_group(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  gid uuid;
  tries int := 0;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  loop
    begin
      insert into public.groups (name, created_by, join_code)
      values (btrim(p_name), uid, public.generate_join_code())
      returning id into gid;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries >= 5 then raise; end if;
    end;
  end loop;
  insert into public.group_members (group_id, user_id, role) values (gid, uid, 'creator');
  return gid;
end;
$$;

-- Joins by code. Returns a status instead of raising, so the attempt log is always kept:
--   joined | already_member | not_found | paused | archived | rate_limited | invalid
-- Only not_found / invalid count as wrong codes for the limit (5 per minute, 20 per hour).
create function public.join_group(p_code text)
returns table (status text, group_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := (select auth.uid());
  code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  g public.groups;
  m public.group_members;
  wrong_minute int;
  wrong_hour int;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select count(*) filter (where a.created_at > now() - interval '1 minute'),
         count(*)
    into wrong_minute, wrong_hour
    from public.join_attempts a
   where a.user_id = uid and not a.success and a.created_at > now() - interval '1 hour';
  if wrong_minute >= 5 or wrong_hour >= 20 then
    return query select 'rate_limited'::text, null::uuid;
    return;
  end if;

  if code !~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$' then
    insert into public.join_attempts (user_id, code_tried, success) values (uid, left(code, 20), false);
    return query select 'invalid'::text, null::uuid;
    return;
  end if;

  select * into g from public.groups where join_code = code;
  if not found then
    insert into public.join_attempts (user_id, code_tried, success) values (uid, code, false);
    return query select 'not_found'::text, null::uuid;
    return;
  end if;

  select * into m from public.group_members gm where gm.group_id = g.id and gm.user_id = uid;
  if found and m.status = 'active' then
    insert into public.join_attempts (user_id, code_tried, success) values (uid, code, true);
    return query select 'already_member'::text, g.id;
    return;
  end if;

  if g.status = 'archived' then
    insert into public.join_attempts (user_id, code_tried, success) values (uid, code, true);
    return query select 'archived'::text, null::uuid;
    return;
  end if;
  if not g.join_enabled then
    insert into public.join_attempts (user_id, code_tried, success) values (uid, code, true);
    return query select 'paused'::text, null::uuid;
    return;
  end if;

  if found then
    -- Re-joining after leaving: counts as a new join (late joiners share only later expenses).
    update public.group_members gm
       set status = 'active', role = 'member', joined_at = now(), left_at = null
     where gm.group_id = g.id and gm.user_id = uid;
  else
    insert into public.group_members (group_id, user_id) values (g.id, uid);
  end if;
  insert into public.join_attempts (user_id, code_tried, success) values (uid, code, true);
  return query select 'joined'::text, g.id;
end;
$$;

-- Creator only: issues a new code; the old one stops working at once.
create function public.regenerate_join_code(p_group uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_code text;
  tries int := 0;
begin
  if not exists (
    select 1 from public.group_members
     where group_id = p_group and user_id = (select auth.uid()) and status = 'active' and role = 'creator'
  ) then
    raise exception 'Only the group creator can do this' using errcode = '42501';
  end if;
  loop
    begin
      update public.groups set join_code = public.generate_join_code()
       where id = p_group and status = 'active'
       returning join_code into new_code;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries >= 5 then raise; end if;
    end;
  end loop;
  if new_code is null then
    raise exception 'This group is archived' using errcode = '22023';
  end if;
  return new_code;
end;
$$;

-- Creator only: pause or resume joining.
create function public.set_join_enabled(p_group uuid, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.group_members
     where group_id = p_group and user_id = (select auth.uid()) and status = 'active' and role = 'creator'
  ) then
    raise exception 'Only the group creator can do this' using errcode = '42501';
  end if;
  update public.groups set join_enabled = p_enabled where id = p_group;
end;
$$;

-- Leaves a group. Phase 5 adds: only when your balance is zero.
-- If the creator leaves, the longest-standing active member becomes creator.
create function public.leave_group(p_group uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  was_creator boolean;
  heir uuid;
begin
  select role = 'creator' into was_creator
    from public.group_members
   where group_id = p_group and user_id = uid and status = 'active'
     for update;
  if not found then
    raise exception 'You are not a member of this group' using errcode = '42501';
  end if;
  update public.group_members
     set status = 'left', left_at = now(), role = 'member'
   where group_id = p_group and user_id = uid;
  if was_creator then
    select user_id into heir
      from public.group_members
     where group_id = p_group and status = 'active'
     order by joined_at, user_id
     limit 1;
    if heir is not null then
      update public.group_members set role = 'creator' where group_id = p_group and user_id = heir;
    end if;
  end if;
end;
$$;

revoke execute on function public.create_group(text) from public, anon;
revoke execute on function public.join_group(text) from public, anon;
revoke execute on function public.regenerate_join_code(uuid) from public, anon;
revoke execute on function public.set_join_enabled(uuid, boolean) from public, anon;
revoke execute on function public.leave_group(uuid) from public, anon;
grant execute on function public.create_group(text) to authenticated;
grant execute on function public.join_group(text) to authenticated;
grant execute on function public.regenerate_join_code(uuid) to authenticated;
grant execute on function public.set_join_enabled(uuid, boolean) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;

-- ---------------------------------------------------------------- realtime
-- Live updates for the members list and the group code (Realtime still applies RLS).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.groups, public.group_members;
  end if;
end;
$$;
