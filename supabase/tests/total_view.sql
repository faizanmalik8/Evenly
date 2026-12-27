-- Database tests for Total view (migration 20261228120000_total_view.sql).
-- Runs inside a single transaction that always ends with ROLLBACK so nothing is left behind.
--
-- Covers:
--   1. Rs 500 (Dinner) and Rs 200 (Murree) example -> both group balances end at zero.
--   2. A third member's balance does not change.
--   3. A new bill added while a settlement is waiting remains as a new balance after confirmation.
--   4. An edited or deleted covered bill makes the settlement outdated and moves no balance.
--   5. Two requests cannot both be pending, and a second confirmation is refused.
--   6. A group payment and a total settlement cannot wait together.
--   7. Another group member cannot read the settlement, its lines or its bills (RLS).
--   8. After a settlement, a payment for a new bill locks that new bill.
--   9. Refuses settling with yourself or with someone you share no group with.
--  10. Other group members cannot read payment_allocations (RLS).
--  11. respond_settlement and respond_payment refuse p_confirm = null.
--
-- Note: locking groups and expenses inside request_settlement to prevent a concurrent bill edit
-- from splitting the snapshot requires two database connections, so it cannot be tested in this
-- single-connection script.

begin;

do $$
declare
  u_manan    uuid := '11111111-1111-4111-8111-111111111111';
  u_bilal    uuid := '22222222-2222-4222-8222-222222222222';
  u_faizan   uuid := '33333333-3333-4333-8333-333333333333';
  u_stranger uuid := '44444444-4444-4444-8444-444444444444';

  g_dinner   uuid;
  g_murree   uuid;
  c_dinner   text;
  c_murree   text;

  e_dinner   uuid;
  e_murree   uuid;
  e_new_bill uuid;
  e_edit_bill uuid;

  s1         uuid;
  s2         uuid;
  p1         uuid;
  res        text;
  cnt        integer;
  faizan_bal integer;
  raised     boolean;
