-- Phase 4 part B: change requests, approvals, delete and edit history
-- (Feature List D8, D9, D11, D12; Database-Schema.md section 6; NOTES.md 2026-12-13 part B rules).
-- Differences from the schema draft:
--   * request_status also has 'cancelled' (the requester withdrew it) and 'outdated' (the bill
--     changed directly before it was decided).
--   * expense_change_approvals.reason keeps a funder's reason for rejecting.
--   * history is written by the functions below, not by a trigger, so each row says who acted.
--   * create_expense() is rebuilt on validate_expense_payload() / apply_expense_payload(), shared
--     with edits, and now records a 'created' history row.
-- Rules: only people on a bill can change it; the bill's current funders approve (all of them;
-- a funder who asks counts as approving); with nobody else to approve the change applies at once;
-- one waiting request per bill; a direct change marks a waiting request outdated.

create type public.request_status as enum ('pending', 'approved', 'rejected', 'cancelled', 'outdated');

-- ------------------------------------------------------------------ tables

create table public.expense_change_requests (
  id           uuid primary key default gen_random_uuid(),
  expense_id   uuid not null references public.expenses (id) on delete cascade,
  requested_by uuid not null references public.profiles (id),
  kind         text not null check (kind in ('edit', 'delete')),
  proposed     jsonb not null default '{}', -- the new bill (same shape as create_expense input)
  status       public.request_status not null default 'pending',
  created_at   timestamptz not null default now(),
  decided_at   timestamptz
);
create index expense_change_requests_expense_idx on public.expense_change_requests (expense_id, created_at desc);
create unique index expense_change_requests_one_pending
  on public.expense_change_requests (expense_id) where status = 'pending';

create table public.expense_change_approvals (
  request_id uuid not null references public.expense_change_requests (id) on delete cascade,
  funder_id  uuid not null references public.profiles (id),
  decision   public.request_status not null default 'pending'
             check (decision in ('pending', 'approved', 'rejected')),
  reason     text check (char_length(reason) <= 200),
  decided_at timestamptz,
  primary key (request_id, funder_id)
);

-- audit trail, visible to the group
create table public.expense_history (
  id         bigint generated always as identity primary key,
  expense_id uuid not null references public.expenses (id) on delete cascade,
  changed_by uuid not null references public.profiles (id),
  -- created, edited, deleted, change_requested, change_approved, change_rejected, change_cancelled
  action     text not null,
  old_data   jsonb,
  new_data   jsonb,
  created_at timestamptz not null default now()
);
create index expense_history_expense_idx on public.expense_history (expense_id, id);

alter table public.expense_change_requests  enable row level security;
alter table public.expense_change_approvals enable row level security;
alter table public.expense_history          enable row level security;

create policy "expense_change_requests: group members read" on public.expense_change_requests
  for select to authenticated using (public.can_see_expense(expense_id));
create policy "expense_change_approvals: group members read" on public.expense_change_approvals
  for select to authenticated
  using (exists (select 1 from public.expense_change_requests r
                  where r.id = request_id and public.can_see_expense(r.expense_id)));
create policy "expense_history: group members read" on public.expense_history
  for select to authenticated using (public.can_see_expense(expense_id));

revoke all on public.expense_change_requests, public.expense_change_approvals,
  public.expense_history from anon;
revoke insert, update, delete, truncate on public.expense_change_requests,
  public.expense_change_approvals, public.expense_history from authenticated;
grant select on public.expense_change_requests, public.expense_change_approvals,
  public.expense_history to authenticated;

-- ------------------------------------------------------------- snapshot
-- The bill in the same shape create_expense() takes, for history and change requests.

