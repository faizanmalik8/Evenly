-- Total view (NOTES.md 2026-12-28): settle net balances between two people across all their
-- shared active groups with one payment and one confirmation.
--
-- Design:
--   * settlements, settlement_lines, settlement_bills: private to payer_id and receiver_id (RLS).
--   * payments.settlement_id (nullable): links per-group confirmed payment rows created when a
--     total settlement is confirmed. Existing live app queries ignore it (backwards compatible).
--   * Pair advisory lock (lock_pair) shared by request_settlement, respond_settlement and
--     record_payment so concurrent taps cannot create conflicting waiting payments/settlements.
--   * Confirming locks covered expenses in id order first, then locks the settlement row, re-checks
--     pending status, verifies every covered bill is unchanged (else marks outdated and returns
--     'outdated'), inserts one confirmed payment per line, allocates oldest-first, and locks every
--     covered bill (including opposite-direction bills) with a private-safe history entry (no amount).
--   * Every UPDATE and DELETE has a WHERE clause (required by Supabase pg-safeupdate).

create type public.settlement_status as enum (
  'pending', 'confirmed', 'rejected', 'cancelled', 'outdated'
);

-- ------------------------------------------------------------------ tables

create table public.settlements (
  id              uuid primary key default gen_random_uuid(),
  payer_id        uuid not null references public.profiles (id),
  receiver_id     uuid not null references public.profiles (id),
  payer_name      text not null,
  receiver_name   text not null,
  amount          integer not null check (amount >= 0),
  from_method_id  uuid references public.payment_methods (id) on delete set null,
  from_method     text check (char_length(from_method) <= 120),
  to_method_id    uuid references public.payment_methods (id) on delete set null,
  to_method       text check (char_length(to_method) <= 120),
  note            text check (char_length(note) <= 200),
  status          public.settlement_status not null default 'pending',
  reject_reason   text check (char_length(reject_reason) <= 200),
  created_at      timestamptz not null default now(),
  responded_at    timestamptz,
  check (payer_id <> receiver_id)
);

-- At most one pending settlement between the same two people, in either direction.
create unique index settlements_one_pending_pair
  on public.settlements (least(payer_id, receiver_id), greatest(payer_id, receiver_id))
  where status = 'pending';

create index settlements_payer_idx on public.settlements (payer_id, created_at desc);
create index settlements_receiver_idx on public.settlements (receiver_id, created_at desc);

-- Per-group breakdown saved at the moment the settlement was requested.
create table public.settlement_lines (
  settlement_id uuid not null references public.settlements (id) on delete cascade,
  group_id      uuid not null references public.groups (id) on delete cascade,
  group_name    text not null,
  debtor_id     uuid not null references public.profiles (id),
  creditor_id   uuid not null references public.profiles (id),
  amount        integer not null check (amount > 0 and amount <= 10000000),
  primary key (settlement_id, group_id),
  check (debtor_id <> creditor_id)
);
create index settlement_lines_group_idx on public.settlement_lines (group_id);

-- Every bill covered by the settlement and its exact debt between the two people,
-- so edits or deletes while waiting can be detected.
create table public.settlement_bills (
  settlement_id uuid not null references public.settlements (id) on delete cascade,
  expense_id    uuid not null references public.expenses (id) on delete cascade,
  debtor_id     uuid not null references public.profiles (id),
  creditor_id   uuid not null references public.profiles (id),
  amount        integer not null check (amount > 0),
  primary key (settlement_id, expense_id, debtor_id, creditor_id),
  check (debtor_id <> creditor_id)
);
create index settlement_bills_expense_idx on public.settlement_bills (expense_id);

alter table public.payments
  add column settlement_id uuid references public.settlements (id) on delete set null;
create index payments_settlement_idx
  on public.payments (settlement_id) where settlement_id is not null;

-- --------------------------------------------------------------------- RLS

alter table public.settlements      enable row level security;
alter table public.settlement_lines enable row level security;
alter table public.settlement_bills enable row level security;

create policy "settlements: payer or receiver reads"
  on public.settlements for select to authenticated
  using ((select auth.uid()) in (payer_id, receiver_id));

create policy "settlement_lines: payer or receiver reads"
  on public.settlement_lines for select to authenticated
  using (exists (
    select 1 from public.settlements s
     where s.id = settlement_id and (select auth.uid()) in (s.payer_id, s.receiver_id)
  ));

