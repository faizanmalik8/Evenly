-- Phase 6 part A: notifications (the in-app inbox) and the events that create them
-- (Feature List F1, F2 and the events table in section F; Database-Schema.md notifications;
-- NOTES.md 2026-12-14 Phase 6 decisions).
--
-- Events (Friends is dropped, so no friend or invite events):
--   member_joined       someone joined or re-joined          -> the other active members
--   expense_added       a bill was added                     -> people on the bill and its funders
--   change_requested    someone asked to edit/delete a bill  -> the funders who must approve
--   change_approved     every funder approved                -> the person who asked
--   change_rejected     a funder rejected                    -> the person who asked
--   payment_sent        "I paid"                             -> the funder
--   payment_confirmed   the funder confirmed                 -> the person who paid
--   payment_rejected    the funder rejected                  -> the person who paid
-- The person who caused an event is never notified of it.
-- balance_overdue comes in part C (daily job). Push (send-push) comes in part B and reads the
-- same rows, so pushed_at is created now.
--
-- title is the headline ("Ali added Dinner"), body is the detail and the group name
-- ("Your share is Rs 600 · Murree Trip"), as in the Figma Inbox; push uses the same two lines.
-- data holds group_id, expense_id, payment_id and url (the screen to open).

-- ------------------------------------------------------------------ table

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  type       text not null check (type in (
               'member_joined', 'expense_added', 'change_requested', 'change_approved',
               'change_rejected', 'payment_sent', 'payment_confirmed', 'payment_rejected',
               'balance_overdue')),
  title      text not null,
  body       text not null,
  data       jsonb not null default '{}',
  is_read    boolean not null default false,
  pushed_at  timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_inbox_idx on public.notifications (user_id, is_read, created_at desc);

alter table public.notifications enable row level security;

create policy "notifications: read own" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));

-- Writes only through functions (triggers create, mark_notifications_read marks read).
revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;

-- ---------------------------------------------------------------- helpers

-- "Rs 1,200", same as formatRs in the app.
create function public.format_rs(p_amount integer)
returns text
language sql
stable
set search_path = ''
as $$
  select 'Rs ' || to_char(p_amount, 'FM999,999,999,990');
$$;

create function public.person_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select full_name from public.profiles where id = p_user), 'Someone');
$$;

-- Inserts one notification, unless the receiver caused the event.
-- body = detail · group name (just the group name when there is no detail).
create function public.notify(
  p_user uuid, p_actor uuid, p_type text, p_group uuid, p_title text, p_detail text,
  p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null or p_user = p_actor then
    return;
  end if;
  insert into public.notifications (user_id, type, title, body, data)
  values (p_user, p_type, left(p_title, 200),
          left(coalesce(p_detail || ' · ', '')
               || coalesce((select name from public.groups where id = p_group), 'Evenly'), 400),
          jsonb_strip_nulls(p_data || jsonb_build_object('group_id', p_group)));
end;
$$;

revoke execute on function public.format_rs(integer) from public, anon, authenticated;
revoke execute on function public.person_name(uuid) from public, anon, authenticated;
revoke execute on function public.notify(uuid, uuid, text, uuid, text, text, jsonb)
  from public, anon, authenticated;

-- ---------------------------------------------------------------- triggers

-- Someone joined, or re-joined after leaving. The creator's own first row is not an event.
create function public.notify_member_joined()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
begin
  if new.status <> 'active' or new.role = 'creator' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'active' then
    return new;
  end if;
  for m in
    select user_id from public.group_members
     where group_id = new.group_id and status = 'active' and user_id <> new.user_id
  loop
    perform public.notify(m.user_id, new.user_id, 'member_joined', new.group_id,
      public.person_name(new.user_id) || ' joined '
        || (select name from public.groups where id = new.group_id),
      'New member',
      jsonb_build_object('url', '/groups/' || new.group_id || '?tab=members'));
  end loop;
  return new;
end;
$$;

create trigger group_members_notify_joined
  after insert or update of status on public.group_members
  for each row execute function public.notify_member_joined();

-- A bill was added: create_expense writes the 'created' history row after payers and shares,
-- so they are all in place here.
create function public.notify_expense_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.expenses;
  r record;
  headline text;
begin
  if new.action <> 'created' then
    return new;
  end if;
  select * into e from public.expenses where id = new.expense_id;
  headline := public.person_name(new.changed_by) || ' added ' || e.title || ', '
              || public.format_rs(e.total_amount);
  for r in
    select u.user_id,
           (select s.share_amount from public.expense_shares s
             where s.expense_id = e.id and s.user_id = u.user_id) as share,
           (select p.amount_paid from public.expense_payers p
             where p.expense_id = e.id and p.user_id = u.user_id) as paid
      from (select user_id from public.expense_shares where expense_id = e.id
            union
            select user_id from public.expense_payers where expense_id = e.id) u
  loop
    perform public.notify(r.user_id, new.changed_by, 'expense_added', e.group_id,
      headline,
      case when r.share is not null then 'Your share is ' || public.format_rs(r.share)
           else 'You paid ' || public.format_rs(r.paid) end,
      jsonb_build_object('expense_id', e.id,
                         'url', '/groups/' || e.group_id || '/expenses/' || e.id));
  end loop;
  return new;
end;
$$;

create trigger expense_history_notify_added
  after insert on public.expense_history
  for each row execute function public.notify_expense_added();

-- A change request needs this funder's approval (change_expense already leaves out the person
-- who asked).
create function public.notify_change_requested()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.expense_change_requests;
  e public.expenses;
