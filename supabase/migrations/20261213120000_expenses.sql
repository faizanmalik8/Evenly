-- Phase 4 part A: Expenses (Database-Schema.md section 5; decisions in NOTES.md 2026-12-13).
-- Differences from the schema draft:
--   * expense_shares stores each person's exact share as a fraction (exact_numerator /
--     exact_denominator) and the rounded share_amount, instead of item_amount + extras_amount,
--     because shares are rounded once per person (rounding rule, NOTES 2026-12-13).
--   * expense_shares.custom_amount keeps the typed amount for custom splits; position keeps
--     the participant order used to break ties. expense_payers / expense_items have position too.
--   * all writes go through create_expense() (no direct writes); split_expense() fills shares
--     and debts and mirrors app/src/lib/split.ts.
--   * add_category() creates a personal category, or returns the existing one with that name.
--   * leave_group() now refuses while you owe or are owed money in the group (C6).
-- Change requests, edit history and delete (D8-D12) come in part B; locking (D10) in Phase 5.

create type public.split_mode     as enum ('equal', 'by_item', 'custom');
create type public.expense_status as enum ('open', 'locked', 'deleted');

-- ------------------------------------------------------------------ tables

create table public.categories (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid references public.profiles (id) on delete cascade, -- null = built-in
  name       text not null check (char_length(btrim(name)) between 1 and 30),
  icon       text,
  created_at timestamptz not null default now()
);
create unique index categories_name_idx
  on public.categories (coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(name)));

