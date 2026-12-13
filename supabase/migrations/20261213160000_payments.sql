-- Phase 5 part A: payments, balances, bill lock, leave rule and archive
-- (Feature List C6, C7, C8, D10, E1-E5, E7; Database-Schema.md section 6; NOTES.md 2026-12-13
-- Phase 5 decisions).
--
-- Rules:
--   * A payment belongs to one group and goes from the person who owes to one funder in it.
--   * "I paid" can be at most what you owe that person in that group now, minus your other
--     payments to them that are still waiting. Partial payments are fine.
--   * The payer can cancel while it waits. The funder confirms, or rejects with a reason.
--   * On confirm the money is counted against the payer's bills with that funder in that group,
--     oldest first (payment_allocations), and every bill that receives money locks (D10).
--   * Leaving needs a zero balance with everyone and no payment waiting; only the creator can
--     archive, when every balance is zero and nothing waits.
--
-- Differences from the schema draft:
--   * payment_status also has 'cancelled' (the payer withdrew it).
--   * payments keep both accounts (the payer's 'from' and the funder's 'to') as ids plus a text
--     copy, so the record still reads correctly if a method is later edited or deleted.
--   * ledger_adjustments is not created: Simplify is preview only in v1 (NOTES 2026-12-13), so
--     pair_balances has no adjustments part.
--   * Bill lock is done in confirm_payment(), not a trigger, so history says who confirmed.

create type public.payment_status as enum ('pending', 'confirmed', 'rejected', 'cancelled');

-- ------------------------------------------------------------------ tables

create table public.payments (
  id              uuid primary key default gen_random_uuid(),
  group_id        uuid not null references public.groups (id) on delete cascade,
  payer_id        uuid not null references public.profiles (id),   -- the person who owes and paid
  receiver_id     uuid not null references public.profiles (id),   -- the funder
  amount          integer not null check (amount > 0 and amount <= 10000000),
  from_method_id  uuid references public.payment_methods (id) on delete set null,
  from_method     text check (char_length(from_method) <= 120),   -- e.g. "My JazzCash · 03001234567"
  to_method_id    uuid references public.payment_methods (id) on delete set null,
  to_method       text check (char_length(to_method) <= 120),
  note            text check (char_length(note) <= 200),
  status          public.payment_status not null default 'pending',
  reject_reason   text check (char_length(reject_reason) <= 200),
  created_at      timestamptz not null default now(),
  responded_at    timestamptz,
  check (payer_id <> receiver_id)
);
create index payments_group_status_idx on public.payments (group_id, status);
create index payments_receiver_status_idx on public.payments (receiver_id, status);
create index payments_payer_idx on public.payments (payer_id, status);

-- which bills a confirmed payment covers (oldest first)
create table public.payment_allocations (
  payment_id uuid not null references public.payments (id) on delete cascade,
  expense_id uuid not null references public.expenses (id) on delete cascade,
  amount     integer not null check (amount > 0),
  primary key (payment_id, expense_id)
);
create index payment_allocations_expense_idx on public.payment_allocations (expense_id);

alter table public.payments            enable row level security;
alter table public.payment_allocations enable row level security;

-- C7: the group dashboard shows everyone's payment status, so members read the group's payments.
create policy "payments: members read"
  on public.payments for select to authenticated
  using (public.is_group_member(group_id));

create policy "payment_allocations: members read"
  on public.payment_allocations for select to authenticated
  using (public.can_see_expense(expense_id));

revoke all on public.payments, public.payment_allocations from anon;
revoke insert, update, delete, truncate on public.payments, public.payment_allocations from authenticated;
grant select on public.payments, public.payment_allocations to authenticated;

-- ------------------------------------------------------------------- views
-- Balances are always calculated from bills and confirmed payments, so they cannot drift (E1).

-- One row per pair of people in a group: positive a_owes_b means user_a owes user_b.
create view public.pair_balances with (security_invoker = true) as
select group_id,
       least(debtor_id, creditor_id)    as user_a,
       greatest(debtor_id, creditor_id) as user_b,
       sum(case when debtor_id < creditor_id then amount else -amount end)::integer as a_owes_b
from (
  select e.group_id, d.debtor_id, d.creditor_id, d.amount
    from public.expense_debts d
    join public.expenses e on e.id = d.expense_id
   where e.status <> 'deleted'
  union all
  select group_id, payer_id, receiver_id, -amount
    from public.payments
   where status = 'confirmed'
) t
group by group_id, least(debtor_id, creditor_id), greatest(debtor_id, creditor_id);

-- Each member's overall position: positive = is owed money, negative = owes money.
create view public.group_member_balances with (security_invoker = true) as
select group_id, user_id, sum(net)::integer as net
from (
  select group_id, user_a as user_id, -a_owes_b as net from public.pair_balances
  union all
  select group_id, user_b as user_id,  a_owes_b as net from public.pair_balances
) t
group by group_id, user_id;

