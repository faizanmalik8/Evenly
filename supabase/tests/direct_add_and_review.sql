-- Direct add & bill review database tests (migration 20261229120000_direct_add_and_review.sql).
-- Runs inside a single transaction that ends with ROLLBACK so no test data stays behind.
-- Keep the default role for setup and RPCs; switch to 'authenticated' only around RLS checks,
-- and reset to 'none' right after.
--
-- Note on concurrency tests:
--   * Two members adding the same person at the exact same moment, or one user firing two
--     concurrent add_group_members calls near the 100/24h limit, require two separate Postgres
--     connections to exercise the advisory/row locks and cannot be tested inside this single
--     transaction script.

begin;

do $$
declare
  u_manan    uuid := gen_random_uuid();
  u_ali      uuid := gen_random_uuid();
  u_sara     uuid := gen_random_uuid();
  u_omar     uuid := gen_random_uuid();
  u_stranger uuid := gen_random_uuid();
  u_unknown  uuid := gen_random_uuid();

  g_base     uuid;
  g_new      uuid;
  g_other    uuid;
  g_del      uuid;
  g_heir     uuid;
  g_limit    uuid;
  g_dummy    uuid;
  g_code     text;
  res        jsonb;
  i          integer;

  e_eq       uuid;
  e_custom   uuid;
  e_item     uuid;
  e_solo     uuid;
  e_extras   uuid;
  e_locked   uuid;
  e_rem1     uuid;
  e_rem2     uuid;
  e_settle   uuid;

  req_id     uuid;
  pay_id     uuid;
  set_id     uuid;
  prop       jsonb;
  cnt        integer;
  sent       integer;
  st         text;
  s_ali      integer;
  s_sara     integer;
  s_omar     integer;
  s_manan    integer;
  total_sum  integer;
  raised     boolean;
  notif_rec  record;
  hist_rec   record;