create function public.expense_snapshot(p_expense uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'title', e.title,
    'category_id', e.category_id,
    'expense_date', e.expense_date,
    'split', e.split,
    'subtotal', e.subtotal,
    'tax_amount', e.tax_amount,
    'service_charge', e.service_charge,
    'tip_amount', e.tip_amount,
    'participants', coalesce((select jsonb_agg(s.user_id order by s.position)
                                from public.expense_shares s where s.expense_id = e.id), '[]'),
    'payers', coalesce((select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'amount', p.amount_paid)
                                         order by p.position)
                          from public.expense_payers p where p.expense_id = e.id), '[]'),
    'items', case when e.split = 'by_item' then coalesce((
        select jsonb_agg(jsonb_build_object(
                 'name', i.name,
                 'price', i.price,
                 'sharers', coalesce((select jsonb_agg(x.user_id order by s.position)
                                        from public.expense_item_shares x
                                        join public.expense_shares s
                                          on s.expense_id = e.id and s.user_id = x.user_id
                                       where x.item_id = i.id), '[]'))
               order by i.position)
          from public.expense_items i where i.expense_id = e.id), '[]') end,
    'custom', case when e.split = 'custom' then (
        select jsonb_object_agg(s.user_id::text, s.custom_amount)
          from public.expense_shares s where s.expense_id = e.id) end
  )
  from public.expenses e where e.id = p_expense;
$$;
revoke execute on function public.expense_snapshot(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------- validation
-- Every check on a bill, without writing anything. p_allowed_category: a category the caller may
-- keep even if it is someone else's personal one (the bill's current category, when editing).

create function public.validate_expense_payload(p_group uuid, p jsonb, p_allowed_category uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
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
  payer_sum bigint;
  payer_min integer;
  item jsonb;
  item_sharers uuid[];
  item_price integer;
  item_sum bigint := 0;
  item_users uuid[] := '{}';
  custom_sum bigint := 0;
  amt integer;
  pos integer;
begin
  begin
    mode := (p ->> 'split')::public.split_mode;
    sub := (p ->> 'subtotal')::integer;
    tax := coalesce((p ->> 'tax_amount')::integer, 0);
    svc := coalesce((p ->> 'service_charge')::integer, 0);
    tip := coalesce((p ->> 'tip_amount')::integer, 0);
    cat := nullif(p ->> 'category_id', '')::uuid;
    edate := coalesce((p ->> 'expense_date')::date, current_date);
    select coalesce(array_agg(x::uuid order by o), '{}') into participants
      from jsonb_array_elements_text(coalesce(p -> 'participants', '[]')) with ordinality as t(x, o);
    select coalesce(array_agg((x ->> 'user_id')::uuid order by o), '{}'),
           sum((x ->> 'amount')::integer), min((x ->> 'amount')::integer)
      into payer_ids, payer_sum, payer_min
      from jsonb_array_elements(coalesce(p -> 'payers', '[]')) with ordinality as t(x, o);
  exception when others then
    raise exception 'Some details of this expense are not valid. Amounts must be whole rupees.'
      using errcode = '22023';
  end;

  if mode is null then
    raise exception 'Choose how to split the bill' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p ->> 'title', ''))) not between 1 and 80 then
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
  if cat is not null and cat is distinct from p_allowed_category and not exists (
    select 1 from public.categories where id = cat and (owner_id is null or owner_id = uid)
  ) then
    raise exception 'Choose one of your categories' using errcode = '22023';
  end if;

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
                        where m.group_id = p_group and m.user_id = x and m.status = 'active')
  ) then
    raise exception 'Everyone on the bill must be a current member of the group' using errcode = '22023';
  end if;
  if payer_min is null or payer_min <= 0 then
    raise exception 'Each funder must have paid a whole amount above Rs 0' using errcode = '22023';
  end if;
  if payer_sum <> total then
    raise exception 'What the funders paid must add up to the total' using errcode = '22023';
  end if;

  if mode = 'custom' then
    begin
      for pos in 1 .. cardinality(participants) loop
        amt := (p -> 'custom' ->> participants[pos]::text)::integer;
        if amt is null or amt < 0 then
          raise exception using errcode = '22023';
        end if;
        custom_sum := custom_sum + amt;
      end loop;
      if exists (select 1 from jsonb_object_keys(coalesce(p -> 'custom', '{}')) k
                  where not (k::uuid = any (participants))) then
        raise exception using errcode = '22000';
      end if;
    exception
      when sqlstate '22000' then
        raise exception 'Amounts can only be for people who took part' using errcode = '22023';
      when others then
        raise exception 'Enter a whole amount (0 or more) for each person' using errcode = '22023';
    end;
    if custom_sum <> sub then
      raise exception 'The amounts must add up to the bill before tax and tip' using errcode = '22023';
    end if;
  end if;

  if mode = 'by_item' then
    if jsonb_typeof(p -> 'items') is distinct from 'array'
       or jsonb_array_length(p -> 'items') not between 1 and 100 then
      raise exception 'Add between 1 and 100 items' using errcode = '22023';
    end if;
    for item in select x from jsonb_array_elements(p -> 'items') x loop
      begin
        item_price := (item ->> 'price')::integer;
        select coalesce(array_agg(s::uuid), '{}') into item_sharers
          from jsonb_array_elements_text(coalesce(item -> 'sharers', '[]')) s;
      exception when others then
        raise exception 'Each item needs a whole price' using errcode = '22023';
      end;
      if item_price is null or item_price <= 0 then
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
      item_sum := item_sum + item_price;
      item_users := item_users || item_sharers;
    end loop;
    if item_sum <> sub then
      raise exception 'Item prices must add up to the bill before tax and tip' using errcode = '22023';
    end if;
    if not (participants <@ item_users) then
      raise exception 'Everyone who took part needs at least one item' using errcode = '22023';
    end if;
  end if;