begin
  select * into r from public.expense_change_requests where id = new.request_id;
  select * into e from public.expenses where id = r.expense_id;
  perform public.notify(new.funder_id, r.requested_by, 'change_requested', e.group_id,
    public.person_name(r.requested_by)
      || case when r.kind = 'delete' then ' asked to delete ' else ' asked to change ' end
      || e.title,
    'Your approval is needed',
    jsonb_build_object('expense_id', e.id,
                       'url', '/groups/' || e.group_id || '/expenses/' || e.id));
  return new;
end;
$$;

create trigger expense_change_approvals_notify_requested
  after insert on public.expense_change_approvals
  for each row execute function public.notify_change_requested();

-- The request was decided: approved by every funder, or rejected by one.
create function public.notify_change_decided()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.expenses;
  rejecter record;
  what text;
begin
  if old.status <> 'pending' or new.status not in ('approved', 'rejected') then
    return new;
  end if;
  select * into e from public.expenses where id = new.expense_id;
  what := case when new.kind = 'delete' then 'your request to delete ' else 'your change to ' end
          || e.title;
  if new.status = 'approved' then
    perform public.notify(new.requested_by, null, 'change_approved', e.group_id,
      upper(left(what, 1)) || substr(what, 2) || ' was approved',
      null,
      jsonb_build_object('expense_id', e.id,
                         'url', '/groups/' || e.group_id || '/expenses/' || e.id));
  else
    select funder_id, reason into rejecter
      from public.expense_change_approvals
     where request_id = new.id and decision = 'rejected'
     order by decided_at desc
     limit 1;
    perform public.notify(new.requested_by, rejecter.funder_id, 'change_rejected', e.group_id,
      public.person_name(rejecter.funder_id) || ' rejected ' || what,
      'Reason: ' || rejecter.reason,
      jsonb_build_object('expense_id', e.id,
                         'url', '/groups/' || e.group_id || '/expenses/' || e.id));
  end if;
  return new;
end;
$$;

create trigger expense_change_requests_notify_decided
  after update of status on public.expense_change_requests
  for each row execute function public.notify_change_decided();

-- I paid, and the funder's answer.
create function public.notify_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  url text := '/groups/' || new.group_id || '?tab=balances';
begin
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

create trigger payments_notify
  after insert or update of status on public.payments
  for each row execute function public.notify_payment();

revoke execute on function public.notify_member_joined() from public, anon, authenticated;
revoke execute on function public.notify_expense_added() from public, anon, authenticated;
revoke execute on function public.notify_change_requested() from public, anon, authenticated;
revoke execute on function public.notify_change_decided() from public, anon, authenticated;
revoke execute on function public.notify_payment() from public, anon, authenticated;

-- ---------------------------------------------------------------- mark read

-- Marks your own notifications read: the given ids, or all of them when p_ids is null.
-- Returns how many changed.
create function public.mark_notifications_read(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  changed integer;
begin
  if uid is null then
    raise exception 'Please log in again' using errcode = '42501';
  end if;
  update public.notifications
     set is_read = true
   where user_id = uid and not is_read and (p_ids is null or id = any (p_ids));
  get diagnostics changed = row_count;
  return changed;
end;
$$;

revoke execute on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

-- ---------------------------------------------------------------- realtime
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;