create table public.expenses (
  id             uuid primary key default gen_random_uuid(),
  group_id       uuid not null references public.groups (id) on delete cascade,
  title          text not null check (char_length(btrim(title)) between 1 and 80),
  category_id    uuid references public.categories (id),
  expense_date   date not null default current_date,
  split          public.split_mode not null,
  subtotal       integer not null check (subtotal > 0),
  tax_amount     integer not null default 0 check (tax_amount >= 0),
  service_charge integer not null default 0 check (service_charge >= 0),
  tip_amount     integer not null default 0 check (tip_amount >= 0),
  total_amount   integer generated always as (subtotal + tax_amount + service_charge + tip_amount) stored,
  status         public.expense_status not null default 'open',
  created_by     uuid not null references public.profiles (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (subtotal + tax_amount + service_charge + tip_amount <= 10000000)
);
create index expenses_group_idx on public.expenses (group_id, expense_date desc, created_at desc);
create index expenses_status_idx on public.expenses (status) where status <> 'deleted';

-- who paid, and how much (one or more funders)
create table public.expense_payers (
  expense_id  uuid not null references public.expenses (id) on delete cascade,
  user_id     uuid not null references public.profiles (id),
  amount_paid integer not null check (amount_paid > 0),
  position    integer not null,
  primary key (expense_id, user_id)
);

-- by_item mode only
create table public.expense_items (
  id         uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses (id) on delete cascade,
  position   integer not null,
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  price      integer not null check (price > 0)
);
create index expense_items_expense_idx on public.expense_items (expense_id);

create table public.expense_item_shares (
  item_id uuid not null references public.expense_items (id) on delete cascade,
  user_id uuid not null references public.profiles (id),
  primary key (item_id, user_id)
);

-- one row per participant: their final share of the expense
create table public.expense_shares (
  expense_id        uuid not null references public.expenses (id) on delete cascade,
  user_id           uuid not null references public.profiles (id),
  position          integer not null,
  custom_amount     integer check (custom_amount >= 0),      -- custom mode: the typed amount
  share_amount      integer not null default 0 check (share_amount >= 0),
  exact_numerator   numeric not null default 0,              -- exact share before rounding
  exact_denominator numeric not null default 1 check (exact_denominator > 0),
  primary key (expense_id, user_id)
);
create index expense_shares_user_idx on public.expense_shares (user_id, expense_id);

-- derived: who owes which funder for this expense (rebuilt by split_expense)
create table public.expense_debts (
  expense_id  uuid not null references public.expenses (id) on delete cascade,
  debtor_id   uuid not null references public.profiles (id),
  creditor_id uuid not null references public.profiles (id),
  amount      integer not null check (amount > 0),
  primary key (expense_id, debtor_id, creditor_id),
  check (debtor_id <> creditor_id)
);
create index expense_debts_debtor_idx on public.expense_debts (debtor_id);
create index expense_debts_creditor_idx on public.expense_debts (creditor_id);

insert into public.categories (owner_id, name, icon) values
  (null, 'Food', 'food'),
  (null, 'Groceries', 'groceries'),
  (null, 'Fuel', 'fuel'),
  (null, 'Travel', 'travel'),
  (null, 'Hotel', 'hotel'),
  (null, 'Shopping', 'shopping'),
  (null, 'Entertainment', 'entertainment'),
  (null, 'Other', 'other');

-- --------------------------------------------------------- access helpers

create function public.can_see_expense(p_expense uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.expenses e
     where e.id = p_expense and public.is_group_member(e.group_id)
  );
$$;
revoke execute on function public.can_see_expense(uuid) from public, anon;
grant execute on function public.can_see_expense(uuid) to authenticated;

-- ---------------------------------------------------------------- RLS

alter table public.categories          enable row level security;
alter table public.expenses            enable row level security;
alter table public.expense_payers      enable row level security;
alter table public.expense_items       enable row level security;
alter table public.expense_item_shares enable row level security;
alter table public.expense_shares      enable row level security;
alter table public.expense_debts       enable row level security;

create policy "categories: built-in, own, or used in my groups" on public.categories
  for select to authenticated
  using (
    owner_id is null
    or owner_id = (select auth.uid())
    or exists (select 1 from public.expenses e
                where e.category_id = categories.id and public.is_group_member(e.group_id))
  );

create policy "expenses: group members read" on public.expenses
  for select to authenticated using (public.is_group_member(group_id));
create policy "expense_payers: group members read" on public.expense_payers
  for select to authenticated using (public.can_see_expense(expense_id));
create policy "expense_items: group members read" on public.expense_items
  for select to authenticated using (public.can_see_expense(expense_id));
create policy "expense_item_shares: group members read" on public.expense_item_shares
  for select to authenticated
  using (exists (select 1 from public.expense_items i
                  where i.id = item_id and public.can_see_expense(i.expense_id)));
create policy "expense_shares: group members read" on public.expense_shares
  for select to authenticated using (public.can_see_expense(expense_id));
create policy "expense_debts: group members read" on public.expense_debts
  for select to authenticated using (public.can_see_expense(expense_id));

-- Reads only; every write goes through the functions below.
revoke all on public.categories, public.expenses, public.expense_payers, public.expense_items,
  public.expense_item_shares, public.expense_shares, public.expense_debts from anon;
revoke insert, update, delete, truncate on public.categories, public.expenses,
  public.expense_payers, public.expense_items, public.expense_item_shares,
  public.expense_shares, public.expense_debts from authenticated;
grant select on public.categories, public.expenses, public.expense_payers, public.expense_items,
  public.expense_item_shares, public.expense_shares, public.expense_debts to authenticated;

-- ------------------------------------------------------------- categories

create function public.add_category(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  clean text := btrim(coalesce(p_name, ''));
  found_id uuid;
begin
  if uid is null then
    raise exception 'Please log in again' using errcode = '42501';
  end if;
  if char_length(clean) not between 1 and 30 then
    raise exception 'A category name has 1 to 30 characters' using errcode = '22023';
  end if;
  select id into found_id from public.categories
   where (owner_id is null or owner_id = uid) and lower(btrim(name)) = lower(clean)
   order by owner_id nulls first limit 1;
  if found_id is not null then
    return found_id;
  end if;
  if (select count(*) from public.categories where owner_id = uid) >= 50 then
    raise exception 'You can have at most 50 categories of your own' using errcode = '22023';
  end if;
  insert into public.categories (owner_id, name) values (uid, clean) returning id into found_id;
  return found_id;
end;
$$;

-- ------------------------------------------------------------ split engine
-- Mirrors computeSplit() in app/src/lib/split.ts. Reads the stored expense, payers, items and
-- participants, then writes each participant's share and the expense's debts.
--  1. exact share = part of subtotal + (tax + service + tip) / n, as numerator / D
--  2. people who owe (not funders) round up
--  3. funders who took part share what is left (never below 0) by exact share, rounded down;
--     leftover rupees go to the funder who paid most (ties: participant order)
--  4. debts: each debtor owes each creditor in proportion to what the creditor is owed;
--     leftover rupees go to the largest creditor (ties: payer order)

create function public.split_expense(p_expense uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.expenses;
  n numeric;
  d numeric;
  extras numeric;
  owed_total numeric;
  rest numeric;
  weight_sum numeric;
  base_sum numeric;
  left_over numeric;
  funder_count numeric;
  credit_sum numeric;
  top_creditor uuid;
  r record;
begin
  select * into e from public.expenses where id = p_expense;
  select count(*) into n from public.expense_shares where expense_id = p_expense;
  extras := e.tax_amount + e.service_charge + e.tip_amount;

  -- common denominator
  d := n;
  if e.split = 'by_item' then
    for r in
      select count(*)::numeric as c from public.expense_item_shares s
        join public.expense_items i on i.id = s.item_id
       where i.expense_id = p_expense group by i.id
    loop
      d := lcm(d, r.c);
    end loop;
  end if;

  -- exact shares
  update public.expense_shares sh
     set exact_denominator = d,
         exact_numerator = div(extras * d, n) + case e.split
           when 'equal' then div(e.subtotal * d, n)
           when 'custom' then coalesce(sh.custom_amount, 0) * d
           else coalesce((
             select sum(div(i.price * d, (select count(*) from public.expense_item_shares c where c.item_id = i.id)))
               from public.expense_items i
               join public.expense_item_shares s on s.item_id = i.id and s.user_id = sh.user_id
              where i.expense_id = p_expense), 0)
         end
   where sh.expense_id = p_expense;

  -- people who owe: round up
  update public.expense_shares sh
     set share_amount = div(sh.exact_numerator + d - 1, d)
   where sh.expense_id = p_expense
     and not exists (select 1 from public.expense_payers p
                      where p.expense_id = p_expense and p.user_id = sh.user_id);

  -- funders who took part: share what is left
  select count(*) into funder_count
    from public.expense_shares sh
    join public.expense_payers p on p.expense_id = sh.expense_id and p.user_id = sh.user_id
   where sh.expense_id = p_expense;
  if funder_count > 0 then
    select coalesce(sum(share_amount), 0) into owed_total
      from public.expense_shares sh
     where sh.expense_id = p_expense
       and not exists (select 1 from public.expense_payers p
                        where p.expense_id = p_expense and p.user_id = sh.user_id);
    rest := greatest(e.total_amount - owed_total, 0);
    select coalesce(sum(sh.exact_numerator), 0) into weight_sum
      from public.expense_shares sh
      join public.expense_payers p on p.expense_id = sh.expense_id and p.user_id = sh.user_id
     where sh.expense_id = p_expense;

    update public.expense_shares sh
       set share_amount = case when weight_sum = 0 then 0 else div(rest * sh.exact_numerator, weight_sum) end
      from public.expense_payers p
     where sh.expense_id = p_expense and p.expense_id = p_expense and p.user_id = sh.user_id;

    select coalesce(sum(sh.share_amount), 0) into base_sum
      from public.expense_shares sh
      join public.expense_payers p on p.expense_id = sh.expense_id and p.user_id = sh.user_id
     where sh.expense_id = p_expense;
    left_over := rest - base_sum;

    update public.expense_shares sh
       set share_amount = sh.share_amount + div(left_over, funder_count)
           + case when ranked.rn <= mod(left_over, funder_count) then 1 else 0 end
      from (
        select sh2.user_id,
               row_number() over (order by p.amount_paid desc, sh2.position) as rn
          from public.expense_shares sh2
          join public.expense_payers p on p.expense_id = sh2.expense_id and p.user_id = sh2.user_id
         where sh2.expense_id = p_expense
      ) ranked
     where sh.expense_id = p_expense and sh.user_id = ranked.user_id;
  end if;

  -- debts
  delete from public.expense_debts where expense_id = p_expense;

  create temporary table if not exists pg_temp.split_net (user_id uuid, net numeric, pos integer)
    on commit drop;
  delete from pg_temp.split_net;
  insert into pg_temp.split_net (user_id, net, pos)
  select u.user_id,
         coalesce((select amount_paid from public.expense_payers p
                    where p.expense_id = p_expense and p.user_id = u.user_id), 0)
       - coalesce((select share_amount from public.expense_shares s
                    where s.expense_id = p_expense and s.user_id = u.user_id), 0),
         coalesce((select position from public.expense_payers p
                    where p.expense_id = p_expense and p.user_id = u.user_id), 2147483647)
    from (select user_id from public.expense_shares where expense_id = p_expense
          union
          select user_id from public.expense_payers where expense_id = p_expense) u;

  select coalesce(sum(net), 0) into credit_sum from pg_temp.split_net where net > 0;
  select user_id into top_creditor from pg_temp.split_net where net > 0
   order by net desc, pos limit 1;
  if credit_sum = 0 or top_creditor is null then
    return;
  end if;

  for r in select user_id, -net as owes from pg_temp.split_net where net < 0 loop
    insert into public.expense_debts (expense_id, debtor_id, creditor_id, amount)
    select p_expense, r.user_id, x.user_id, x.amount
      from (
        select c.user_id,
               div(r.owes * c.net, credit_sum)
             + case when c.user_id = top_creditor
                    then r.owes - (select sum(div(r.owes * c2.net, credit_sum))
                                     from pg_temp.split_net c2 where c2.net > 0)
                    else 0 end as amount
          from pg_temp.split_net c
         where c.net > 0
      ) x
     where x.amount > 0;
  end loop;
end;
$$;
revoke execute on function public.split_expense(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------ add expense
-- p_expense: { group_id, title, category_id, expense_date, split, subtotal, tax_amount,
--   service_charge, tip_amount, participants: [uuid], payers: [{ user_id, amount }],
--   items: [{ name, price, sharers: [uuid] }], custom: { uuid: amount } }

create function public.create_expense(p_expense jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  g_id uuid;
  g_status public.group_status;
  mode public.split_mode;
  sub integer;
  tax integer;
  svc integer;
  tip integer;
  total bigint;
  cat uuid;
  edate date;
  participants uuid[];
  payer_ids uuid[];
  new_id uuid;
  item jsonb;
  item_id uuid;
  item_sharers uuid[];
  pos integer;
  amt integer;
  sum_check bigint;
begin
  if uid is null then
    raise exception 'Please log in again' using errcode = '42501';
  end if;

  -- numbers must be whole rupees: jsonb numbers like 10.5 fail the ::integer casts below
  begin
    g_id := (p_expense ->> 'group_id')::uuid;
    mode := (p_expense ->> 'split')::public.split_mode;
    sub := (p_expense ->> 'subtotal')::integer;
    tax := coalesce((p_expense ->> 'tax_amount')::integer, 0);
    svc := coalesce((p_expense ->> 'service_charge')::integer, 0);
    tip := coalesce((p_expense ->> 'tip_amount')::integer, 0);
    cat := nullif(p_expense ->> 'category_id', '')::uuid;
    edate := coalesce((p_expense ->> 'expense_date')::date, current_date);
    select coalesce(array_agg(x::uuid order by o), '{}') into participants
      from jsonb_array_elements_text(coalesce(p_expense -> 'participants', '[]')) with ordinality as t(x, o);
    select coalesce(array_agg((x ->> 'user_id')::uuid order by o), '{}') into payer_ids
      from jsonb_array_elements(coalesce(p_expense -> 'payers', '[]')) with ordinality as t(x, o);
  exception when others then
    raise exception 'Some details of this expense are not valid. Amounts must be whole rupees.'
      using errcode = '22023';
  end;

  select status into g_status from public.groups where id = g_id;
  if g_status is null or not public.is_group_member(g_id) then
    raise exception 'You are not a member of this group' using errcode = '42501';
  end if;
  if g_status <> 'active' then
    raise exception 'This group is archived' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_expense ->> 'title', ''))) not between 1 and 80 then
    raise exception 'Give the expense a title (up to 80 characters)' using errcode = '22023';
  end if;
  if edate < date '2020-01-01' or edate > current_date + 1 then
    raise exception 'Choose a date that is not in the future' using errcode = '22023';
  end if;
  if sub is null or sub <= 0 then
    raise exception 'Enter the bill amount' using errcode = '22023';
  end if;
  if tax < 0 or svc < 0 or tip < 0 then
    raise exception 'Tax, service charge and tip must be 0 or more' using errcode = '22023';
  end if;
  total := sub::bigint + tax + svc + tip;
  if total > 10000000 then
    raise exception 'The bill can be at most Rs 1,00,00,000' using errcode = '22023';
  end if;
  if cat is not null and not exists (
    select 1 from public.categories where id = cat and (owner_id is null or owner_id = uid)
  ) then
    raise exception 'Choose one of your categories' using errcode = '22023';
  end if;

  -- people
  if cardinality(participants) = 0 then
    raise exception 'Choose who took part' using errcode = '22023';
  end if;
  if cardinality(payer_ids) = 0 then
    raise exception 'Choose who paid' using errcode = '22023';
  end if;
  if (select count(distinct x) from unnest(participants) x) <> cardinality(participants)
     or (select count(distinct x) from unnest(payer_ids) x) <> cardinality(payer_ids) then
    raise exception 'Someone is listed twice' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(participants || payer_ids) x
     where not exists (select 1 from public.group_members m
                        where m.group_id = g_id and m.user_id = x and m.status = 'active')
  ) then
    raise exception 'Everyone on the bill must be a current member of the group' using errcode = '22023';
  end if;
  begin
    select sum((x ->> 'amount')::integer) into sum_check
      from jsonb_array_elements(p_expense -> 'payers') x;
    if exists (select 1 from jsonb_array_elements(p_expense -> 'payers') x
                where (x ->> 'amount')::integer <= 0) then
      raise exception using errcode = '22023';
    end if;
  exception when others then
    raise exception 'Each funder must have paid a whole amount above Rs 0' using errcode = '22023';
  end;
  if sum_check <> total then
    raise exception 'What the funders paid must add up to the total' using errcode = '22023';
  end if;

  insert into public.expenses (group_id, title, category_id, expense_date, split, subtotal,
                               tax_amount, service_charge, tip_amount, created_by)
  values (g_id, btrim(p_expense ->> 'title'), cat, edate, mode, sub, tax, svc, tip, uid)
  returning id into new_id;

  insert into public.expense_payers (expense_id, user_id, amount_paid, position)
  select new_id, (x ->> 'user_id')::uuid, (x ->> 'amount')::integer, o::integer
    from jsonb_array_elements(p_expense -> 'payers') with ordinality as t(x, o);

  insert into public.expense_shares (expense_id, user_id, position)
  select new_id, x, o::integer from unnest(participants) with ordinality as t(x, o);

  if mode = 'custom' then
    begin
      for pos in 1 .. cardinality(participants) loop
        amt := (p_expense -> 'custom' ->> participants[pos]::text)::integer;
        if amt is null or amt < 0 then
          raise exception using errcode = '22023';
        end if;
        update public.expense_shares set custom_amount = amt
         where expense_id = new_id and user_id = participants[pos];
      end loop;
    exception when others then
      raise exception 'Enter a whole amount (0 or more) for each person' using errcode = '22023';
    end;
    if exists (select 1 from jsonb_object_keys(coalesce(p_expense -> 'custom', '{}')) k
                where not (k::uuid = any (participants))) then
      raise exception 'Amounts can only be for people who took part' using errcode = '22023';
    end if;
    if (select sum(custom_amount) from public.expense_shares where expense_id = new_id) <> sub then
      raise exception 'The amounts must add up to the bill before tax and tip' using errcode = '22023';
    end if;
  end if;

  if mode = 'by_item' then
    if jsonb_array_length(coalesce(p_expense -> 'items', '[]')) not between 1 and 100 then
      raise exception 'Add between 1 and 100 items' using errcode = '22023';
    end if;
    pos := 0;
    for item in select x from jsonb_array_elements(p_expense -> 'items') x loop
      pos := pos + 1;
      begin
        amt := (item ->> 'price')::integer;
        select coalesce(array_agg(s::uuid), '{}') into item_sharers
          from jsonb_array_elements_text(coalesce(item -> 'sharers', '[]')) s;
      exception when others then
        raise exception 'Each item needs a whole price' using errcode = '22023';
      end;
      if amt is null or amt <= 0 then
        raise exception 'Each item needs a price above Rs 0' using errcode = '22023';
      end if;
      if char_length(btrim(coalesce(item ->> 'name', ''))) not between 1 and 60 then
        raise exception 'Each item needs a name (up to 60 characters)' using errcode = '22023';
      end if;
      if cardinality(item_sharers) = 0
         or (select count(distinct s) from unnest(item_sharers) s) <> cardinality(item_sharers)
         or not (item_sharers <@ participants) then
        raise exception 'Each item must be shared by people who took part' using errcode = '22023';
      end if;
      insert into public.expense_items (expense_id, position, name, price)
      values (new_id, pos, btrim(item ->> 'name'), amt) returning id into item_id;
      insert into public.expense_item_shares (item_id, user_id)
      select item_id, s from unnest(item_sharers) s;
    end loop;
    if (select sum(price) from public.expense_items where expense_id = new_id) <> sub then
      raise exception 'Item prices must add up to the bill before tax and tip' using errcode = '22023';
    end if;
    if exists (
      select 1 from unnest(participants) x
       where not exists (select 1 from public.expense_item_shares s
                           join public.expense_items i on i.id = s.item_id
                          where i.expense_id = new_id and s.user_id = x)
    ) then
      raise exception 'Everyone who took part needs at least one item' using errcode = '22023';
    end if;
  end if;

  perform public.split_expense(new_id);
  return new_id;
end;
$$;

-- --------------------------------------------------------------- leave rule
-- C6: you can leave only when you owe nobody and nobody owes you in this group.
-- Phase 5 will subtract confirmed payments here.

create or replace function public.leave_group(p_group uuid)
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
  if exists (
    select 1
      from public.expense_debts dd
      join public.expenses e on e.id = dd.expense_id
     where e.group_id = p_group and e.status <> 'deleted'
       and (dd.debtor_id = uid or dd.creditor_id = uid)
     group by case when dd.debtor_id = uid then dd.creditor_id else dd.debtor_id end
    having sum(case when dd.creditor_id = uid then dd.amount else -dd.amount end) <> 0
  ) then
    raise exception 'You can leave once your balance in this group is zero'
      using errcode = 'P0001', hint = 'balance_not_zero';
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

revoke execute on function public.add_category(text) from public, anon;
revoke execute on function public.create_expense(jsonb) from public, anon;
revoke execute on function public.leave_group(uuid) from public, anon;
grant execute on function public.add_category(text) to authenticated;
grant execute on function public.create_expense(jsonb) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;

-- ---------------------------------------------------------------- realtime
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.expenses;
  end if;
end;
$$;
