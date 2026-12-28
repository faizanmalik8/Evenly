-- People list (Step 1 of 2, NOTES.md 2026-12-28): private Favourites, Recent and Nicknames.
--
-- Design:
--   * saved_people: private to owner_id (RLS). Nobody else—including the saved person—can read it.
--     No direct insert/update/delete; all writes go through set_person_favorite / set_person_nickname.
--     Empty rows (is_favorite = false and nickname is null) are never kept.
--   * my_people(): single-query lookup returning everyone (except me) from non-deleted active or
--     archived groups where I am an active member (including former members), plus anyone I saved.
--     Recent (last_together_at) is calculated live from shared group join dates and shared
--     non-deleted bills (participants or funders). Phone is returned only when shares_group is true.
--   * Per-user advisory lock in set_person_favorite and set_person_nickname prevents concurrent
--     taps from exceeding the 50-favourite or 500-saved-people limits.
--   * Additive only: existing live app queries are unaffected.
--   * Every UPDATE and DELETE has a WHERE clause (required by Supabase pg-safeupdate).

-- ------------------------------------------------------------------ table

create table public.saved_people (
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  person_id   uuid not null references public.profiles (id) on delete cascade,
  is_favorite boolean not null default false,
  nickname    text check (
    nickname is null
    or (
      char_length(nickname) between 1 and 40
      and nickname = btrim(nickname, E' \t\r\n')
      and nickname !~ E'[\\x00-\\x1F\\x7F]'
    )
  ),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (owner_id, person_id),
  check (owner_id <> person_id),
  check (is_favorite or nickname is not null)
);

-- Needed for cascading deletes when a profile is removed.
create index saved_people_person_idx on public.saved_people (person_id);

-- --------------------------------------------------------------------- RLS

alter table public.saved_people enable row level security;

create policy "saved_people: owner reads own"
  on public.saved_people for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.saved_people from public, anon, authenticated;
grant select on public.saved_people to authenticated;

-- --------------------------------------------------------------- functions

