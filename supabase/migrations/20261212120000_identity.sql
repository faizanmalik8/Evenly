-- Phase 1: Identity. Profiles and payment methods (Database-Schema.md sections 2, 3, 8, 9).
-- Differences from the schema draft, decided 2026-12-12 (NOTES.md):
--   * no profiles.avatar_url (no profile photo)
--   * phone must be a Pakistani mobile in E.164 (+923XXXXXXXXX)
--   * payment_methods.account_holder is required
-- Read access is "yourself" only for now. Phase 2 (friends) and Phase 3 (groups) widen it.

create extension if not exists pgcrypto;

create type public.payment_method_type as enum ('bank', 'raast', 'jazzcash', 'easypaisa', 'other');

-- ---------------------------------------------------------------- profiles

create table public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  full_name      text not null check (char_length(btrim(full_name)) between 1 and 80),
  phone          text unique check (phone ~ '^\+923[0-9]{9}$'),  -- E.164, e.g. +923001234567
  phone_verified boolean not null default false,
  created_at     timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles: read own"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "profiles: update own"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Rows are created only by handle_new_user(). Users may change only their name and phone.
revoke all on public.profiles from anon;
revoke insert, update, delete, truncate on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

-- Creates the profile row when someone signs up. The name comes from the sign-up form
-- (user metadata full_name); falls back to the part of the email before the @.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    left(
      coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
        split_part(new.email, '@', 1),
        'Evenly user'
      ),
      80
    )
  );
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Accounts created before this migration (e.g. while testing) get a profile too.
insert into public.profiles (id, full_name)
select u.id,
       left(coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
                     split_part(u.email, '@', 1), 'Evenly user'), 80)
  from auth.users u
on conflict (id) do nothing;

-- --------------------------------------------------------- payment_methods

create table public.payment_methods (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  type           public.payment_method_type not null,
  title          text not null check (char_length(btrim(title)) between 1 and 60),
  account_holder text not null check (char_length(btrim(account_holder)) between 1 and 80),
  bank_name      text,                     -- kept from the schema; not shown in the app
  account_number text not null check (char_length(btrim(account_number)) between 1 and 34),
  is_default     boolean not null default false,
  created_at     timestamptz not null default now()
);

create unique index one_default_method on public.payment_methods (user_id) where is_default;
create index payment_methods_user_idx on public.payment_methods (user_id, created_at);

alter table public.payment_methods enable row level security;

create policy "payment_methods: read own"
  on public.payment_methods for select to authenticated
  using (user_id = (select auth.uid()));

create policy "payment_methods: insert own"
  on public.payment_methods for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "payment_methods: update own"
  on public.payment_methods for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "payment_methods: delete own"
  on public.payment_methods for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.payment_methods from anon;
revoke truncate on public.payment_methods from authenticated;

-- Keeps exactly one default per user:
--   * the first method a user adds becomes the default
--   * making a method the default clears the old default
create function public.payment_methods_keep_one_default()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and not exists (
    select 1 from public.payment_methods where user_id = new.user_id
  ) then
    new.is_default := true;
  end if;

  if new.is_default and (tg_op = 'INSERT' or not old.is_default) then
    update public.payment_methods
       set is_default = false
     where user_id = new.user_id
       and id <> new.id
       and is_default;
  end if;
  return new;
end;
$$;

create trigger payment_methods_keep_one_default
  before insert or update of is_default on public.payment_methods
  for each row execute function public.payment_methods_keep_one_default();

-- Deleting the default makes the oldest remaining method the default.
create function public.payment_methods_promote_default()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.is_default then
    update public.payment_methods
       set is_default = true
     where id = (
       select id from public.payment_methods
        where user_id = old.user_id
        order by created_at, id
        limit 1
     );
  end if;
  return old;
end;
$$;

create trigger payment_methods_promote_default
  after delete on public.payment_methods
  for each row execute function public.payment_methods_promote_default();
