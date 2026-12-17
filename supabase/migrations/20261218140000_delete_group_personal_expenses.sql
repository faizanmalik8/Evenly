-- Extras after Phase 7 (user requests, NOTES.md 2026-12-18):
--   1. Delete or hide an archived group.
--   2. Personal expenses: my own spending outside any group, counted in My Spending.
--
-- Decisions (user):
--   * The creator can delete an ARCHIVED group (archiving already needs every balance at zero and
--     nothing waiting). It disappears for every member and can't be opened again.
--   * Any member can hide an archived group from their own list (and show it again).
--   * A deleted group's bills still count in each member's My Spending (like leaving).
--   * A personal expense has a title, amount, category, date and optional note. Only its owner
--     sees it; they can edit or delete it any time.
--
-- Delete is a soft delete (groups.deleted_at): rows stay so My Spending history stays correct,
-- but is_group_member() is false for a deleted group, so every RLS rule hides it, its bills,
-- payments and members, and every function refuses to touch it.

-- ------------------------------------------------------------------ groups

alter table public.groups add column deleted_at timestamptz;
alter table public.group_members add column hidden_at timestamptz;

create or replace function public.is_group_member(p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.group_members gm
      join public.groups g on g.id = gm.group_id
     where gm.group_id = p_group and gm.user_id = (select auth.uid())
       and gm.status = 'active' and g.deleted_at is null
  );
$$;

-- People you were only in deleted groups with are no longer visible (profiles, payment methods).
create or replace function public.shares_group_with(p_user uuid)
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
      join public.groups g on g.id = me.group_id
     where me.user_id = (select auth.uid()) and me.status = 'active'
       and them.user_id = p_user and g.deleted_at is null
  );
$$;

-- The creator deletes an archived, settled group for everyone.
create function public.delete_group(p_group uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  g public.groups;
begin
  select * into g from public.groups where id = p_group for update;
  if not found or not public.is_group_member(p_group) then
    raise exception 'Group not found' using errcode = '42501';
  end if;
  if not exists (select 1 from public.group_members
                  where group_id = p_group and user_id = uid and status = 'active'
                    and role = 'creator') then
    raise exception 'Only the group creator can delete the group' using errcode = '42501';
  end if;
  if g.status <> 'archived' then
    raise exception 'Archive the group first. A group can be deleted only when everyone is settled'
      using errcode = '22023';
  end if;
  -- archiving already required this; checked again so a delete can never hide open money
  if exists (select 1 from public.pair_balances where group_id = p_group and a_owes_b <> 0)
     or exists (select 1 from public.payments where group_id = p_group and status = 'pending') then
    raise exception 'Someone still owes money in this group' using errcode = '22023';
  end if;
  update public.groups set deleted_at = now(), join_enabled = false where id = p_group;
end;
$$;

-- Any member hides an archived group from their own list, or shows it again.
create function public.set_group_hidden(p_group uuid, p_hidden boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if not public.is_group_member(p_group) then
    raise exception 'Group not found' using errcode = '42501';
  end if;
  if p_hidden and (select status from public.groups where id = p_group) <> 'archived' then
    raise exception 'Only archived groups can be hidden' using errcode = '22023';
  end if;
  update public.group_members
     set hidden_at = case when p_hidden then now() end
   where group_id = p_group and user_id = uid;
end;
$$;

revoke execute on function public.delete_group(uuid) from public, anon;
revoke execute on function public.set_group_hidden(uuid, boolean) from public, anon;
grant execute on function public.delete_group(uuid) to authenticated;
grant execute on function public.set_group_hidden(uuid, boolean) to authenticated;

-- ------------------------------------------------------------------ personal expenses

create table public.personal_expenses (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title        text not null check (char_length(btrim(title)) between 1 and 80),
  amount       integer not null check (amount > 0 and amount <= 10000000),
  category_id  uuid references public.categories (id) on delete set null,
  expense_date date not null default current_date check (expense_date >= date '2000-01-01'),
  note         text check (char_length(note) <= 200),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index personal_expenses_user_idx on public.personal_expenses (user_id, expense_date desc);

alter table public.personal_expenses enable row level security;

-- Only your own, and only a category you may use (built-in or your own).
create policy "personal_expenses: own read" on public.personal_expenses
  for select to authenticated using (user_id = (select auth.uid()));
create policy "personal_expenses: own insert" on public.personal_expenses
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (category_id is null or exists (
      select 1 from public.categories c
       where c.id = category_id and (c.owner_id is null or c.owner_id = (select auth.uid()))))
  );
create policy "personal_expenses: own update" on public.personal_expenses
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (category_id is null or exists (
      select 1 from public.categories c
       where c.id = category_id and (c.owner_id is null or c.owner_id = (select auth.uid()))))
  );
create policy "personal_expenses: own delete" on public.personal_expenses
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.personal_expenses from public, anon;
grant select, insert, delete on public.personal_expenses to authenticated;
grant update (title, amount, category_id, expense_date, note) on public.personal_expenses
  to authenticated;

create function public.personal_expenses_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger personal_expenses_touch
  before update on public.personal_expenses
  for each row execute function public.personal_expenses_touch();

-- ------------------------------------------------------------------ My Spending

-- Now also returns personal expenses (kind = 'personal') and says when a group was deleted.
drop function public.my_spending(date, date);

create function public.my_spending(p_from date, p_to date)
returns table (
  kind          text,          -- 'group' or 'personal'
  expense_id    uuid,          -- the bill, or the personal expense
  group_id      uuid,          -- null for personal
  group_name    text,          -- null for personal
  title         text,
  expense_date  date,
  category_id   uuid,
  category_name text,
  category_icon text,
  share_amount  integer,       -- my share of the bill, or the personal amount
  note          text,          -- personal only
  can_open      boolean,       -- group bill I can still open (not left, not deleted)
  group_deleted boolean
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
    raise exception 'Please log in again' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'Choose up to about a year of months' using errcode = '22023';
  end if;
  return query
    select x.kind, x.expense_id, x.group_id, x.group_name, x.title, x.expense_date,
           x.category_id, x.category_name, x.category_icon, x.share_amount, x.note, x.can_open,
           x.group_deleted
      from (
      select 'group'::text, e.id, e.group_id, g.name, e.title, e.expense_date, e.category_id,
             c.name, c.icon, s.share_amount, null::text,
             public.is_group_member(e.group_id), g.deleted_at is not null, e.created_at
        from public.expense_shares s
        join public.expenses e on e.id = s.expense_id
        join public.groups g on g.id = e.group_id
        left join public.categories c on c.id = e.category_id
       where s.user_id = uid
         and s.share_amount > 0
         and e.status <> 'deleted'
         and e.expense_date between p_from and p_to
      union all
      select 'personal'::text, p.id, null::uuid, null::text, p.title, p.expense_date,
             p.category_id, c.name, c.icon, p.amount, p.note, false, false, p.created_at
        from public.personal_expenses p
        left join public.categories c on c.id = p.category_id
       where p.user_id = uid
         and p.expense_date between p_from and p_to
    ) x (kind, expense_id, group_id, group_name, title, expense_date, category_id, category_name,
         category_icon, share_amount, note, can_open, group_deleted, created_at)
    order by x.expense_date desc, x.created_at desc, x.expense_id;
end;
$$;

revoke execute on function public.my_spending(date, date) from public, anon;
grant execute on function public.my_spending(date, date) to authenticated;