begin
  -- ------------------------------------------------------------------ setup
  -- PostgREST embeds profile:profiles(...) on group_members; more than one FK to profiles causes PGRST201.
  select count(*) into cnt
    from pg_constraint
   where conrelid = 'public.group_members'::regclass
     and confrelid = 'public.profiles'::regclass
     and contype = 'f';
  assert cnt = 1, 'group_members must have exactly one foreign key to public.profiles';

  insert into auth.users (id, email)
  values
    (u_manan,    'manan-direct@example.test'),
    (u_ali,      'ali-direct@example.test'),
    (u_sara,     'sara-direct@example.test'),
    (u_omar,     'omar-direct@example.test'),
    (u_stranger, 'stranger-direct@example.test');

  -- handle_new_user already created the profile rows; update them as people_list.sql does.
  update public.profiles set full_name = 'Manan',    phone = '+923001111111' where id = u_manan;
  update public.profiles set full_name = 'Ali',      phone = '+923002222222' where id = u_ali;
  update public.profiles set full_name = 'Sara',     phone = '+923003333333' where id = u_sara;
  update public.profiles set full_name = 'Omar',     phone = '+923004444444' where id = u_omar;
  update public.profiles set full_name = 'Stranger', phone = '+923005555555' where id = u_stranger;

  -- Shared base group so Manan, Ali, Sara and Omar share a group (Stranger does not).
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  g_base := public.create_group('Base Group');
  select join_code into g_code from public.groups where id = g_base;

  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  perform * from public.join_group(g_code);
  perform set_config('request.jwt.claim.sub', u_sara::text, true);
  perform * from public.join_group(g_code);
  perform set_config('request.jwt.claim.sub', u_omar::text, true);
  perform * from public.join_group(g_code);

  -- ------------------------------------------------------------------ 1. Direct add & permissions
  -- Non-member cannot add; stranger and unknown UUID both return 'no_shared_group'.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  res := public.create_group_with_people('Murree Trip', array[u_ali, u_stranger, u_unknown]);
  g_new := (res ->> 'group_id')::uuid;
  assert (res -> 'results' -> 0 ->> 'status') = 'ok', 'Ali should be added';
  assert (res -> 'results' -> 1 ->> 'status') = 'no_shared_group', 'Stranger must return no_shared_group';
  assert (res -> 'results' -> 2 ->> 'status') = 'no_shared_group', 'Unknown id must return no_shared_group';

  -- Ali got 1 member_added notification (and NOT member_joined).
  select count(*) into cnt
    from public.notifications
   where user_id = u_ali and type = 'member_added' and data ->> 'group_id' = g_new::text;
  assert cnt = 1, 'Added person should receive 1 member_added notification';
  select count(*) into cnt
    from public.notifications
   where type = 'member_joined' and data ->> 'group_id' = g_new::text;
  assert cnt = 0, 'Direct add must not fire member_joined';

  -- Any active member (Ali, not creator) can add Sara and Omar -> 1 summary notification for Manan,
  -- 1 member_added each for Sara and Omar, and none of the newly added get the summary.
  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  perform * from public.add_group_members(g_new, array[u_sara, u_omar]);

  select count(*) into cnt
    from public.notifications
   where user_id = u_manan and type = 'members_added_summary' and data ->> 'group_id' = g_new::text;
  assert cnt = 1, 'Existing member should get exactly 1 summary notification';

  select count(*) into cnt
    from public.notifications
   where user_id in (u_sara, u_omar) and type = 'members_added_summary'
     and data ->> 'group_id' = g_new::text;
  assert cnt = 0, 'Newly added members must not get the summary notification';

  select count(*) into cnt
    from public.notifications
   where user_id in (u_sara, u_omar) and type = 'member_added'
     and data ->> 'group_id' = g_new::text;
  assert cnt = 2, 'Each newly added member should get 1 member_added notification';

  -- Non-member (Stranger) cannot add anyone to g_new.
  perform set_config('request.jwt.claim.sub', u_stranger::text, true);
  raised := false;
  begin
    perform * from public.add_group_members(g_new, array[u_ali]);
  exception when others then
    raised := true;
  end;
  assert raised, 'Non-member must not be able to add to group';

  -- Self, duplicate and null are refused clearly.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  raised := false;
  begin
    perform * from public.add_group_members(g_new, array[u_manan]);
  exception when others then raised := true; end;
  assert raised, 'Cannot add self';

  raised := false;
  begin
    perform * from public.add_group_members(g_new, array[u_ali, u_ali]);
  exception when others then raised := true; end;
  assert raised, 'Cannot pass duplicate ids';

  raised := false;
  begin
    perform * from public.add_group_members(g_new, array[null::uuid]);
  exception when others then raised := true; end;
  assert raised, 'Cannot pass null id';

  -- ------------------------------------------------------------------ 2. Paused, opt-out, left, removed, deleted
  -- Omar declines ("I'm not part of this") with no bills -> leaves at once, notifies Ali (added_by).
  perform set_config('request.jwt.claim.sub', u_omar::text, true);
  perform public.answer_group_add(g_new, false);

  select count(*) into cnt
    from public.group_members
   where group_id = g_new and user_id = u_omar and status = 'left' and removed_by is null;
  assert cnt = 1, 'Omar should have left with removed_by = null';

  select count(*) into cnt
    from public.notifications
   where user_id = u_ali and type = 'member_declined_group' and data ->> 'group_id' = g_new::text;
  assert cnt = 1, 'Person who added Omar should be notified when Omar declines';

  -- Omar left by themselves -> cannot be added directly back to g_new, but CAN be added to g_other.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  select status into st from public.add_group_members(g_new, array[u_omar]);
  assert st = 'left_before', 'Person who left by themselves must return left_before';

  res := public.create_group_with_people('Other Group', array[u_omar]);
  g_other := (res ->> 'group_id')::uuid;
  assert (res -> 'results' -> 0 ->> 'status') = 'ok', 'Person who left one group can be added to another';

  -- Paused joining: non-creator sees 'joining_paused' and cannot add; creator still can.
  perform public.set_join_enabled(g_new, false);
  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  select p.status into st from public.people_i_can_add(g_new) p where p.person_id = u_omar;
  assert st = 'joining_paused', 'Paused joining must report joining_paused to non-creators';
  raised := false;
  begin
    perform * from public.add_group_members(g_new, array[u_omar]);
  exception when others then raised := true; end;
  assert raised, 'Non-creator must be blocked when joining is paused';
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  perform public.set_join_enabled(g_new, true);

  -- Creator removes Sara -> Sara gets member_removed with url '/', cannot read group via RLS,
  -- non-creator gets 'removed_by_creator', creator CAN re-add Sara.
  -- Also check Fix 7: history shows changed_by = creator (u_manan) with reason = 'member_removed'.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  e_solo := public.create_expense(jsonb_build_object(
    'group_id', g_new, 'title', 'Temp Zero Bill', 'category_id', null,
    'expense_date', current_date, 'split', 'custom',
    'subtotal', 200, 'tax_amount', 0, 'service_charge', 0, 'tip_amount', 0,
    'participants', jsonb_build_array(u_manan, u_sara),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 200)),
    'custom', jsonb_build_object(u_manan::text, 200, u_sara::text, 0)
  ));
  perform set_config('request.jwt.claim.sub', u_sara::text, true);
  req_id := public.request_bill_review(e_solo, 'not_on_bill', null, 'Not needed');

  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  perform public.remove_group_member(g_new, u_sara);

  select status::text into st from public.expense_change_requests where id = req_id;
  assert st = 'cancelled', 'Removing a member must cancel their own pending bill requests';
  select * into hist_rec
    from public.expense_history
   where expense_id = e_solo and action = 'change_cancelled'
   order by id desc limit 1;
  assert hist_rec.changed_by = u_manan
     and hist_rec.new_data ->> 'reason' = 'member_removed',
    'History after removal must record the creator as changed_by with reason member_removed';
  perform * from public.change_expense(e_solo, 'delete', '{}'::jsonb);

  select * into notif_rec
    from public.notifications
   where user_id = u_sara and type = 'member_removed'
   order by created_at desc limit 1;
  assert notif_rec.id is not null and notif_rec.data ->> 'url' = '/',
    'Removed member notification must open Home (/)';

  -- RLS check: removed Sara cannot read g_new.
  perform set_config('request.jwt.claim.sub', u_sara::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into cnt from public.groups where id = g_new;
  perform set_config('role', 'none', true);
  assert cnt = 0, 'Removed member must not be able to read the group';

  -- Non-creator (Ali) cannot re-add removed Sara -> 'removed_by_creator'.
  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  select status into st from public.add_group_members(g_new, array[u_sara]);
  assert st = 'removed_by_creator', 'Only creator can re-add a removed member';

  -- Creator (Manan) re-adds Sara -> ok, clears removed_by/left_at/add_answered_at.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  select status into st from public.add_group_members(g_new, array[u_sara]);
  assert st = 'ok', 'Creator should be able to re-add a removed member';
  select count(*) into cnt
    from public.group_members
   where group_id = g_new and user_id = u_sara and status = 'active'
     and left_at is null and removed_by is null and add_answered_at is null and role = 'member';
  assert cnt = 1, 'Re-added member fields must be reset';

  -- Setting allow_direct_add = false blocks direct add with 'setting_off'.
  update public.profiles set allow_direct_add = false where id = u_sara;
  res := public.create_group_with_people('Opt Out Test', array[u_sara]);
  assert (res -> 'results' -> 0 ->> 'status') = 'setting_off',
    'User with allow_direct_add = false must return setting_off';
  update public.profiles set allow_direct_add = true where id = u_sara;

  -- Creator leaves, new creator (who was directly added) declines -> group still has 1 creator,
  -- and the old creator (who added them and then left) gets NO member_declined_group notification.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  res := public.create_group_with_people('Creator Handoff', array[u_ali, u_sara]);
  g_heir := (res ->> 'group_id')::uuid;
  -- Ensure Ali joined slightly before Sara so Ali becomes creator when Manan leaves.
  update public.group_members set joined_at = now() - interval '10 seconds'
   where group_id = g_heir and user_id = u_ali;
  perform public.leave_group(g_heir);

  delete from public.notifications
   where type = 'member_declined_group' and data ->> 'group_id' = g_heir::text;
  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  perform public.answer_group_add(g_heir, false);

  select count(*) into cnt
    from public.group_members
   where group_id = g_heir and status = 'active' and role = 'creator' and user_id = u_sara;
  assert cnt = 1, 'Group must still have one active creator (Sara) after new creator declines';

  select count(*) into cnt
    from public.notifications
   where user_id = u_manan and type = 'member_declined_group'
     and data ->> 'group_id' = g_heir::text;
  assert cnt = 0, 'Person who added someone and then left must get no declined notification';

  -- Deleted group is refused identically to unknown group.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  g_del := public.create_group('To Delete');
  perform public.archive_group(g_del);
  perform public.delete_group(g_del);
  raised := false;
  begin
    perform * from public.people_i_can_add(g_del);
  exception when others then raised := true; end;
  assert raised, 'Deleted group must be refused by people_i_can_add';

  -- Re-add Omar to g_new via join_code so g_new has Manan, Ali, Sara, Omar for bill tests.
  select join_code into g_code from public.groups where id = g_new;
  perform set_config('request.jwt.claim.sub', u_omar::text, true);
  perform * from public.join_group(g_code);

  -- ------------------------------------------------------------------ 3. Rs 1,000 example & sharing rule
  -- Ali, Sara, Omar, Manan (Manan paid Rs 1,000, equal). Ali says wrong_share = 50.
  -- Expected: Ali 50, Sara 317, Omar 317, Manan 316.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  e_eq := public.create_expense(jsonb_build_object(
    'group_id', g_new, 'title', 'Dinner', 'category_id', null,
    'expense_date', current_date, 'split', 'equal',
    'subtotal', 1000, 'tax_amount', 0, 'service_charge', 0, 'tip_amount', 0,
    'participants', jsonb_build_array(u_ali, u_sara, u_omar, u_manan),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 1000))
  ));

  -- Ali is on a bill -> answer_group_add(false) must be refused.
  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  raised := false;
  begin
    perform public.answer_group_add(g_new, false);
  exception when others then raised := true; end;
  assert raised, 'Cannot leave via answer_group_add(false) while on a bill';

  -- Preview & request wrong_share = 50.
  prop := public.preview_bill_review(e_eq, 'wrong_share', 50);
  assert (prop -> 'custom' ->> u_ali::text)::integer = 50, 'Ali must be 50';
  assert (prop -> 'custom' ->> u_sara::text)::integer = 317, 'Sara must be 317';
  assert (prop -> 'custom' ->> u_omar::text)::integer = 317, 'Omar must be 317';
  assert (prop -> 'custom' ->> u_manan::text)::integer = 316, 'Manan must be 316';

  req_id := public.request_bill_review(e_eq, 'wrong_share', 50, 'Only had water');

  -- Second waiting request on same bill is refused.
  raised := false;
  begin
    perform public.request_bill_review(e_eq, 'not_on_bill', null, null);
  exception when others then raised := true; end;
  assert raised, 'Second pending request on same bill must be refused';

  -- Rejecting a review request without a reason is refused.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  raised := false;
  begin
    perform public.decide_expense_change(req_id, false, '   ');
  exception when others then raised := true; end;
  assert raised, 'Rejecting a review request without a reason must be refused';

  -- Approve it -> shares applied AND Sara & Omar get share_changed (not Ali, not Manan).
  delete from public.notifications where type = 'share_changed';
  assert public.decide_expense_change(req_id, true, null) = 'applied', 'Should apply';

  select share_amount into s_ali   from public.expense_shares where expense_id = e_eq and user_id = u_ali;
  select share_amount into s_sara  from public.expense_shares where expense_id = e_eq and user_id = u_sara;
  select share_amount into s_omar  from public.expense_shares where expense_id = e_eq and user_id = u_omar;
  select share_amount into s_manan from public.expense_shares where expense_id = e_eq and user_id = u_manan;
  assert s_ali = 50 and s_sara = 317 and s_omar = 317 and s_manan = 316,
    'Saved shares must match 50 / 317 / 317 / 316';

  select count(*) into cnt from public.notifications
   where type = 'share_changed' and user_id in (u_sara, u_omar);
  assert cnt = 2, 'Sara and Omar should get share_changed notifications';
  select count(*) into cnt from public.notifications
   where type = 'share_changed' and user_id in (u_ali, u_manan);
  assert cnt = 0, 'Requester and approver must not get share_changed notifications';

  -- Title-only edit must notify nobody.
  delete from public.notifications where type = 'share_changed';
  perform * from public.change_expense(
    e_eq, 'edit',
    public.expense_snapshot(e_eq) || jsonb_build_object('title', 'Dinner Renamed')
  );
  select count(*) into cnt from public.notifications where type = 'share_changed';
  assert cnt = 0, 'Title-only edit must not send share_changed notifications';

  -- ------------------------------------------------------------------ 4. not_on_bill (equal, custom, by_item, refusals)
  -- Custom bill: Ali 200, Sara 300, Omar 500; Ali not_on_bill -> Sara 375, Omar 625.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  e_custom := public.create_expense(jsonb_build_object(
    'group_id', g_new, 'title', 'Custom Split', 'category_id', null,
    'expense_date', current_date, 'split', 'custom',
    'subtotal', 1000, 'tax_amount', 0, 'service_charge', 0, 'tip_amount', 0,
    'participants', jsonb_build_array(u_ali, u_sara, u_omar),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 1000)),
    'custom', jsonb_build_object(u_ali::text, 200, u_sara::text, 300, u_omar::text, 500)
  ));
  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  prop := public.preview_bill_review(e_custom, 'not_on_bill', null);
  assert (prop -> 'custom' ->> u_sara::text)::integer = 375
     and (prop -> 'custom' ->> u_omar::text)::integer = 625,
    'Custom not_on_bill must redistribute proportionally (375 / 625)';

  -- By-item bill: shared item works; solo item refuses.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  e_item := public.create_expense(jsonb_build_object(
    'group_id', g_new, 'title', 'Cafe', 'category_id', null,
    'expense_date', current_date, 'split', 'by_item',
    'subtotal', 500, 'tax_amount', 0, 'service_charge', 0, 'tip_amount', 0,
    'participants', jsonb_build_array(u_ali, u_sara, u_omar),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 500)),
    'items', jsonb_build_array(
      jsonb_build_object('name', 'Pizza', 'price', 400, 'sharers', jsonb_build_array(u_ali, u_sara)),
      jsonb_build_object('name', 'Tea',   'price', 100, 'sharers', jsonb_build_array(u_omar))
    )
  ));
  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  prop := public.preview_bill_review(e_item, 'not_on_bill', null);
  assert jsonb_array_length(prop -> 'items' -> 0 -> 'sharers') = 1,
    'Ali should be removed from shared Pizza item';

  perform set_config('request.jwt.claim.sub', u_omar::text, true);
  raised := false;
  begin
    perform public.preview_bill_review(e_item, 'not_on_bill', null);
  exception when others then raised := true; end;
  assert raised, 'Solo sharer on Tea must be refused';

  -- Solo participant bill refuses not_on_bill.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  e_solo := public.create_expense(jsonb_build_object(
    'group_id', g_new, 'title', 'Solo', 'category_id', null,
    'expense_date', current_date, 'split', 'equal',
    'subtotal', 300, 'tax_amount', 0, 'service_charge', 0, 'tip_amount', 0,
    'participants', jsonb_build_array(u_ali),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 300))
  ));
  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  raised := false;
  begin
    perform public.preview_bill_review(e_solo, 'not_on_bill', null);
  exception when others then raised := true; end;
  assert raised, 'Only participant on bill must be refused';

  -- Bill with extras and several funders: shares always add up to total_amount.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  e_extras := public.create_expense(jsonb_build_object(
    'group_id', g_new, 'title', 'Fancy Dinner', 'category_id', null,
    'expense_date', current_date, 'split', 'equal',
    'subtotal', 1000, 'tax_amount', 150, 'service_charge', 50, 'tip_amount', 33,
    'participants', jsonb_build_array(u_ali, u_sara, u_omar, u_manan),
    'payers', jsonb_build_array(
      jsonb_build_object('user_id', u_manan, 'amount', 733),
      jsonb_build_object('user_id', u_omar,  'amount', 500)
    )
  ));
  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  req_id := public.request_bill_review(e_extras, 'wrong_share', 100, 'No dessert');
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  assert public.decide_expense_change(req_id, true, null) = 'approved', 'First funder approves';
  perform set_config('request.jwt.claim.sub', u_omar::text, true);
  assert public.decide_expense_change(req_id, true, null) = 'applied', 'Second funder applies';
  select sum(share_amount) into total_sum from public.expense_shares where expense_id = e_extras;
  assert total_sum = 1233, 'Shares with extras and multiple funders must sum to total_amount (1233)';

  -- ------------------------------------------------------------------ 5. Limit of 3 & locked bill
  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  req_id := public.request_bill_review(e_custom, 'wrong_share', 100, 'Try 1');
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  perform public.decide_expense_change(req_id, false, 'No 1');

  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  req_id := public.request_bill_review(e_custom, 'wrong_share', 120, 'Try 2');
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  perform public.decide_expense_change(req_id, false, 'No 2');

  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  req_id := public.request_bill_review(e_custom, 'wrong_share', 140, 'Try 3');
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  perform public.decide_expense_change(req_id, false, 'No 3');

  -- 4th request must be refused.
  perform set_config('request.jwt.claim.sub', u_ali::text, true);
  raised := false;
  begin
    perform public.request_bill_review(e_custom, 'wrong_share', 160, 'Try 4');
  exception when others then raised := true; end;
  assert raised, '4th review request on the same bill must be refused';

  -- Locked bill refuses review requests.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  e_locked := public.create_expense(jsonb_build_object(
    'group_id', g_other, 'title', 'Locked Bill', 'category_id', null,
    'expense_date', current_date, 'split', 'equal',
    'subtotal', 400, 'tax_amount', 0, 'service_charge', 0, 'tip_amount', 0,
    'participants', jsonb_build_array(u_manan, u_omar),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 400))
  ));
  perform set_config('request.jwt.claim.sub', u_omar::text, true);
  pay_id := public.record_payment(g_other, u_manan, 200, null, null, null);
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  perform public.respond_payment(pay_id, true, null);

  perform set_config('request.jwt.claim.sub', u_omar::text, true);
  raised := false;
  begin
    perform public.request_bill_review(e_locked, 'not_on_bill', null, null);
  exception when others then raised := true; end;
  assert raised, 'Locked bill must refuse review requests';

  -- ------------------------------------------------------------------ 6. Total view outdated check
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  e_settle := public.create_expense(jsonb_build_object(
    'group_id', g_other, 'title', 'Settle Test', 'category_id', null,
    'expense_date', current_date, 'split', 'equal',
    'subtotal', 600, 'tax_amount', 0, 'service_charge', 0, 'tip_amount', 0,
    'participants', jsonb_build_array(u_manan, u_omar),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 600))
  ));
  -- Wait: Omar owes Manan 300 in g_other plus whatever in g_new. Check exact net and request settlement.
  perform set_config('request.jwt.claim.sub', u_omar::text, true);
  select coalesce(sum(case when user_a = u_omar then a_owes_b else -a_owes_b end), 0)
    into total_sum
    from public.pair_balances b
    join public.groups g on g.id = b.group_id
   where g.status = 'active' and g.deleted_at is null
     and b.user_a = least(u_omar, u_manan) and b.user_b = greatest(u_omar, u_manan);
  assert total_sum > 0, 'Omar should owe Manan net > 0';
  set_id := public.request_settlement(u_manan, total_sum, null, null, null);

  -- Manan edits e_settle directly -> waiting settlement must become outdated.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  perform * from public.change_expense(
    e_settle, 'edit',
    public.expense_snapshot(e_settle) || jsonb_build_object(
      'subtotal', 800,
      'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 800))
    )
  );
  select status::text into st from public.settlements where id = set_id;
  assert st = 'outdated', 'Edited bill must still mark waiting Total view settlement outdated';

  -- ------------------------------------------------------------------ 7. Overdue reminders pause & 14-day cap
  -- Create a fresh group with Manan and Sara, two old bills (5 days ago):
  -- Bill 1 (Rs 400 -> Sara owes 200) under review, Bill 2 (Rs 600 -> Sara owes 300) not under review.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  res := public.create_group_with_people('Reminder Group', array[u_sara]);
  g_other := (res ->> 'group_id')::uuid;

  e_rem1 := public.create_expense(jsonb_build_object(
    'group_id', g_other, 'title', 'Under Review', 'category_id', null,
    'expense_date', current_date - 5, 'split', 'equal',
    'subtotal', 400, 'tax_amount', 0, 'service_charge', 0, 'tip_amount', 0,
    'participants', jsonb_build_array(u_manan, u_sara),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 400))
  ));
  update public.expenses set created_at = now() - interval '5 days' where id = e_rem1;

  -- Sara requests review on e_rem1 -> only bill is under review, so reminder sends nothing.
  perform set_config('request.jwt.claim.sub', u_sara::text, true);
  req_id := public.request_bill_review(e_rem1, 'not_on_bill', null, 'Was not there');

  delete from public.notifications where type = 'balance_overdue' and data ->> 'group_id' = g_other::text;
  sent := public.send_overdue_reminders(3, 7);
  select count(*) into cnt
    from public.notifications
   where user_id = u_sara and type = 'balance_overdue' and data ->> 'group_id' = g_other::text;
  assert cnt = 0, 'No overdue reminder should be sent when the only bill is under review';

  -- Add a second old bill (Sara owes 300) -> reminder should say Rs 300 (excluding the Rs 200 under review).
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  e_rem2 := public.create_expense(jsonb_build_object(
    'group_id', g_other, 'title', 'Normal Old Bill', 'category_id', null,
    'expense_date', current_date - 5, 'split', 'equal',
    'subtotal', 600, 'tax_amount', 0, 'service_charge', 0, 'tip_amount', 0,
    'participants', jsonb_build_array(u_manan, u_sara),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 600))
  ));
  update public.expenses set created_at = now() - interval '5 days' where id = e_rem2;

  sent := public.send_overdue_reminders(3, 7);
  select * into notif_rec
    from public.notifications
   where user_id = u_sara and type = 'balance_overdue' and data ->> 'group_id' = g_other::text
   order by created_at desc limit 1;
  assert notif_rec.id is not null and notif_rec.title like '%Rs 300%',
    'Overdue reminder must leave out the bill under review (expected Rs 300, got: ' || coalesce(notif_rec.title, 'null') || ')';

  -- After 14 days, the paused bill is counted again (total Rs 500).
  delete from public.notifications where type = 'balance_overdue' and data ->> 'group_id' = g_other::text;
  update public.expense_change_requests
     set created_at = now() - interval '15 days'
   where id = req_id;

  sent := public.send_overdue_reminders(3, 7);
  select * into notif_rec
    from public.notifications
   where user_id = u_sara and type = 'balance_overdue' and data ->> 'group_id' = g_other::text
   order by created_at desc limit 1;
  assert notif_rec.id is not null and notif_rec.title like '%Rs 500%',
    'After 14 days the bill under review must be counted again (expected Rs 500, got: ' || coalesce(notif_rec.title, 'null') || ')';

  -- ------------------------------------------------------------------ 8. 100/24h limit keeps the group
  -- Put u_omar at 99 direct adds in the last 24h, then create a group with 2 people:
  -- 1st person is added ('ok'), 2nd gets 'limit_reached', and the group still exists.
  perform set_config('request.jwt.claim.sub', u_omar::text, true);
  for i in 1 .. 99 loop
    g_dummy := public.create_group('Limit Fill ' || i);
    insert into public.group_members (group_id, user_id, role, status, added_by, added_at)
    values (g_dummy, u_ali, 'member', 'active', u_omar, now());
  end loop;

  res := public.create_group_with_people('Over Limit Group', array[u_ali, u_sara]);
  g_limit := (res ->> 'group_id')::uuid;
  assert g_limit is not null, 'Group must still be created when hitting the 100/24h limit';
  assert exists (select 1 from public.groups where id = g_limit), 'Created group must exist';
  assert (res -> 'results' -> 0 ->> 'status') = 'ok', '100th add should succeed';
  assert (res -> 'results' -> 1 ->> 'status') = 'limit_reached', '101st add should return limit_reached';

  raise notice 'All direct_add_and_review assertions passed!';
end;
$$;

rollback;