grant select on public.pair_balances, public.group_member_balances to authenticated;
revoke all on public.pair_balances, public.group_member_balances from anon;

-- --------------------------------------------------------------- functions

-- What p_debtor owes p_creditor in a group now (negative: the creditor owes the debtor). Internal.
create function public.pair_owed(p_group uuid, p_debtor uuid, p_creditor uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(case when user_a = p_debtor then a_owes_b else -a_owes_b end), 0)::integer
    from public.pair_balances
   where group_id = p_group
     and least(p_debtor, p_creditor) = user_a
     and greatest(p_debtor, p_creditor) = user_b;
$$;
revoke execute on function public.pair_owed(uuid, uuid, uuid) from public, anon, authenticated;

-- "Account title · number" copy of a saved method that must belong to p_owner.
create function public.method_label(p_method uuid, p_owner uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  m public.payment_methods;
begin
  if p_method is null then
    return null;
  end if;
  select * into m from public.payment_methods where id = p_method;
  if not found or m.user_id <> p_owner then
    raise exception 'That payment account was not found' using errcode = '22023';
  end if;
  return left(m.title || ' · ' || m.account_number, 120);
end;
$$;
revoke execute on function public.method_label(uuid, uuid) from public, anon, authenticated;

-- E3 "I paid": the payer records money sent outside the app. Returns the payment id.
create function public.record_payment(
  p_group uuid,
  p_receiver uuid,
  p_amount integer,
  p_from_method uuid default null,
  p_to_method uuid default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  g public.groups;
  owed integer;
  waiting integer;
  note text := nullif(btrim(coalesce(p_note, '')), '');
  new_id uuid;
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  select * into g from public.groups where id = p_group;
  if not found or not exists (
    select 1 from public.group_members
     where group_id = p_group and user_id = uid and status = 'active'
  ) then
    raise exception 'You are not a member of this group' using errcode = '42501';
  end if;
  if g.status = 'archived' then
    raise exception 'This group is archived' using errcode = '22023';
  end if;
  if p_receiver is null or p_receiver = uid then
    raise exception 'Choose who you paid' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Enter the amount you paid' using errcode = '22023';
  end if;
  if char_length(coalesce(note, '')) > 200 then
    raise exception 'The note can be at most 200 characters' using errcode = '22023';
  end if;

  -- one payer at a time per pair, so two quick taps cannot both pass the limit below
  perform pg_advisory_xact_lock(hashtextextended(p_group::text || uid::text || p_receiver::text, 0));

  owed := public.pair_owed(p_group, uid, p_receiver);
  select coalesce(sum(amount), 0) into waiting
    from public.payments
   where group_id = p_group and payer_id = uid and receiver_id = p_receiver and status = 'pending';
  if owed - waiting <= 0 then
    raise exception 'You don''t owe this person anything here right now' using errcode = '22023';
  end if;
  if p_amount > owed - waiting then
    raise exception 'You can record at most Rs % (what you owe now, minus payments still waiting)',
      to_char(owed - waiting, 'FM999,999,999') using errcode = '22023';
  end if;

  insert into public.payments
    (group_id, payer_id, receiver_id, amount, from_method_id, from_method, to_method_id, to_method, note)
  values
    (p_group, uid, p_receiver, p_amount,
     p_from_method, public.method_label(p_from_method, uid),
     p_to_method, public.method_label(p_to_method, p_receiver),
     note)
  returning id into new_id;
  return new_id;
end;
$$;

-- The payer withdraws a payment that is still waiting.
create function public.cancel_payment(p_payment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  p public.payments;
begin
  select * into p from public.payments where id = p_payment for update;
  if not found or p.payer_id is distinct from uid then
    raise exception 'Only the person who paid can cancel this' using errcode = '42501';
  end if;
  if p.status <> 'pending' then
    raise exception 'This payment was already answered' using errcode = '22023';
  end if;
  update public.payments set status = 'cancelled', responded_at = now() where id = p_payment;
end;
$$;

-- E4: the funder confirms (the balance clears, bills lock) or rejects with a reason.
-- Returns 'confirmed' or 'rejected'.
create function public.respond_payment(p_payment uuid, p_confirm boolean, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  p public.payments;
  reason text := nullif(btrim(coalesce(p_reason, '')), '');
  owed integer;
  left_amt integer;
  take integer;
  b record;
begin
  select * into p from public.payments where id = p_payment for update;
  if not found or p.receiver_id is distinct from uid then
    raise exception 'Only the person who was paid can answer this' using errcode = '42501';
  end if;
  if p.status <> 'pending' then
    raise exception 'This payment was already answered' using errcode = '22023';
  end if;

  if not p_confirm then
    if reason is null then
      raise exception 'Say why you are rejecting it' using errcode = '22023';
    end if;
    if char_length(reason) > 200 then
      raise exception 'The reason can be at most 200 characters' using errcode = '22023';
    end if;
    update public.payments
       set status = 'rejected', reject_reason = reason, responded_at = now()
     where id = p_payment;
    return 'rejected';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p.group_id::text || p.payer_id::text || p.receiver_id::text, 0));
  owed := public.pair_owed(p.group_id, p.payer_id, p.receiver_id);
  if p.amount > owed then
    raise exception 'This is more than they owe you now (Rs %). A bill may have changed: reject it and ask them to send the right amount.',
      to_char(greatest(owed, 0), 'FM999,999,999') using errcode = '22023';
  end if;

  -- Count it against the payer's bills with this funder, oldest first. Each bill gets at most
  -- what is still unpaid on it between these two people.
  left_amt := p.amount;
  for b in
    select d.expense_id,
           d.amount - coalesce((
             select sum(a.amount)
               from public.payment_allocations a
               join public.payments q on q.id = a.payment_id
              where a.expense_id = d.expense_id
                and q.payer_id = p.payer_id and q.receiver_id = p.receiver_id
                and q.status = 'confirmed'
           ), 0) as unpaid
      from public.expense_debts d
      join public.expenses e on e.id = d.expense_id
     where e.group_id = p.group_id and e.status <> 'deleted'
       and d.debtor_id = p.payer_id and d.creditor_id = p.receiver_id
     order by e.expense_date, e.created_at, e.id
  loop
    exit when left_amt = 0;
    continue when b.unpaid <= 0;
    take := least(b.unpaid, left_amt);
    insert into public.payment_allocations (payment_id, expense_id, amount)
    values (p.id, b.expense_id, take);
    left_amt := left_amt - take;

    -- D10: a bill locks once a confirmed payment counts against it
    update public.expenses set status = 'locked' where id = b.expense_id and status = 'open';
    if found then
      update public.expense_change_requests
         set status = 'outdated', decided_at = now()
       where expense_id = b.expense_id and status = 'pending';
      insert into public.expense_history (expense_id, changed_by, action, new_data)
      values (b.expense_id, uid, 'locked',
              jsonb_build_object('payment_id', p.id, 'payer_id', p.payer_id, 'amount', take));
    end if;
  end loop;
  if left_amt > 0 then
    -- cannot happen while the checks above hold; refuse rather than leave money unaccounted
    raise exception 'This payment doesn''t match their bills. Reject it and ask them to send it again.'
      using errcode = 'P0001';
  end if;

  update public.payments set status = 'confirmed', responded_at = now() where id = p_payment;
  return 'confirmed';
end;
$$;

-- C6: leave only with a zero balance with everyone and no payment waiting.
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
    select 1 from public.pair_balances
     where group_id = p_group and (user_a = uid or user_b = uid) and a_owes_b <> 0
  ) then
    raise exception 'You can leave once your balance in this group is zero'
      using errcode = 'P0001', hint = 'balance_not_zero';
  end if;
  if exists (
    select 1 from public.payments
     where group_id = p_group and status = 'pending' and (payer_id = uid or receiver_id = uid)
  ) then
    raise exception 'You can leave once your waiting payments are confirmed or rejected'
      using errcode = 'P0001', hint = 'payment_waiting';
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

-- C8: the creator archives a settled group. History stays readable; the join code stops working.
create function public.archive_group(p_group uuid)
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
  if not found or not exists (
    select 1 from public.group_members
     where group_id = p_group and user_id = uid and status = 'active' and role = 'creator'
  ) then
    raise exception 'Only the group creator can archive the group' using errcode = '42501';
  end if;
  if g.status = 'archived' then
    raise exception 'This group is already archived' using errcode = '22023';
  end if;
  if exists (select 1 from public.pair_balances where group_id = p_group and a_owes_b <> 0) then
    raise exception 'You can archive once every balance in the group is zero' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.payments where group_id = p_group and status = 'pending') then
    raise exception 'You can archive once every waiting payment is answered' using errcode = 'P0001';
  end if;
  update public.expense_change_requests r
     set status = 'outdated', decided_at = now()
    from public.expenses e
   where e.id = r.expense_id and e.group_id = p_group and r.status = 'pending';
  update public.groups
     set status = 'archived', archived_at = now(), join_enabled = false
   where id = p_group;
end;
$$;

revoke execute on function public.record_payment(uuid, uuid, integer, uuid, uuid, text) from public, anon;
revoke execute on function public.cancel_payment(uuid) from public, anon;
revoke execute on function public.respond_payment(uuid, boolean, text) from public, anon;
revoke execute on function public.leave_group(uuid) from public, anon;
revoke execute on function public.archive_group(uuid) from public, anon;
grant execute on function public.record_payment(uuid, uuid, integer, uuid, uuid, text) to authenticated;
grant execute on function public.cancel_payment(uuid) to authenticated;
grant execute on function public.respond_payment(uuid, boolean, text) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;
grant execute on function public.archive_group(uuid) to authenticated;

-- ---------------------------------------------------------------- realtime
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.payments;
  end if;
end;
$$;
