-- Database tests for People list (migration 20261228180000_people_list.sql).
-- Runs inside a single transaction that always ends with ROLLBACK so nothing is left behind.
-- Default role is kept for setup and calculations; role is switched to 'authenticated' only
-- around the RLS / privilege checks and reset to 'none' right after.
--
-- Covers:
--   1. Another user cannot read my saved people, and cannot see that I saved them.
--   2. Direct insert, update and delete on saved_people are refused for authenticated.
--   3. A stranger, an unknown id and myself cannot be saved (and null inputs refused).
--   4. Star and nickname do not overwrite each other; whitespace-only removes nickname;
--      control chars / line breaks are refused; an empty row is deleted.
--   5. The 51st favourite is refused.
--   6. Recent order changes after a new shared bill; a deleted bill does not count;
--      each person appears once and never me.
--   7. After leaving the only shared group, a saved person still appears without a phone
--      number (shares_group = false), and an unsaved person disappears.
--   8. A person from a deleted group disappears unless saved.

begin;

do $$
declare
  u_manan    uuid := '11111111-1111-4111-8111-111111111111';
  u_bilal    uuid := '22222222-2222-4222-8222-222222222222';
  u_faizan   uuid := '33333333-3333-4333-8333-333333333333';
  u_stranger uuid := '44444444-4444-4444-8444-444444444444';
  u_unknown  uuid := '55555555-5555-4555-8555-555555555555';
  u_extra    uuid;

  g1         uuid;
  g2         uuid;
  c1         text;
  c2         text;
  e_bill     uuid;
  e_del      uuid;

  cnt        integer;
  raised     boolean;
  rec        record;
  t_bilal    timestamptz;
  t_faizan   timestamptz;
  i          integer;