-- Returns one row per person in the signed-in user's People list (never returns me).
-- Indexes used (all existing btree indexes; no new index needed on existing tables):
--   * my_groups:    group_members_user_idx (user_id), groups_pkey (id)
--   * group_people: group_members_pkey (group_id, user_id)
--   * my_bills:     expenses_group_idx (group_id, expense_date desc, created_at desc),
--                   expense_shares_pkey (expense_id, user_id),
--                   expense_payers_pkey (expense_id, user_id)
--   * bill_people:  expense_shares_pkey (expense_id, user_id),
--                   expense_payers_pkey (expense_id, user_id)
--   * saved:        saved_people_pkey (owner_id, person_id)
--   * final join:   profiles_pkey (id)
create function public.my_people()
returns table (
  person_id        uuid,
  full_name        text,
  phone            text,
  is_favorite      boolean,
  nickname         text,
  last_together_at timestamptz,
  shares_group     boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;

  return query
    with my_groups as (
      select gm.group_id, gm.joined_at as me_joined_at
        from public.group_members gm
        join public.groups g on g.id = gm.group_id
       where gm.user_id = uid
         and gm.status = 'active'
         and g.deleted_at is null
    ),
    group_people as (
      select them.user_id as person_id,
             max(greatest(mg.me_joined_at, them.joined_at)) as last_group_at
        from my_groups mg
        join public.group_members them on them.group_id = mg.group_id
       where them.user_id <> uid
       group by them.user_id
    ),
    my_bills as (
      select e.id as expense_id, e.created_at
        from my_groups mg
        join public.expenses e on e.group_id = mg.group_id
       where e.status <> 'deleted'
         and (
           exists (
             select 1 from public.expense_shares s
              where s.expense_id = e.id and s.user_id = uid
           )
           or exists (
             select 1 from public.expense_payers p
              where p.expense_id = e.id and p.user_id = uid
           )
         )
    ),
    bill_people as (
      select bp.user_id as person_id,
             max(bp.created_at) as last_bill_at
        from (
          select s.user_id, mb.created_at
            from my_bills mb
            join public.expense_shares s on s.expense_id = mb.expense_id
           where s.user_id <> uid
          union all
          select p.user_id, mb.created_at
            from my_bills mb
            join public.expense_payers p on p.expense_id = mb.expense_id
           where p.user_id <> uid
        ) bp
       group by bp.user_id
    ),
    saved as (
      select sp.person_id, sp.is_favorite, sp.nickname
        from public.saved_people sp
       where sp.owner_id = uid
    ),
    all_ids as (
      select gp.person_id from group_people gp
      union
      select sv.person_id from saved sv
    )
    select pr.id as person_id,
           pr.full_name,
           case when gp.person_id is not null then pr.phone else null end as phone,
           coalesce(sv.is_favorite, false) as is_favorite,
           sv.nickname,
           greatest(gp.last_group_at, bp.last_bill_at) as last_together_at,
           (gp.person_id is not null) as shares_group
      from all_ids a
      join public.profiles pr on pr.id = a.person_id
      left join group_people gp on gp.person_id = pr.id
      left join bill_people bp on bp.person_id = pr.id
      left join saved sv on sv.person_id = pr.id
     where pr.id <> uid;
end;
$$;

-- Star or unstar a person in my People list. Preserves nickname; deletes row if both become empty.
create function public.set_person_favorite(p_person uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  existing public.saved_people;
  fav_count integer;
  saved_count integer;
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  if p_person is null or p_person = uid then
    raise exception 'Choose someone else' using errcode = '22023';
  end if;
  if p_on is null then
    raise exception 'Choose whether to add or remove this favourite' using errcode = '22023';
  end if;

  -- Lock per user first so concurrent taps cannot exceed the 50 / 500 limits.
  perform pg_advisory_xact_lock(hashtextextended('evenly:saved_people:' || uid::text, 0));

  select * into existing
    from public.saved_people
   where owner_id = uid and person_id = p_person
     for update;

  if not found then
    if not public.shares_group_with(p_person) then
      raise exception 'Person not found' using errcode = '42501';
    end if;
    if not p_on then
      return;
    end if;

    select count(*) into fav_count
      from public.saved_people
     where owner_id = uid and is_favorite;
    if fav_count >= 50 then
      raise exception 'You can have up to 50 favourites. Remove one first.' using errcode = '22023';
    end if;

    select count(*) into saved_count
      from public.saved_people
     where owner_id = uid;
    if saved_count >= 500 then
      raise exception 'You can save up to 500 people.' using errcode = '22023';
    end if;

    insert into public.saved_people (owner_id, person_id, is_favorite, nickname)
    values (uid, p_person, true, null);
    return;
  end if;

  if existing.is_favorite = p_on then
    return;
  end if;

  if p_on then
    select count(*) into fav_count
      from public.saved_people
     where owner_id = uid and is_favorite;
    if fav_count >= 50 then
      raise exception 'You can have up to 50 favourites. Remove one first.' using errcode = '22023';
    end if;

    update public.saved_people
       set is_favorite = true, updated_at = now()
     where owner_id = uid and person_id = p_person;
  else
    if existing.nickname is null then
      delete from public.saved_people
       where owner_id = uid and person_id = p_person;
    else
      update public.saved_people
         set is_favorite = false, updated_at = now()
       where owner_id = uid and person_id = p_person;
    end if;
  end if;
end;
$$;

-- Set or clear a private nickname (1 to 40 chars, trimmed, no control chars). Preserves star.
create function public.set_person_nickname(p_person uuid, p_nickname text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  clean text := nullif(btrim(coalesce(p_nickname, ''), E' \t\r\n'), '');
  existing public.saved_people;
  saved_count integer;
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  if p_person is null or p_person = uid then
    raise exception 'Choose someone else' using errcode = '22023';
  end if;
  if clean is not null then
    if clean ~ E'[\\x00-\\x1F\\x7F]' then
      raise exception 'Nickname cannot contain line breaks or control characters' using errcode = '22023';
    end if;
    if char_length(clean) > 40 then
      raise exception 'Nickname can be at most 40 characters' using errcode = '22023';
    end if;
  end if;

  -- Lock per user first so concurrent taps cannot exceed the 500 saved-people limit.
  perform pg_advisory_xact_lock(hashtextextended('evenly:saved_people:' || uid::text, 0));

  select * into existing
    from public.saved_people
   where owner_id = uid and person_id = p_person
     for update;

  if not found then
    if not public.shares_group_with(p_person) then
      raise exception 'Person not found' using errcode = '42501';
    end if;
    if clean is null then
      return;
    end if;

    select count(*) into saved_count
      from public.saved_people
     where owner_id = uid;
    if saved_count >= 500 then
      raise exception 'You can save up to 500 people.' using errcode = '22023';
    end if;

    insert into public.saved_people (owner_id, person_id, is_favorite, nickname)
    values (uid, p_person, false, clean);
    return;
  end if;

  if existing.nickname is not distinct from clean then
    return;
  end if;

  if clean is null and not existing.is_favorite then
    delete from public.saved_people
     where owner_id = uid and person_id = p_person;
  else
    update public.saved_people
       set nickname = clean, updated_at = now()
     where owner_id = uid and person_id = p_person;
  end if;
end;
$$;

revoke execute on function public.my_people() from public, anon;
revoke execute on function public.set_person_favorite(uuid, boolean) from public, anon;
revoke execute on function public.set_person_nickname(uuid, text) from public, anon;
grant execute on function public.my_people() to authenticated;
grant execute on function public.set_person_favorite(uuid, boolean) to authenticated;
grant execute on function public.set_person_nickname(uuid, text) to authenticated;
