-- Phase 7: My Spending (Feature List G1-G4; TechStack 5.9; NOTES.md 2026-12-18 Phase 7).
--
-- Spending = my share of each bill (what I owe for it, not what I paid), by the bill's date,
-- across all my groups. Deleted bills don't count; locked ones do.
--
-- Difference from the schema draft: a function instead of the monthly_spending view.
-- The view runs with the reader's rights, so bills from a group I left would vanish from my
-- history. The user decided (2026-12-18) that past shares keep counting after leaving, so this
-- security definer function returns only MY share rows, with just what the screen needs:
-- bill title, date, category, group name, my share, and whether I can still open the bill.
-- Totals per month and category are added up in the app (one small query per screen).

create function public.my_spending(p_from date, p_to date)
returns table (
  expense_id    uuid,
  group_id      uuid,
  group_name    text,
  title         text,
  expense_date  date,
  category_id   uuid,
  category_name text,
  category_icon text,
  share_amount  integer,
  can_open      boolean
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
    select e.id, e.group_id, g.name, e.title, e.expense_date, e.category_id,
           c.name, c.icon, s.share_amount, public.is_group_member(e.group_id)
      from public.expense_shares s
      join public.expenses e on e.id = s.expense_id
      join public.groups g on g.id = e.group_id
      left join public.categories c on c.id = e.category_id
     where s.user_id = uid
       and s.share_amount > 0
       and e.status <> 'deleted'
       and e.expense_date between p_from and p_to
     order by e.expense_date desc, e.created_at desc, e.id;
end;
$$;

revoke execute on function public.my_spending(date, date) from public, anon;
grant execute on function public.my_spending(date, date) to authenticated;
