-- Private balances (NOTES 2026-12-19): each person sees only their own money lines.
--   * Payments: only the payer and the receiver can read a payment (was: every group member).
--   * Balances: the pair_balances / group_member_balances views are no longer readable by users.
--     my_pair_balances() returns only the pairs I am part of. A funder therefore sees everyone
--     who owes them, and nobody sees debts between two other people.
--   * group_balance_summary() gives the group-wide numbers the screens still need without
--     showing anyone else's lines: the total still pending (E7), how many payments settle the
--     group today, and Simplify (E6) worked out for the whole group but listing only my steps.
-- Bills (expenses, shares, debts) stay readable by every member, as before.
-- The server functions that check balances (record_payment, archive_group, delete_group, the
-- overdue reminder) are security definer and keep reading the full views.

-- ---------------------------------------------------------------- payments

drop policy "payments: members read" on public.payments;

create policy "payments: payer or receiver reads"
  on public.payments for select to authenticated
  using ((select auth.uid()) in (payer_id, receiver_id) and public.is_group_member(group_id));

-- ---------------------------------------------------------------- balances

revoke select on public.pair_balances, public.group_member_balances from authenticated;

-- My pairs: in one group, or in all my groups when p_group is null. Positive a_owes_b means
-- user_a owes user_b (same shape as pair_balances).
create function public.my_pair_balances(p_group uuid default null)
returns table (group_id uuid, user_a uuid, user_b uuid, a_owes_b integer)
language sql
stable
security definer
set search_path = ''
as $$
  select b.group_id, b.user_a, b.user_b, b.a_owes_b
    from public.pair_balances b
   where (select auth.uid()) in (b.user_a, b.user_b)
     and (p_group is null or b.group_id = p_group)
     and public.is_group_member(b.group_id);
$$;

revoke execute on function public.my_pair_balances(uuid) from public, anon;
grant execute on function public.my_pair_balances(uuid) to authenticated;

-- Group-wide numbers without anyone's lines:
--   { "total_pending": int,   -- everything still owed between people in the group (E7)
--     "open_pairs": int,      -- payments that settle the group today (one per open pair)
--     "step_count": int,      -- payments Simplify needs for the whole group
--     "my_steps": [ { "from": uuid, "to": uuid, "amount": int } ] }  -- only steps with me
-- Simplify (E6, preview only): first pair people whose amounts match exactly, then repeatedly let
-- the person who owes most pay the person owed most (ties by user id). Same method the app used.
create function public.group_balance_summary(p_group uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  total integer;
  pairs integer;
  d_ids uuid[] := '{}';
  d_left integer[] := '{}';
  c_ids uuid[] := '{}';
  c_left integer[] := '{}';
  t_from uuid[] := '{}';
  t_to uuid[] := '{}';
  t_amt integer[] := '{}';
  r record;
  i integer;
  j integer;
  di integer;
  ci integer;
  amt integer;
  mine jsonb;
begin
  if uid is null then
    raise exception 'Please log in again' using errcode = '42501';
  end if;
  if not public.is_group_member(p_group) then
    raise exception 'You are not a member of this group' using errcode = '42501';
  end if;

  select coalesce(sum(abs(a_owes_b)), 0)::integer, count(*) filter (where a_owes_b <> 0)::integer
    into total, pairs
    from public.pair_balances
   where group_id = p_group;

  for r in
    select user_id, net from public.group_member_balances
     where group_id = p_group and net <> 0
     order by user_id
  loop
    if r.net < 0 then
      d_ids := d_ids || r.user_id;
      d_left := d_left || (-r.net);
    else
      c_ids := c_ids || r.user_id;
      c_left := c_left || r.net;
    end if;
  end loop;

  -- 1. exact matches
  for i in 1 .. coalesce(array_length(d_ids, 1), 0) loop
    for j in 1 .. coalesce(array_length(c_ids, 1), 0) loop
      if c_left[j] > 0 and c_left[j] = d_left[i] then
        t_from := t_from || d_ids[i];
        t_to := t_to || c_ids[j];
        t_amt := t_amt || d_left[i];
        c_left[j] := 0;
        d_left[i] := 0;
        exit;
      end if;
    end loop;
  end loop;

  -- 2. largest debtor pays largest creditor (arrays are in user id order, so the first of equals
  --    has the smallest id)
  loop
    di := null;
    for i in 1 .. coalesce(array_length(d_ids, 1), 0) loop
      if d_left[i] > 0 and (di is null or d_left[i] > d_left[di]) then
        di := i;
      end if;
    end loop;
    ci := null;
    for j in 1 .. coalesce(array_length(c_ids, 1), 0) loop
      if c_left[j] > 0 and (ci is null or c_left[j] > c_left[ci]) then
        ci := j;
      end if;
    end loop;
    exit when di is null or ci is null;
    amt := least(d_left[di], c_left[ci]);
    t_from := t_from || d_ids[di];
    t_to := t_to || c_ids[ci];
    t_amt := t_amt || amt;
    d_left[di] := d_left[di] - amt;
    c_left[ci] := c_left[ci] - amt;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('from', f, 'to', t, 'amount', a)
                            order by a desc, f, t), '[]'::jsonb)
    into mine
    from unnest(t_from, t_to, t_amt) as s(f, t, a)
   where uid in (f, t);

  return jsonb_build_object(
    'total_pending', total,
    'open_pairs', pairs,
    'step_count', coalesce(array_length(t_amt, 1), 0),
    'my_steps', mine);
end;
$$;

revoke execute on function public.group_balance_summary(uuid) from public, anon;
grant execute on function public.group_balance_summary(uuid) to authenticated;