begin
  -- Create test users (handle_new_user trigger creates profiles).
  insert into auth.users (id, email, raw_user_meta_data)
  values
    (u_manan,    'manan@test.local',    '{"full_name":"Manan"}'::jsonb),
    (u_bilal,    'bilal@test.local',    '{"full_name":"Bilal"}'::jsonb),
    (u_faizan,   'faizan@test.local',   '{"full_name":"Faizan"}'::jsonb),
    (u_stranger, 'stranger@test.local', '{"full_name":"Stranger"}'::jsonb);

  update public.profiles set phone = '+923001111111' where id = u_manan;
  update public.profiles set phone = '+923002222222' where id = u_bilal;
  update public.profiles set phone = '+923003333333' where id = u_faizan;
  update public.profiles set phone = '+923004444444' where id = u_stranger;

  -- Manan creates g1; Bilal joins g1, then Faizan joins g1 slightly later.
  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  g1 := public.create_group('Trip');
  select join_code into c1 from public.groups where id = g1;

  perform set_config('request.jwt.claim.sub', u_bilal::text, true);
  perform public.join_group(c1);
  update public.group_members
     set joined_at = now() - interval '2 hours'
   where group_id = g1 and user_id = u_bilal;

  perform set_config('request.jwt.claim.sub', u_faizan::text, true);
  perform public.join_group(c1);
  update public.group_members
     set joined_at = now() - interval '1 hour'
   where group_id = g1 and user_id = u_faizan;

  update public.group_members
     set joined_at = now() - interval '3 hours'
   where group_id = g1 and user_id = u_manan;

  -- -------------------------------------------------------------------------
  -- 3. Stranger, unknown id, myself and null inputs cannot be saved
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', u_manan::text, true);

  raised := false;
  begin
    perform public.set_person_favorite(u_manan, true);
  exception when others then raised := true;
  end;
  assert raised, 'Should refuse starring myself';

  raised := false;
  begin
    perform public.set_person_favorite(u_stranger, true);
  exception when others then raised := true;
  end;
  assert raised, 'Should refuse starring a stranger';

  raised := false;
  begin
    perform public.set_person_favorite(u_unknown, true);
  exception when others then raised := true;
  end;
  assert raised, 'Should refuse starring an unknown id';

  raised := false;
  begin
    perform public.set_person_favorite(u_bilal, null);
  exception when others then raised := true;
  end;
  assert raised, 'Should refuse null p_on';

  raised := false;
  begin
    perform public.set_person_nickname(u_stranger, 'Nope');
  exception when others then raised := true;
  end;
  assert raised, 'Should refuse nicknaming a stranger';

  -- -------------------------------------------------------------------------
  -- 4. Star and nickname preserve each other; trim/control-char rules; empty row deleted
  -- -------------------------------------------------------------------------
  perform public.set_person_favorite(u_bilal, true);
  perform public.set_person_nickname(u_bilal, E'  Bilal Office \t\n');

  select * into rec from public.saved_people where owner_id = u_manan and person_id = u_bilal;
  assert rec.is_favorite = true and rec.nickname = 'Bilal Office',
    'Star and trimmed nickname should both be saved';

  -- Line break inside nickname must be refused
  raised := false;
  begin
    perform public.set_person_nickname(u_bilal, E'Bilal\nOffice');
  exception when others then raised := true;
  end;
  assert raised, 'Should refuse line break inside nickname';

  -- Removing star keeps nickname
  perform public.set_person_favorite(u_bilal, false);
  select * into rec from public.saved_people where owner_id = u_manan and person_id = u_bilal;
  assert found and rec.is_favorite = false and rec.nickname = 'Bilal Office',
    'Unstarring must keep existing nickname';

  -- Whitespace-only nickname removes nickname AND deletes the now-empty row
  perform public.set_person_nickname(u_bilal, E'   \t  ');
  select count(*) into cnt from public.saved_people where owner_id = u_manan and person_id = u_bilal;
  assert cnt = 0, 'Row must be deleted when both star and nickname become empty';

  -- Re-star Bilal for RLS tests below
  perform public.set_person_favorite(u_bilal, true);

  -- -------------------------------------------------------------------------
  -- 1 & 2. RLS: Bilal cannot see Manan saved him; direct insert/update/delete refused
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', u_bilal::text, true);
  perform set_config('role', 'authenticated', true);

  select count(*) into cnt from public.saved_people;
  assert cnt = 0, 'Bilal must not read Manan''s saved_people';

  raised := false;
  begin
    insert into public.saved_people (owner_id, person_id, is_favorite)
    values (u_bilal, u_manan, true);
  exception when others then raised := true;
  end;
  assert raised, 'Direct insert on saved_people must be refused';

  raised := false;
  begin
    update public.saved_people set is_favorite = false where owner_id = u_manan;
  exception when others then raised := true;
  end;
  assert raised, 'Direct update on saved_people must be refused';

  raised := false;
  begin
    delete from public.saved_people where owner_id = u_manan;
  exception when others then raised := true;
  end;
  assert raised, 'Direct delete on saved_people must be refused';

  perform set_config('role', 'none', true);

  -- -------------------------------------------------------------------------
  -- 6. Recent order changes after a new shared bill; deleted bill does not count;
  --    each person returned once, never me
  -- -------------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', u_manan::text, true);

  select count(*) into cnt from public.my_people() where person_id = u_manan;
  assert cnt = 0, 'my_people() must never return me';

  select last_together_at into t_bilal from public.my_people() where person_id = u_bilal;
  select last_together_at into t_faizan from public.my_people() where person_id = u_faizan;
  assert t_faizan > t_bilal, 'Initially Faizan joined more recently than Bilal';

  -- Add a bill shared by Manan and Bilal -> Bilal becomes more recent than Faizan
  e_bill := public.create_expense(jsonb_build_object(
    'group_id', g1,
    'title', 'Chai',
    'split', 'equal',
    'subtotal', 200,
    'participants', jsonb_build_array(u_manan, u_bilal),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 200))
  ));
  update public.expenses set created_at = now() + interval '1 minute' where id = e_bill;

  select last_together_at into t_bilal from public.my_people() where person_id = u_bilal;
  select last_together_at into t_faizan from public.my_people() where person_id = u_faizan;
  assert t_bilal > t_faizan, 'New shared bill with Bilal must make Bilal more recent';

  -- Add a newer bill with Faizan, then delete it -> deleted bill must NOT count
  e_del := public.create_expense(jsonb_build_object(
    'group_id', g1,
    'title', 'Mistake',
    'split', 'equal',
    'subtotal', 200,
    'participants', jsonb_build_array(u_manan, u_faizan),
    'payers', jsonb_build_array(jsonb_build_object('user_id', u_manan, 'amount', 200))
  ));
  update public.expenses set created_at = now() + interval '5 minutes' where id = e_del;
  perform public.change_expense(e_del, 'delete', '{}'::jsonb);

  select last_together_at into t_faizan from public.my_people() where person_id = u_faizan;
  assert t_bilal > t_faizan, 'Deleted bill must not change Recent order';

  -- Clear balance on e_bill so Manan can leave g1 in test 7 (delete e_bill)
  perform public.change_expense(e_bill, 'delete', '{}'::jsonb);

  -- -------------------------------------------------------------------------
  -- 7. After leaving the only shared group: saved Bilal stays (no phone), unsaved Faizan gone
  -- -------------------------------------------------------------------------
  perform public.leave_group(g1);

  select * into rec from public.my_people() where person_id = u_bilal;
  assert found and rec.shares_group = false and rec.phone is null and rec.is_favorite = true,
    'Saved person after leaving group must remain with shares_group=false and phone=null';

  select count(*) into cnt from public.my_people() where person_id = u_faizan;
  assert cnt = 0, 'Unsaved person must disappear after leaving the only shared group';

  -- -------------------------------------------------------------------------
  -- 8. Deleted group: unsaved person disappears, saved person remains without phone
  -- -------------------------------------------------------------------------
  g2 := public.create_group('Short trip');
  select join_code into c2 from public.groups where id = g2;

  perform set_config('request.jwt.claim.sub', u_faizan::text, true);
  perform public.join_group(c2);

  perform set_config('request.jwt.claim.sub', u_manan::text, true);
  select * into rec from public.my_people() where person_id = u_faizan;
  assert found and rec.shares_group = true and rec.phone = '+923003333333',
    'While sharing g2, Faizan appears with phone';

  perform public.archive_group(g2);
  perform public.delete_group(g2);

  select count(*) into cnt from public.my_people() where person_id = u_faizan;
  assert cnt = 0, 'Unsaved person from deleted group must disappear';

  -- Bilal (saved) is still present without phone
  select * into rec from public.my_people() where person_id = u_bilal;
  assert found and rec.shares_group = false and rec.phone is null,
    'Saved person still appears without phone after group deletion';

  -- -------------------------------------------------------------------------
  -- 5. The 51st favourite is refused
  -- -------------------------------------------------------------------------
  -- Manan currently has 1 favourite (u_bilal). Create a fresh group with 50 more users.
  g2 := public.create_group('Big group');
  select join_code into c2 from public.groups where id = g2;

  for i in 1..50 loop
    u_extra := gen_random_uuid();
    insert into auth.users (id, email, raw_user_meta_data)
    values (u_extra, 'u' || i || '@test.local', jsonb_build_object('full_name', 'User ' || i));
    perform set_config('request.jwt.claim.sub', u_extra::text, true);
    perform public.join_group(c2);

    perform set_config('request.jwt.claim.sub', u_manan::text, true);
    if i <= 49 then
      perform public.set_person_favorite(u_extra, true);
    else
      raised := false;
      begin
        perform public.set_person_favorite(u_extra, true);
      exception when others then raised := true;
      end;
      assert raised, 'The 51st favourite must be refused';
    end if;
  end loop;

  -- Check my_people() still returns each person exactly once
  assert (select count(*) from public.my_people()) =
         (select count(distinct person_id) from public.my_people()),
    'my_people() must return each person at most once';

  raise notice 'All people_list.sql assertions passed.';
end;
$$;

rollback;