begin
  -- Create test users in auth.users (handle_new_user trigger creates profiles).
  insert into auth.users (id, email, raw_user_meta_data)
  values
    (u_manan,    'manan@test.local',    '{"full_name":"Manan"}'::jsonb),
    (u_bilal,    'bilal@test.local',    '{"full_name":"Bilal"}'::jsonb),
    (u_faizan,   'faizan@test.local',   '{"full_name":"Faizan"}'::jsonb),
    (u_stranger, 'stranger@test.local', '{"full_name":"Stranger"}'::jsonb);

  -- Helper: act as Manan
  perform set_config('request.jwt.claim.sub', u_manan::text, true);

  -- Create two groups: Dinner and Murree
  g_dinner := public.create_group('Dinner');
  g_murree := public.create_group('Murree');
  select join_code into c_dinner from public.groups where id = g_dinner;
  select join_code into c_murree from public.groups where id = g_murree;

  -- Bilal and Faizan join both groups
  perform set_config('request.jwt.claim.sub', u_bilal::text, true);
  perform public.join_group(c_dinner);
  perform public.join_group(c_murree);

  perform set_config('request.jwt.claim.sub', u_faizan::text, true);
  perform public.join_group(c_dinner);
  perform public.join_group(c_murree);

  -- -------------------------------------------------------------------------
  -- 9. Self and stranger checks
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  raised := false;
  begin
    perform public.request_settlement(u_manan, 0);
  exception when others then
    raised := true;
  end;
  assert raised, 'Should refuse settling with yourself';

  raised := false;
  begin
    perform public.request_settlement(u_stranger, 0);
  exception when others then
    raised := true;
  end;
  assert raised, 'Should refuse settling with someone you share no group with';

  -- -------------------------------------------------------------------------
  -- 1 & 2. Rs 500 (Dinner: Bilal owes Manan) & Rs 200 (Murree: Manan owes Bilal)
  --        plus Faizan owes Manan Rs 500 in Dinner (third member).
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  e_dinner := public.create_expense(jsonb_build_object(
    'group_id', g_dinner,
    'title', 'BBQ Dinner',
    'split', 'equal',
    'subtotal', 1500,
    'participants', jsonb_build_array(u_manan, u_bilal, u_faizan),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 1500))
  ));

  perform set_config('request.jwt.claim.sub', u_bilal::text, true);
  e_murree := public.create_expense(jsonb_build_object(
    'group_id', g_murree,
    'title', 'Chai stop',
    'split', 'equal',
    'subtotal', 400,
    'participants', jsonb_build_array(u_manan, u_bilal),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_bilal, 'amount', 400))
  ));

  -- Check initial balances: Bilal owes Manan 500 in Dinner, Manan owes Bilal 200 in Murree -> net 300.
  assert public.pair_owed(g_dinner, u_bilal, u_manan) = 500, 'Expected Bilal to owe Manan 500 in Dinner';
  assert public.pair_owed(g_murree, u_manan, u_bilal) = 200, 'Expected Manan to owe Bilal 200 in Murree';
  assert public.pair_owed(g_dinner, u_faizan, u_manan) = 500, 'Expected Faizan to owe Manan 500 in Dinner';

  -- Bilal requests total settlement of Rs 300
  perform set_config('request.jwt.claim.sub', u_bilal::text, true);
  s1 := public.request_settlement(u_manan, 300);

  -- -------------------------------------------------------------------------
  -- 5. Two requests cannot both be pending
  -- -------------------------------------------------------------------------
  raised := false;
  begin
    perform public.request_settlement(u_manan, 300);
  exception when others then
    raised := true;
  end;
  assert raised, 'Should refuse second pending settlement for the same pair';

  -- -------------------------------------------------------------------------
  -- 6. A group payment cannot start while a total settlement is waiting
  -- -------------------------------------------------------------------------
  raised := false;
  begin
    perform public.record_payment(g_dinner, u_manan, 100);
  exception when others then
    raised := true;
  end;
  assert raised, 'Should refuse group payment while total settlement is waiting';

  -- -------------------------------------------------------------------------
  -- 7. Another group member (Faizan) cannot read the settlement, its lines or its bills (RLS)
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', u_faizan::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into cnt from public.settlements where id = s1;
  assert cnt = 0, 'Faizan must not read Manan/Bilal settlement';
  select count(*) into cnt from public.settlement_lines where settlement_id = s1;
  assert cnt = 0, 'Faizan must not read Manan/Bilal settlement_lines';
  select count(*) into cnt from public.settlement_bills where settlement_id = s1;
  assert cnt = 0, 'Faizan must not read Manan/Bilal settlement_bills';
  perform set_config('role', 'none', true);

  -- -------------------------------------------------------------------------
  -- 3. Add a new bill while s1 is waiting -> must stay open after s1 confirms
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  e_new_bill := public.create_expense(jsonb_build_object(
    'group_id', g_dinner,
    'title', 'Dessert',
    'split', 'equal',
    'subtotal', 200,
    'participants', jsonb_build_array(u_manan, u_bilal),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 200))
  ));

  -- 11a. respond_settlement refuses p_confirm = null
  raised := false;
  begin
    perform public.respond_settlement(s1, null, null);
  exception when others then
    raised := true;
  end;
  assert raised, 'respond_settlement must refuse p_confirm = null';
  assert (select status from public.settlements where id = s1) = 'pending',
    's1 must remain pending after null p_confirm';

  -- Manan confirms s1
  res := public.respond_settlement(s1, true, null);
  assert res = 'confirmed', 'Expected s1 to confirm, got ' || coalesce(res, 'null');

  -- 10. Another group member (Faizan) cannot read payment_allocations for s1
  perform set_config('request.jwt.claim.sub', u_faizan::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into cnt
    from public.payment_allocations a
   where a.expense_id in (e_dinner, e_murree);
  assert cnt = 0, 'Faizan must not read payment_allocations for Manan/Bilal settlement';
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claim.sub', u_manan::text, true);

  -- Second confirmation must be refused
  raised := false;
  begin
    perform public.respond_settlement(s1, true, null);
  exception when others then
    raised := true;
  end;
  assert raised, 'Second confirmation must be refused';

  -- Balances after s1:
  --   Murree: 0 (e_murree settled & locked)
  --   Dinner: Bilal owes Manan 100 (only e_new_bill remains; e_dinner settled & locked)
  --   Faizan: still owes Manan 500 in Dinner (unchanged)
  assert public.pair_owed(g_murree, u_manan, u_bilal) = 0, 'Murree balance should be 0';
  assert public.pair_owed(g_dinner, u_bilal, u_manan) = 100, 'Dinner balance should be 100 (new bill only)';
  faizan_bal := public.pair_owed(g_dinner, u_faizan, u_manan);
  assert faizan_bal = 500, 'Faizan balance must remain 500, got ' || faizan_bal;

  -- Both covered bills must be locked; new bill must still be open
  assert (select status from public.expenses where id = e_dinner) = 'locked', 'e_dinner should be locked';
  assert (select status from public.expenses where id = e_murree) = 'locked', 'e_murree should be locked';
  assert (select status from public.expenses where id = e_new_bill) = 'open', 'e_new_bill should stay open';

  -- -------------------------------------------------------------------------
  -- 8. After a settlement, a group payment for the new bill locks that new bill
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', u_bilal::text, true);
  p1 := public.record_payment(g_dinner, u_manan, 100);

  -- Also verify (6 in reverse): cannot start total settlement while p1 is pending
  raised := false;
  begin
    perform public.request_settlement(u_manan, 100);
  exception when others then
    raised := true;
  end;
  assert raised, 'Should refuse total settlement while a group payment is pending';

  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  -- 11b. respond_payment refuses p_confirm = null
  raised := false;
  begin
    perform public.respond_payment(p1, null, null);
  exception when others then
    raised := true;
  end;
  assert raised, 'respond_payment must refuse p_confirm = null';
  assert (select status from public.payments where id = p1) = 'pending',
    'p1 must remain pending after null p_confirm';

  res := public.respond_payment(p1, true, null);
  assert res = 'confirmed', 'Group payment for new bill should confirm';
  assert public.pair_owed(g_dinner, u_bilal, u_manan) = 0, 'Dinner balance should now be 0';
  assert (select status from public.expenses where id = e_new_bill) = 'locked', 'e_new_bill should now be locked';

  -- -------------------------------------------------------------------------
  -- 4. An edited covered bill makes a waiting settlement outdated and moves no balance
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  e_edit_bill := public.create_expense(jsonb_build_object(
    'group_id', g_dinner,
    'title', 'Coffee',
    'split', 'equal',
    'subtotal', 600,
    'participants', jsonb_build_array(u_manan, u_bilal),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 600))
  ));

  perform set_config('request.jwt.claim.sub', u_bilal::text, true);
  s2 := public.request_settlement(u_manan, 300);

  -- Title-only edit must NOT make s2 outdated
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  perform public.change_expense(e_edit_bill, 'edit', jsonb_build_object(
    'title', 'Iced Coffee',
    'split', 'equal',
    'subtotal', 600,
    'participants', jsonb_build_array(u_manan, u_bilal),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 600))
  ));
  assert (select status from public.settlements where id = s2) = 'pending',
    'Title-only edit must keep pending settlement pending';

  -- Manan (sole funder) edits the bill amount from 600 to 800 -> s2 becomes outdated
  perform public.change_expense(e_edit_bill, 'edit', jsonb_build_object(
    'title', 'Iced Coffee',
    'split', 'equal',
    'subtotal', 800,
    'participants', jsonb_build_array(u_manan, u_bilal),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 800))
  ));

  assert (select status from public.settlements where id = s2) = 'outdated',
    'Editing a covered bill debt must mark pending settlement outdated';
  assert public.pair_owed(g_dinner, u_bilal, u_manan) = 400,
    'Balance should reflect edited bill (400) with no settlement applied';

  -- Deleting a covered bill also makes a pending settlement outdated
  perform set_config('request.jwt.claim.sub', u_bilal::text, true);
  s2 := public.request_settlement(u_manan, 400);
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  perform public.change_expense(e_edit_bill, 'delete', '{}'::jsonb);
  assert (select status from public.settlements where id = s2) = 'outdated',
    'Deleting a covered bill must mark pending settlement outdated';
  assert public.pair_owed(g_dinner, u_bilal, u_manan) = 0,
    'Balance should be 0 after bill deletion';

  raise notice 'All total_view.sql assertions passed.';
end;
$$;

rollback;
