-- Fix: saving a bill failed on the hosted project with "DELETE requires a WHERE clause".
--
-- Supabase runs the pg-safeupdate extension on API connections. It refuses any DELETE or
-- UPDATE without a WHERE clause, even inside a function. split_expense() emptied its scratch
-- table with a bare "delete from pg_temp.split_net;", so every new or edited bill failed.
-- This redefines split_expense() unchanged except that line, which now says "where true".
-- (The local test database has no pg-safeupdate, so the tests did not catch it.)

create or replace function public.split_expense(p_expense uuid)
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
  delete from pg_temp.split_net where true;  -- a WHERE is required by Supabase (pg-safeupdate)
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