end;
$$;
revoke execute on function public.validate_expense_payload(uuid, jsonb, uuid) from public, anon, authenticated;

-- Writes a validated bill onto an expense: header, payers, participants, items, then shares/debts.
create function public.apply_expense_payload(p_expense uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  item_id uuid;
  pos integer := 0;
begin
  update public.expenses
     set title = btrim(p ->> 'title'),
         category_id = nullif(p ->> 'category_id', '')::uuid,
         expense_date = coalesce((p ->> 'expense_date')::date, expense_date),
         split = (p ->> 'split')::public.split_mode,
         subtotal = (p ->> 'subtotal')::integer,
         tax_amount = coalesce((p ->> 'tax_amount')::integer, 0),
         service_charge = coalesce((p ->> 'service_charge')::integer, 0),
         tip_amount = coalesce((p ->> 'tip_amount')::integer, 0),
         updated_at = now()
   where id = p_expense;

  delete from public.expense_payers where expense_id = p_expense;
  delete from public.expense_shares where expense_id = p_expense;
  delete from public.expense_items where expense_id = p_expense;

  insert into public.expense_payers (expense_id, user_id, amount_paid, position)
  select p_expense, (x ->> 'user_id')::uuid, (x ->> 'amount')::integer, o::integer
    from jsonb_array_elements(p -> 'payers') with ordinality as t(x, o);

  insert into public.expense_shares (expense_id, user_id, position, custom_amount)
  select p_expense, x::uuid, o::integer,
         case when p ->> 'split' = 'custom' then (p -> 'custom' ->> x)::integer end
    from jsonb_array_elements_text(p -> 'participants') with ordinality as t(x, o);

  if p ->> 'split' = 'by_item' then
    for item in select x from jsonb_array_elements(p -> 'items') x loop
      pos := pos + 1;
      insert into public.expense_items (expense_id, position, name, price)
      values (p_expense, pos, btrim(item ->> 'name'), (item ->> 'price')::integer)
      returning id into item_id;
      insert into public.expense_item_shares (item_id, user_id)
      select item_id, s::uuid from jsonb_array_elements_text(item -> 'sharers') s;
    end loop;
  end if;

  perform public.split_expense(p_expense);
end;
$$;
revoke execute on function public.apply_expense_payload(uuid, jsonb) from public, anon, authenticated;

-- ------------------------------------------------------------ add expense

create or replace function public.create_expense(p_expense jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  g_id uuid;
  g_status public.group_status;
  new_id uuid;
begin
  if uid is null then
    raise exception 'Please log in again' using errcode = '42501';
  end if;
  begin
    g_id := (p_expense ->> 'group_id')::uuid;
  exception when others then
    raise exception 'You are not a member of this group' using errcode = '42501';
  end;
  select status into g_status from public.groups where id = g_id;
  if g_status is null or not public.is_group_member(g_id) then
    raise exception 'You are not a member of this group' using errcode = '42501';
  end if;
  if g_status <> 'active' then
    raise exception 'This group is archived' using errcode = '22023';
  end if;

  perform public.validate_expense_payload(g_id, p_expense, null);

  insert into public.expenses (group_id, title, split, subtotal, created_by)
  values (g_id, btrim(p_expense ->> 'title'), (p_expense ->> 'split')::public.split_mode,
          (p_expense ->> 'subtotal')::integer, uid)
  returning id into new_id;
  perform public.apply_expense_payload(new_id, p_expense);

  insert into public.expense_history (expense_id, changed_by, action, new_data)
  values (new_id, uid, 'created', public.expense_snapshot(new_id));
  return new_id;
end;
$$;

-- --------------------------------------------------------- change requests

-- Applies an edit or delete and logs it. Any other waiting request becomes outdated.
create function public.perform_expense_change(
  p_expense uuid, p_kind text, p_proposed jsonb, p_actor uuid, p_keep_request uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  before jsonb := public.expense_snapshot(p_expense);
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
end;
$$;
revoke execute on function public.perform_expense_change(uuid, text, jsonb, uuid, uuid)
  from public, anon, authenticated;

-- Edit or delete a bill. Applies at once when no other funder needs to approve ('applied'),
-- otherwise opens a request for the bill's current funders ('requested').
create function public.change_expense(p_expense uuid, p_kind text, p_proposed jsonb)
returns table (status text, request_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := (select auth.uid());
  e public.expenses;
  g_status public.group_status;
  approvers uuid[];
  new_request uuid;
  proposed jsonb := case when p_kind = 'edit' then p_proposed - 'group_id' else '{}'::jsonb end;
begin
  select * into e from public.expenses where id = p_expense for update;
  if not found or not public.is_group_member(e.group_id) then
    raise exception 'Expense not found' using errcode = '42501';
  end if;
  select g.status into g_status from public.groups g where g.id = e.group_id;
  if g_status <> 'active' then
    raise exception 'This group is archived' using errcode = '22023';
  end if;
  if e.status <> 'open' then
    raise exception 'This expense can no longer be changed' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('edit', 'delete') then
    raise exception 'Unknown change' using errcode = '22023';
  end if;
  if not exists (select 1 from public.expense_shares where expense_id = p_expense and user_id = uid)
     and not exists (select 1 from public.expense_payers where expense_id = p_expense and user_id = uid) then
    raise exception 'Only people on this bill can change it' using errcode = '42501';
  end if;
  if p_kind = 'edit' then
    perform public.validate_expense_payload(e.group_id, proposed, e.category_id);
    if jsonb_strip_nulls(proposed) = jsonb_strip_nulls(public.expense_snapshot(p_expense)) then
      raise exception 'Nothing was changed' using errcode = '22023';
    end if;
  end if;

  select coalesce(array_agg(user_id order by position), '{}') into approvers
    from public.expense_payers where expense_id = p_expense and user_id <> uid;

  if cardinality(approvers) = 0 then
    perform public.perform_expense_change(p_expense, p_kind, proposed, uid, null);
    return query select 'applied'::text, null::uuid;
    return;
  end if;

  if exists (select 1 from public.expense_change_requests
              where expense_id = p_expense and status = 'pending') then
    raise exception 'A change to this bill is already waiting for approval' using errcode = '22023';
  end if;
  insert into public.expense_change_requests (expense_id, requested_by, kind, proposed)
  values (p_expense, uid, p_kind, proposed)
  returning id into new_request;
  insert into public.expense_change_approvals (request_id, funder_id)
  select new_request, a from unnest(approvers) a;
  insert into public.expense_history (expense_id, changed_by, action, old_data, new_data)
  values (p_expense, uid, 'change_requested', public.expense_snapshot(p_expense),
          jsonb_build_object('request_id', new_request, 'kind', p_kind,
                             'proposed', case when p_kind = 'edit' then proposed end));
  return query select 'requested'::text, new_request;
end;
$$;

-- A funder approves or rejects. Returns 'rejected', 'approved' (others still to decide) or
-- 'applied' (everyone approved and the change is now on the bill).
create function public.decide_expense_change(p_request uuid, p_approve boolean, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  r public.expense_change_requests;
  e public.expenses;
  clean_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into r from public.expense_change_requests where id = p_request for update;
  if not found or not public.can_see_expense(r.expense_id) then
    raise exception 'Request not found' using errcode = '42501';
  end if;
  if r.status <> 'pending' then
    raise exception 'This request has already been decided' using errcode = '22023';
  end if;
  if not exists (select 1 from public.expense_change_approvals
                  where request_id = p_request and funder_id = uid and decision = 'pending') then
    raise exception 'Only the funders of this bill can decide on this request' using errcode = '42501';
  end if;
  if char_length(clean_reason) > 200 then
    raise exception 'Keep the reason under 200 characters' using errcode = '22023';
  end if;
  select * into e from public.expenses where id = r.expense_id for update;
  if e.status <> 'open' then
    raise exception 'This expense can no longer be changed' using errcode = '22023';
  end if;

  if not p_approve then
    update public.expense_change_approvals
       set decision = 'rejected', reason = clean_reason, decided_at = now()
     where request_id = p_request and funder_id = uid;
    update public.expense_change_requests set status = 'rejected', decided_at = now() where id = p_request;
    insert into public.expense_history (expense_id, changed_by, action, new_data)
    values (r.expense_id, uid, 'change_rejected',
            jsonb_build_object('request_id', p_request, 'kind', r.kind,
                               'requested_by', r.requested_by, 'reason', clean_reason));
    return 'rejected';
  end if;

  update public.expense_change_approvals
     set decision = 'approved', decided_at = now()
   where request_id = p_request and funder_id = uid;
  insert into public.expense_history (expense_id, changed_by, action, new_data)
  values (r.expense_id, uid, 'change_approved',
          jsonb_build_object('request_id', p_request, 'kind', r.kind, 'requested_by', r.requested_by));

  if exists (select 1 from public.expense_change_approvals
              where request_id = p_request and decision = 'pending') then
    return 'approved';
  end if;

  if r.kind = 'edit' then
    -- membership may have changed since the request: check again
    perform public.validate_expense_payload(e.group_id, r.proposed, e.category_id);
  end if;
  perform public.perform_expense_change(r.expense_id, r.kind, r.proposed, r.requested_by, p_request);
  update public.expense_change_requests set status = 'approved', decided_at = now() where id = p_request;
  return 'applied';
end;
$$;

create function public.cancel_expense_change(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  r public.expense_change_requests;
begin
  select * into r from public.expense_change_requests where id = p_request for update;
  if not found or r.requested_by <> uid then
    raise exception 'Only the person who asked can cancel this request' using errcode = '42501';
  end if;
  if r.status <> 'pending' then
    raise exception 'This request has already been decided' using errcode = '22023';
  end if;
  update public.expense_change_requests set status = 'cancelled', decided_at = now() where id = p_request;
  insert into public.expense_history (expense_id, changed_by, action, new_data)
  values (r.expense_id, uid, 'change_cancelled', jsonb_build_object('request_id', p_request, 'kind', r.kind));
end;
$$;

revoke execute on function public.change_expense(uuid, text, jsonb) from public, anon;
revoke execute on function public.decide_expense_change(uuid, boolean, text) from public, anon;
revoke execute on function public.cancel_expense_change(uuid) from public, anon;
grant execute on function public.change_expense(uuid, text, jsonb) to authenticated;
grant execute on function public.decide_expense_change(uuid, boolean, text) to authenticated;
grant execute on function public.cancel_expense_change(uuid) to authenticated;

-- ---------------------------------------------------------------- backfill
-- Bills added before this migration get their 'created' history row.
insert into public.expense_history (expense_id, changed_by, action, new_data, created_at)
select e.id, e.created_by, 'created', public.expense_snapshot(e.id), e.created_at
  from public.expenses e
 where not exists (select 1 from public.expense_history h where h.expense_id = e.id);

-- ---------------------------------------------------------------- realtime
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime
      add table public.expense_change_requests, public.expense_change_approvals;
  end if;
end;
$$;
