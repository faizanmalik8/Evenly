-- Phase 6 part C: overdue reminders (Feature List F3; NOTES.md 2026-12-14 Phase 6 decisions).
--
-- Rule (decided by the user):
--   * For each person who owes a funder in a group (net, as on the Balances tab), find their
--     oldest bill with that funder that confirmed payments have not covered yet (oldest first by
--     bill date, then when it was added: the same order as the bill lock).
--   * If that bill was added 3 or more days ago, remind them ("balance_overdue").
--   * Then again every 7 days, while they still owe that funder in that group.
--   * No reminder while they have an "I paid" to that funder in that group waiting for an answer.
--   * Archived groups are skipped (their balances are zero anyway).
-- The reminder goes to the Inbox and, through the part B trigger, as a push.
--
-- Runs daily at 13:00 UTC (6 pm in Pakistan) with pg_cron. To try it at once in the SQL Editor:
--   select public.send_overdue_reminders();      -- the real rule
--   select public.send_overdue_reminders(0);     -- counts bills added today as overdue (testing)

create extension if not exists pg_cron;

create index if not exists notifications_overdue_idx
  on public.notifications (user_id, created_at desc) where type = 'balance_overdue';

-- Returns how many reminders it created.
create function public.send_overdue_reminders(p_after_days integer default 3, p_every_days integer default 7)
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
    -- every debtor -> creditor pair that has had a bill in an active group
    select distinct e.group_id, d.debtor_id, d.creditor_id
      from public.expense_debts d
      join public.expenses e on e.id = d.expense_id
      join public.groups g on g.id = e.group_id
     where e.status <> 'deleted' and g.status = 'active'
  loop
    owed := public.pair_owed(r.group_id, r.debtor_id, r.creditor_id);
    continue when owed <= 0;

    -- an "I paid" is waiting for this funder's answer
    continue when exists (
      select 1 from public.payments p
       where p.group_id = r.group_id and p.payer_id = r.debtor_id
         and p.receiver_id = r.creditor_id and p.status = 'pending');

    -- reminded recently (an hour's slack so a daily job keeps a steady weekly rhythm)
    continue when exists (
      select 1 from public.notifications n
       where n.user_id = r.debtor_id and n.type = 'balance_overdue'
         and n.data ->> 'group_id' = r.group_id::text
         and n.data ->> 'creditor_id' = r.creditor_id::text
         and n.created_at > now() - make_interval(days => p_every_days) + interval '1 hour');

    -- when the oldest bill not yet covered by confirmed payments was added
    select e.created_at into oldest
      from public.expense_debts d
      join public.expenses e on e.id = d.expense_id
     where e.group_id = r.group_id and e.status <> 'deleted'
       and d.debtor_id = r.debtor_id and d.creditor_id = r.creditor_id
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

-- Daily at 13:00 UTC = 18:00 Pakistan time. Scheduling again under the same name replaces it.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('evenly-overdue-reminders', '0 13 * * *',
                          'select public.send_overdue_reminders()');
  end if;
end;
$$;