create policy "settlement_bills: payer or receiver reads"
  on public.settlement_bills for select to authenticated
  using (exists (
    select 1 from public.settlements s
     where s.id = settlement_id and (select auth.uid()) in (s.payer_id, s.receiver_id)
  ));

-- Hide settled/paid amounts from other group members (matches payments RLS).
drop policy "payment_allocations: members read" on public.payment_allocations;
create policy "payment_allocations: payer or receiver reads"
  on public.payment_allocations for select to authenticated
  using (exists (
    select 1 from public.payments p
     where p.id = payment_id and (select auth.uid()) in (p.payer_id, p.receiver_id)
  ));

revoke all on public.settlements, public.settlement_lines, public.settlement_bills
  from public, anon, authenticated;
grant select on public.settlements, public.settlement_lines, public.settlement_bills
  to authenticated;

-- ---------------------------------------------------------- notifications

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in (
    'member_joined', 'expense_added', 'change_requested', 'change_approved',
    'change_rejected', 'payment_sent', 'payment_confirmed', 'payment_rejected',
    'balance_overdue',
    'settlement_sent', 'settlement_confirmed', 'settlement_rejected', 'settlement_outdated'
  ));

-- -------------------------------------------------------- internal helpers

-- Fixed-order pair advisory lock shared by request_settlement, respond_settlement and record_payment.
create function public.lock_pair(p_u1 uuid, p_u2 uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select pg_advisory_xact_lock(
    hashtextextended(
      'evenly:pair:' || least(p_u1, p_u2)::text || ':' || greatest(p_u1, p_u2)::text,
      0
    )
  );
$$;

-- True when p_expense was already covered by an earlier confirmed settlement between p_u1 and p_u2.
create function public.bill_settled_between(p_expense uuid, p_u1 uuid, p_u2 uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.settlement_bills sb
      join public.settlements s on s.id = sb.settlement_id
     where sb.expense_id = p_expense
       and s.status = 'confirmed'
       and least(s.payer_id, s.receiver_id) = least(p_u1, p_u2)
       and greatest(s.payer_id, s.receiver_id) = greatest(p_u1, p_u2)
  );
$$;

revoke execute on function public.lock_pair(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.bill_settled_between(uuid, uuid, uuid) from public, anon, authenticated;

-- ----------------------------------------------------------- new functions

-- Request a total settlement between auth.uid() and p_other across all active shared groups.
-- Returns the new settlement id.
create function public.request_settlement(
  p_other uuid,
  p_expected_amount integer,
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
  note text := nullif(btrim(coalesce(p_note, '')), '');
  net_total bigint := 0;
  line_count integer := 0;
  r record;
  new_id uuid;
  from_id uuid;
  to_id uuid;
  from_label text;
  to_label text;
  title_text text;
  detail_text text;
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  if p_other is null or p_other = uid then
    raise exception 'Choose someone else to settle up with' using errcode = '22023';
  end if;
  if not public.shares_group_with(p_other) then
    raise exception 'Person not found' using errcode = '42501';
  end if;
  if p_expected_amount is null or p_expected_amount < 0 then
    raise exception 'Invalid settlement amount' using errcode = '22023';
  end if;
  if char_length(coalesce(note, '')) > 200 then
    raise exception 'The note can be at most 200 characters' using errcode = '22023';
  end if;

  perform public.lock_pair(uid, p_other);

  if exists (
    select 1 from public.settlements
     where status = 'pending'
       and least(payer_id, receiver_id) = least(uid, p_other)
       and greatest(payer_id, receiver_id) = greatest(uid, p_other)
  ) then
    raise exception 'A total settlement with this person is already waiting' using errcode = '22023';
  end if;

  if exists (
    select 1
      from public.payments p
      join public.groups g on g.id = p.group_id
     where p.status = 'pending'
       and g.deleted_at is null
       and least(p.payer_id, p.receiver_id) = least(uid, p_other)
       and greatest(p.payer_id, p.receiver_id) = greatest(uid, p_other)
  ) then
    raise exception 'Wait until the pending group payment between you is answered first'
      using errcode = '22023';
  end if;

  -- Lock shared groups and bills in id order so concurrent bill edits cannot split the snapshot.
  perform 1
    from public.groups g
   where g.id in (
     select x.group_id from public.pair_balances x
      where x.user_a = least(uid, p_other) and x.user_b = greatest(uid, p_other)
   )
   order by g.id
     for update;
  perform 1
    from public.expenses e
   where e.id in (
     select d.expense_id from public.expense_debts d
      where least(d.debtor_id, d.creditor_id) = least(uid, p_other)
        and greatest(d.debtor_id, d.creditor_id) = greatest(uid, p_other)
   )
   order by e.id
     for update;

  -- Check every active shared group with a non-zero balance between uid and p_other.
  for r in
    select g.id as group_id,
           g.name as group_name,
           case when b.user_a = uid then b.a_owes_b else -b.a_owes_b end as signed_amt
      from public.pair_balances b
      join public.groups g on g.id = b.group_id
      join public.group_members gm
        on gm.group_id = g.id and gm.user_id = uid and gm.status = 'active'
     where g.status = 'active'
       and g.deleted_at is null
       and b.user_a = least(uid, p_other)
       and b.user_b = greatest(uid, p_other)
       and b.a_owes_b <> 0
     order by g.id
  loop
    if abs(r.signed_amt) > 10000000 then
      raise exception 'The balance in % is over Rs 1,00,00,000. Settle that group in parts first.',
        r.group_name using errcode = '22023';
    end if;
    net_total := net_total + r.signed_amt;
    line_count := line_count + 1;
  end loop;

  if line_count = 0 then
    raise exception 'There are no open balances between you right now' using errcode = '22023';
  end if;
  if net_total < 0 then
    raise exception 'Only the person who owes can send a payment' using errcode = '42501';
  end if;
  if net_total <> p_expected_amount then
    raise exception 'The total has changed. Check it and try again.' using errcode = '22023';
  end if;

  -- No money is sent on a Rs 0 settlement, so account details are omitted.
  if net_total > 0 then
    from_id := p_from_method;
    to_id := p_to_method;
    from_label := public.method_label(p_from_method, uid);
    to_label := public.method_label(p_to_method, p_other);
  end if;

  insert into public.settlements
    (payer_id, receiver_id, payer_name, receiver_name, amount,
     from_method_id, from_method, to_method_id, to_method, note)
  values
    (uid, p_other, public.person_name(uid), public.person_name(p_other), net_total::integer,
     from_id, from_label, to_id, to_label, note)
  returning id into new_id;

  insert into public.settlement_lines
    (settlement_id, group_id, group_name, debtor_id, creditor_id, amount)
  select new_id,
         g.id,
         g.name,
         case when (case when b.user_a = uid then b.a_owes_b else -b.a_owes_b end) > 0
              then uid else p_other end,
         case when (case when b.user_a = uid then b.a_owes_b else -b.a_owes_b end) > 0
              then p_other else uid end,
         abs(b.a_owes_b)
    from public.pair_balances b
    join public.groups g on g.id = b.group_id
    join public.group_members gm
      on gm.group_id = g.id and gm.user_id = uid and gm.status = 'active'
   where g.status = 'active'
     and g.deleted_at is null
     and b.user_a = least(uid, p_other)
     and b.user_b = greatest(uid, p_other)
     and b.a_owes_b <> 0;

  insert into public.settlement_bills
    (settlement_id, expense_id, debtor_id, creditor_id, amount)
  select new_id, d.expense_id, d.debtor_id, d.creditor_id, d.amount
    from public.settlement_lines sl
    join public.expenses e on e.group_id = sl.group_id and e.status <> 'deleted'
    join public.expense_debts d on d.expense_id = e.id
   where sl.settlement_id = new_id
     and least(d.debtor_id, d.creditor_id) = least(uid, p_other)
     and greatest(d.debtor_id, d.creditor_id) = greatest(uid, p_other)
     and not public.bill_settled_between(e.id, uid, p_other);

  if net_total = 0 then
    title_text := public.person_name(uid) || ' wants to settle up with you';
  else
    title_text := public.person_name(uid) || ' says they paid you ' || public.format_rs(net_total::integer);
  end if;
  detail_text := 'Across ' || line_count || case when line_count = 1 then ' group' else ' groups' end;

  perform public.notify(
    p_other, uid, 'settlement_sent', null, title_text, detail_text,
    jsonb_build_object('settlement_id', new_id, 'url', '/people/' || uid)
  );

  return new_id;
end;
$$;

-- The sender withdraws a pending total settlement.
create function public.cancel_settlement(p_settlement uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  s public.settlements;
begin
  select * into s from public.settlements where id = p_settlement for update;
  if not found or s.payer_id is distinct from uid then
    raise exception 'Only the person who sent this can cancel it' using errcode = '42501';
  end if;
  if s.status <> 'pending' then
    raise exception 'This settlement was already answered' using errcode = '22023';
  end if;
  update public.settlements
     set status = 'cancelled', responded_at = now()
   where id = p_settlement;
end;
$$;

-- The receiver confirms ('confirmed'), rejects with a reason ('rejected'), or detects a changed
-- covered bill ('outdated'). Never raises on outdated so the status update commits.
create function public.respond_settlement(
  p_settlement uuid,
  p_confirm boolean,
  p_reason text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  s public.settlements;
  reason text := nullif(btrim(coalesce(p_reason, '')), '');
  line record;
  b record;
  pay_id uuid;
  left_amt integer;
  take integer;
  title_text text;
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  if p_confirm is null then
    raise exception 'Choose confirm or reject' using errcode = '22023';
  end if;

  select * into s from public.settlements where id = p_settlement;
  if not found or s.receiver_id is distinct from uid then
    raise exception 'Only the other person can answer this' using errcode = '42501';
  end if;

  perform public.lock_pair(s.payer_id, s.receiver_id);

  if not p_confirm then
    select * into s from public.settlements where id = p_settlement for update;
    if s.status <> 'pending' then
      raise exception 'This settlement was already answered' using errcode = '22023';
    end if;
    if reason is null then
      raise exception 'Say why you are rejecting it' using errcode = '22023';
    end if;
    if char_length(reason) > 200 then
      raise exception 'The reason can be at most 200 characters' using errcode = '22023';
    end if;

    update public.settlements
       set status = 'rejected', reject_reason = reason, responded_at = now()
     where id = p_settlement;

    if s.amount = 0 then
      title_text := public.person_name(uid) || ' rejected settling up with you';
    else
      title_text := public.person_name(uid) || ' rejected your payment of ' || public.format_rs(s.amount);
    end if;
    perform public.notify(
      s.payer_id, uid, 'settlement_rejected', null, title_text, 'Reason: ' || reason,
      jsonb_build_object('settlement_id', s.id, 'url', '/people/' || uid)
    );
    return 'rejected';
  end if;

  -- Confirming: lock covered bills in id order first, then lock the settlement row, then re-check.
  perform 1
    from public.expenses e
   where e.id in (
     select sb.expense_id from public.settlement_bills sb where sb.settlement_id = p_settlement
   )
   order by e.id
     for update;

  select * into s from public.settlements where id = p_settlement for update;
  if s.status = 'outdated' then
    return 'outdated';
  end if;
  if s.status <> 'pending' then
    raise exception 'This settlement was already answered' using errcode = '22023';
  end if;

  -- Verify every saved bill still exists (not deleted) with the exact same debt between the pair.
  if exists (
    select 1
      from public.settlement_bills sb
      left join public.expenses e on e.id = sb.expense_id and e.status <> 'deleted'
      left join public.expense_debts d
        on d.expense_id = sb.expense_id
       and d.debtor_id = sb.debtor_id
       and d.creditor_id = sb.creditor_id
     where sb.settlement_id = p_settlement
       and (e.id is null or d.amount is distinct from sb.amount)
  ) then
    update public.settlements
       set status = 'outdated', responded_at = now()
     where id = p_settlement;

    perform public.notify(
      s.payer_id, uid, 'settlement_outdated', null,
      'Total settlement with ' || public.person_name(s.receiver_id) || ' is outdated',
      'A bill changed, so the request was cancelled',
      jsonb_build_object('settlement_id', s.id, 'url', '/people/' || s.receiver_id)
    );
    return 'outdated';
  end if;

  -- Insert one confirmed payment per group line and allocate it against covered bills oldest first.
  for line in
    select * from public.settlement_lines
     where settlement_id = s.id
     order by group_id
  loop
    insert into public.payments
      (group_id, payer_id, receiver_id, amount, status, responded_at, settlement_id)
    values
      (line.group_id, line.debtor_id, line.creditor_id, line.amount, 'confirmed', now(), s.id)
    returning id into pay_id;

    left_amt := line.amount;
    for b in
      select sb.expense_id,
             sb.amount - coalesce((
               select sum(a.amount)
                 from public.payment_allocations a
                 join public.payments q on q.id = a.payment_id
                where a.expense_id = sb.expense_id
                  and q.payer_id = line.debtor_id
                  and q.receiver_id = line.creditor_id
                  and q.status = 'confirmed'
             ), 0) as unpaid
        from public.settlement_bills sb
        join public.expenses e on e.id = sb.expense_id
       where sb.settlement_id = s.id
         and e.group_id = line.group_id
         and sb.debtor_id = line.debtor_id
         and sb.creditor_id = line.creditor_id
       order by e.expense_date, e.created_at, e.id
    loop
      exit when left_amt = 0;
      continue when b.unpaid <= 0;
      take := least(b.unpaid, left_amt);
      insert into public.payment_allocations (payment_id, expense_id, amount)
      values (pay_id, b.expense_id, take);
      left_amt := left_amt - take;
    end loop;
    if left_amt > 0 then
      raise exception 'This settlement doesn''t match the bills. Ask to send it again.'
        using errcode = 'P0001';
    end if;
  end loop;

  -- Lock every covered bill (including opposite-direction bills). No amount in bill history.
  for b in
    select distinct sb.expense_id
      from public.settlement_bills sb
     where sb.settlement_id = s.id
     order by sb.expense_id
  loop
    update public.expenses set status = 'locked' where id = b.expense_id and status = 'open';
    if found then
      update public.expense_change_requests
         set status = 'outdated', decided_at = now()
       where expense_id = b.expense_id and status = 'pending';
      insert into public.expense_history (expense_id, changed_by, action, new_data)
      values (b.expense_id, uid, 'locked',
              jsonb_build_object(
                'settlement_id', s.id,
                'payer_id', s.payer_id,
                'receiver_id', s.receiver_id
              ));
    end if;
  end loop;

  update public.settlements
     set status = 'confirmed', responded_at = now()
   where id = p_settlement;

  if s.amount = 0 then
    title_text := public.person_name(uid) || ' confirmed settling up with you';
  else
    title_text := public.person_name(uid) || ' confirmed your payment of ' || public.format_rs(s.amount);
  end if;
  perform public.notify(
    s.payer_id, uid, 'settlement_confirmed', null, title_text,
    'Settled with ' || public.person_name(uid),
    jsonb_build_object('settlement_id', s.id, 'url', '/people/' || uid)
  );

  return 'confirmed';
end;
$$;

revoke execute on function public.request_settlement(uuid, integer, uuid, uuid, text) from public, anon;
revoke execute on function public.cancel_settlement(uuid) from public, anon;
revoke execute on function public.respond_settlement(uuid, boolean, text) from public, anon;
grant execute on function public.request_settlement(uuid, integer, uuid, uuid, text) to authenticated;
grant execute on function public.cancel_settlement(uuid) to authenticated;
grant execute on function public.respond_settlement(uuid, boolean, text) to authenticated;

-- ------------------------------------------ updates to existing functions

-- record_payment: share the pair advisory lock and refuse while a total settlement is waiting.
create or replace function public.record_payment(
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

  -- shared pair lock with request_settlement and respond_settlement
  perform public.lock_pair(uid, p_receiver);

  if exists (
    select 1 from public.settlements
     where status = 'pending'
       and least(payer_id, receiver_id) = least(uid, p_receiver)
       and greatest(payer_id, receiver_id) = greatest(uid, p_receiver)
  ) then
    raise exception 'A total settlement with this person is already waiting. Answer or cancel it first.'
      using errcode = '22023';
  end if;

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

-- respond_payment: skip bills already covered by a confirmed settlement between the same two people.
create or replace function public.respond_payment(
  p_payment uuid,
  p_confirm boolean,
  p_reason text default null
)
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
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  if p_confirm is null then
    raise exception 'Choose confirm or reject' using errcode = '22023';
  end if;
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

  perform public.lock_pair(p.payer_id, p.receiver_id);
  owed := public.pair_owed(p.group_id, p.payer_id, p.receiver_id);
  if p.amount > owed then
    raise exception 'This is more than they owe you now (Rs %). A bill may have changed: reject it and ask them to send the right amount.',
      to_char(greatest(owed, 0), 'FM999,999,999') using errcode = '22023';
  end if;

  -- Count it against the payer's bills with this funder, oldest first, skipping bills already
  -- covered by a confirmed total settlement between these two people.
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
       and not public.bill_settled_between(d.expense_id, p.payer_id, p.receiver_id)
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

-- perform_expense_change: mark affected pending settlements outdated when a covered bill's debt changes.
create or replace function public.perform_expense_change(
  p_expense uuid, p_kind text, p_proposed jsonb, p_actor uuid, p_keep_request uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  before jsonb := public.expense_snapshot(p_expense);
  s record;
begin
  if p_kind = 'delete' then
    update public.expenses set status = 'deleted', updated_at = now() where id = p_expense;
    insert into public.expense_history (expense_id, changed_by, action, old_data)
    values (p_expense, p_actor, 'deleted', before);
  else
    perform public.apply_expense_payload(p_expense, p_proposed);
    insert into public.expense_history (expense_id, changed_by, action, old_data, new_data)
    values (p_expense, p_actor, 'edited', before, public.expense_snapshot(p_expense));
  end if;
  update public.expense_change_requests
     set status = 'outdated', decided_at = now()
   where expense_id = p_expense and status = 'pending' and id is distinct from p_keep_request;

  -- Rule 13: if this change altered the debt between a pair on a bill covered by a pending
  -- settlement, mark that settlement outdated and notify both people (except p_actor).
  for s in
    select distinct st.id, st.payer_id, st.receiver_id
      from public.settlement_bills sb
      join public.settlements st on st.id = sb.settlement_id
      left join public.expenses e on e.id = sb.expense_id and e.status <> 'deleted'
      left join public.expense_debts d
        on d.expense_id = sb.expense_id
       and d.debtor_id = sb.debtor_id
       and d.creditor_id = sb.creditor_id
     where sb.expense_id = p_expense
       and st.status = 'pending'
       and (e.id is null or d.amount is distinct from sb.amount)
  loop
    update public.settlements
       set status = 'outdated', responded_at = now()
     where id = s.id and status = 'pending';
    if found then
      perform public.notify(
        s.payer_id, p_actor, 'settlement_outdated', null,
        'Total settlement with ' || public.person_name(s.receiver_id) || ' is outdated',
        'A bill changed, so the request was cancelled',
        jsonb_build_object('settlement_id', s.id, 'url', '/people/' || s.receiver_id)
      );
      perform public.notify(
        s.receiver_id, p_actor, 'settlement_outdated', null,
        'Total settlement with ' || public.person_name(s.payer_id) || ' is outdated',
        'A bill changed, so the request was cancelled',
        jsonb_build_object('settlement_id', s.id, 'url', '/people/' || s.payer_id)
      );
    end if;
  end loop;
end;
$$;
revoke execute on function public.perform_expense_change(uuid, text, jsonb, uuid, uuid)
  from public, anon, authenticated;

-- leave_group: refuse while a pending settlement involving this member includes this group.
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
  if exists (
    select 1
      from public.settlements s
      join public.settlement_lines sl on sl.settlement_id = s.id
     where sl.group_id = p_group
       and s.status = 'pending'
       and uid in (s.payer_id, s.receiver_id)
  ) then
    raise exception 'You can leave once your waiting total settlement is answered or cancelled'
      using errcode = 'P0001', hint = 'settlement_waiting';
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

-- archive_group: refuse while any pending settlement includes this group.
create or replace function public.archive_group(p_group uuid)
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
  if exists (
    select 1
      from public.settlements s
      join public.settlement_lines sl on sl.settlement_id = s.id
     where sl.group_id = p_group
       and s.status = 'pending'
  ) then
    raise exception 'You can archive once every waiting total settlement is answered' using errcode = 'P0001';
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

-- send_overdue_reminders: skip pairs with a pending settlement, and ignore bills already covered
-- by a confirmed settlement between the same two people.
create or replace function public.send_overdue_reminders(
  p_after_days integer default 3,
  p_every_days integer default 7
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  owed integer;
  oldest timestamptz;
  sent integer := 0;
  creditor_name text;
begin
  for r in
    select distinct e.group_id, d.debtor_id, d.creditor_id
      from public.expense_debts d
      join public.expenses e on e.id = d.expense_id
      join public.groups g on g.id = e.group_id
     where e.status <> 'deleted' and g.status = 'active' and g.deleted_at is null
  loop
    owed := public.pair_owed(r.group_id, r.debtor_id, r.creditor_id);
    continue when owed <= 0;

    -- an "I paid" is waiting for this funder's answer
    continue when exists (
      select 1 from public.payments p
       where p.group_id = r.group_id and p.payer_id = r.debtor_id
         and p.receiver_id = r.creditor_id and p.status = 'pending');

    -- a total settlement between this pair is waiting
    continue when exists (
      select 1 from public.settlements s
       where s.status = 'pending'
         and least(s.payer_id, s.receiver_id) = least(r.debtor_id, r.creditor_id)
         and greatest(s.payer_id, s.receiver_id) = greatest(r.debtor_id, r.creditor_id));

    -- reminded recently (an hour's slack so a daily job keeps a steady weekly rhythm)
    continue when exists (
      select 1 from public.notifications n
       where n.user_id = r.debtor_id and n.type = 'balance_overdue'
         and n.data ->> 'group_id' = r.group_id::text
         and n.data ->> 'creditor_id' = r.creditor_id::text
         and n.created_at > now() - make_interval(days => p_every_days) + interval '1 hour');

    -- when the oldest bill not yet covered by confirmed payments or settlements was added
    select e.created_at into oldest
      from public.expense_debts d
      join public.expenses e on e.id = d.expense_id
     where e.group_id = r.group_id and e.status <> 'deleted'
       and d.debtor_id = r.debtor_id and d.creditor_id = r.creditor_id
       and not public.bill_settled_between(d.expense_id, r.debtor_id, r.creditor_id)
       and d.amount > coalesce((
             select sum(a.amount)
               from public.payment_allocations a
               join public.payments q on q.id = a.payment_id
              where a.expense_id = d.expense_id
                and q.payer_id = r.debtor_id and q.receiver_id = r.creditor_id
                and q.status = 'confirmed'), 0)
     order by e.expense_date, e.created_at, e.id
     limit 1;
    continue when oldest is null or oldest > now() - make_interval(days => p_after_days);

    creditor_name := public.person_name(r.creditor_id);
    perform public.notify(r.debtor_id, null, 'balance_overdue', r.group_id,
      'Reminder: you owe ' || creditor_name || ' ' || public.format_rs(owed),
      'Tap to see ' || creditor_name || '''s accounts',
      jsonb_build_object('creditor_id', r.creditor_id,
                         'url', '/groups/' || r.group_id || '/pay/' || r.creditor_id));
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;
revoke execute on function public.send_overdue_reminders(integer, integer)
  from public, anon, authenticated;

-- notify_payment: return without notifying when settlement_id is set.
create or replace function public.notify_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  url text := '/groups/' || new.group_id || '?tab=balances';
begin
  if new.settlement_id is not null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    perform public.notify(new.receiver_id, new.payer_id, 'payment_sent', new.group_id,
      public.person_name(new.payer_id) || ' says they paid you ' || public.format_rs(new.amount),
      'Confirm or reject it',
      jsonb_build_object('payment_id', new.id, 'url', url));
  elsif old.status = 'pending' and new.status = 'confirmed' then
    perform public.notify(new.payer_id, new.receiver_id, 'payment_confirmed', new.group_id,
      public.person_name(new.receiver_id) || ' confirmed your payment of '
        || public.format_rs(new.amount),
      null,
      jsonb_build_object('payment_id', new.id, 'url', url));
  elsif old.status = 'pending' and new.status = 'rejected' then
    perform public.notify(new.payer_id, new.receiver_id, 'payment_rejected', new.group_id,
      public.person_name(new.receiver_id) || ' rejected your payment of '
        || public.format_rs(new.amount),
      'Reason: ' || new.reject_reason,
      jsonb_build_object('payment_id', new.id, 'url', url));
  end if;
  return new;
end;
$$;
revoke execute on function public.notify_payment() from public, anon, authenticated;

-- ---------------------------------------------------------------- realtime
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'settlements'
     ) then
    alter publication supabase_realtime add table public.settlements;
  end if;
end;
$$;
