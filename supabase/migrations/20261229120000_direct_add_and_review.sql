-- Direct add & bill review (Step 2 of 2, NOTES.md 2026-12-28):
--   * Add people directly from your People list when creating a group or from the Members tab.
--   * Profile setting profiles.allow_direct_add (default true) lets a user opt out of direct adds.
--   * Directly added members see a Stay / "I'm not part of this" prompt (instant leave if on no
--     bills, or request removal from bills).
--   * Creator can remove an active member (when settled and nothing waiting) and can re-add them.
--   * Non-funder participants on a bill can ask "I'm not part of this bill" or "My share is wrong"
--     through the existing funder-approval flow, with server-built proposals, required reject
--     reasons, share-changed notifications, and a 14-day overdue-reminder pause while pending.
--
-- Backwards compatibility:
--   * Additive columns only (nullable or default true); create_group(text) stays intact.
--   * Every UPDATE and DELETE has a WHERE clause (required by Supabase pg-safeupdate).

-- ------------------------------------------------------------------ schema

-- added_by and removed_by reference auth.users (not public.profiles) so group_members keeps
-- exactly one foreign key to public.profiles. Otherwise PostgREST fails with PGRST201 on
-- "profile:profiles(...)" in both the current live app and the new app.
alter table public.group_members
  add column added_by        uuid references auth.users (id) on delete set null,
  add column added_at        timestamptz,
  add column add_answered_at timestamptz,
  add column removed_by      uuid references auth.users (id) on delete set null;

-- Supports the 100 direct-adds-per-24h rate limit in add_group_members / create_group_with_people.
create index group_members_added_by_idx
  on public.group_members (added_by, added_at desc)
  where added_by is not null;

alter table public.profiles
  add column allow_direct_add boolean not null default true;

-- Existing RLS policy "profiles: update own" restricts updates to id = (select auth.uid()).
grant update (allow_direct_add) on public.profiles to authenticated;

alter table public.expense_change_requests
  add column review_type text check (review_type in ('not_on_bill', 'wrong_share')),
  add column reason      text check (reason is null or char_length(reason) <= 200);

-- Supports the 3-review-requests-per-person-per-bill limit and overdue-reminder pause lookup.
create index expense_change_requests_review_idx
  on public.expense_change_requests (expense_id, requested_by)
  where review_type is not null;

-- ---------------------------------------------------------- notifications

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in (
    'member_joined', 'expense_added', 'change_requested', 'change_approved',
    'change_rejected', 'payment_sent', 'payment_confirmed', 'payment_rejected',
    'balance_overdue',
    'settlement_sent', 'settlement_confirmed', 'settlement_rejected', 'settlement_outdated',
    'member_added', 'members_added_summary', 'member_removed', 'member_declined_group',
    'share_changed'
  ));

-- -------------------------------------------------------- internal helpers

-- Shared balance / waiting payment / waiting settlement checks used by leave_group,
-- answer_group_add(false) and remove_group_member so all three always agree.
create function public.check_member_can_leave(
  p_group uuid,
  p_user uuid,
  p_is_self boolean default true
)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.pair_balances
     where group_id = p_group and (user_a = p_user or user_b = p_user) and a_owes_b <> 0
  ) then
    if p_is_self then
      raise exception 'You can leave once your balance in this group is zero'
        using errcode = 'P0001', hint = 'balance_not_zero';
    else
      raise exception 'This person can be removed once their balance in this group is zero'
        using errcode = 'P0001', hint = 'balance_not_zero';
    end if;
  end if;

  if exists (
    select 1 from public.payments
     where group_id = p_group and status = 'pending' and (payer_id = p_user or receiver_id = p_user)
  ) then
    if p_is_self then
      raise exception 'You can leave once your waiting payments are confirmed or rejected'
        using errcode = 'P0001', hint = 'payment_waiting';
    else
      raise exception 'This person can be removed once their waiting payments are confirmed or rejected'
        using errcode = 'P0001', hint = 'payment_waiting';
    end if;
  end if;

  if exists (
    select 1
      from public.settlements s
      join public.settlement_lines sl on sl.settlement_id = s.id
     where sl.group_id = p_group
       and s.status = 'pending'
       and p_user in (s.payer_id, s.receiver_id)
  ) then
    if p_is_self then
      raise exception 'You can leave once your waiting total settlement is answered or cancelled'
        using errcode = 'P0001', hint = 'settlement_waiting';
    else
      raise exception 'This person can be removed once their waiting total settlement is answered or cancelled'
        using errcode = 'P0001', hint = 'settlement_waiting';
    end if;
  end if;
end;
$$;

-- Cancels a departing or removed member's own waiting bill change requests in this group.
-- Records p_actor as changed_by and p_reason ('member_left' or 'member_removed') in history.
create function public.cancel_member_pending_requests(
  p_group uuid,
  p_user uuid,
  p_actor uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select req.id, req.expense_id, req.kind
      from public.expense_change_requests req
      join public.expenses e on e.id = req.expense_id
     where e.group_id = p_group
       and req.requested_by = p_user
       and req.status = 'pending'
     order by req.id
       for update of req
  loop
    update public.expense_change_requests
       set status = 'cancelled', decided_at = now()
     where id = r.id;
    insert into public.expense_history (expense_id, changed_by, action, new_data)
    values (r.expense_id, p_actor, 'change_cancelled',
            jsonb_build_object('request_id', r.id, 'kind', r.kind, 'reason', p_reason));
  end loop;
end;
$$;

-- Single source of truth for whether p_actor can directly add p_person to p_group (null = new group).
-- Returns: 'ok' | 'already_member' | 'left_before' | 'setting_off' | 'joining_paused'
--          | 'removed_by_creator' | 'no_shared_group' | 'not_allowed' (missing/deleted group only).
-- Strangers and unknown UUIDs both return 'no_shared_group' so callers cannot probe user IDs.
create function public.direct_add_status(p_actor uuid, p_group uuid, p_person uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  g public.groups;
  m public.group_members;
  actor_is_creator boolean := false;
  allows boolean;
begin
  if p_actor is null or p_person is null or p_person = p_actor then
    return 'no_shared_group';
  end if;

  if p_group is not null then
    select * into g from public.groups where id = p_group and deleted_at is null;
    if not found then
      return 'not_allowed';
    end if;

    select exists (
      select 1 from public.group_members gm
       where gm.group_id = p_group and gm.user_id = p_actor
         and gm.status = 'active' and gm.role = 'creator'
    ) into actor_is_creator;

    select * into m
      from public.group_members gm
     where gm.group_id = p_group and gm.user_id = p_person;
    if found and m.status = 'active' then
      return 'already_member';
    end if;
  end if;

  -- Must share an active (non-deleted) group with p_actor right now.
  if not exists (
    select 1
      from public.group_members me
      join public.group_members them on them.group_id = me.group_id
      join public.groups sg on sg.id = me.group_id
     where me.user_id = p_actor
       and me.status = 'active'
       and them.user_id = p_person
       and sg.deleted_at is null
  ) then
    return 'no_shared_group';
  end if;

  select pr.allow_direct_add into allows
    from public.profiles pr
   where pr.id = p_person;
  if not found then
    return 'no_shared_group';
  end if;
  if not allows then
    return 'setting_off';
  end if;

  if p_group is not null then
    if not g.join_enabled and not actor_is_creator then
      return 'joining_paused';
    end if;
    if m.user_id is not null and m.status = 'left' then
      if m.removed_by is null then
        return 'left_before';
      elsif not actor_is_creator then
        return 'removed_by_creator';
      end if;
    end if;
  end if;

  return 'ok';
end;
$$;

-- Internal helper shared by add_group_members and create_group_with_people.
create function public.add_group_members_internal(
  p_actor uuid,
  p_group uuid,
  p_people uuid[],
  p_is_new_group boolean
)
returns table (person_id uuid, status text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  g public.groups;
  actor_is_creator boolean;
  existing_members uuid[] := '{}';
  added_ids uuid[] := '{}';
  recent_adds integer;
  added_count integer := 0;
  pid uuid;
  st text;
  actor_name text;
  summary_title text;
  m_id uuid;
begin
  if p_people is null or cardinality(p_people) = 0 then
    return;
  end if;
  if cardinality(p_people) > 30 then
    raise exception 'You can add at most 30 people at once' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_people) x where x is null) then
    raise exception 'Choose valid people to add' using errcode = '22023';
  end if;
  if p_actor = any (p_people) then
    raise exception 'You can''t add yourself' using errcode = '22023';
  end if;
  if (select count(distinct x) from unnest(p_people) x) <> cardinality(p_people) then
    raise exception 'Someone is listed twice' using errcode = '22023';
  end if;

  -- Lock per actor first (prevents concurrent calls from exceeding 100 adds / 24h),
  -- then lock the group row (prevents concurrent double-adds to the same group).
  perform pg_advisory_xact_lock(hashtextextended('evenly:direct_add:' || p_actor::text, 0));

  select * into g from public.groups g where g.id = p_group and g.deleted_at is null for update;
  if not found or not public.is_group_member(p_group) then
    raise exception 'Group not found' using errcode = '42501';
  end if;
  if g.status <> 'active' then
    raise exception 'This group is archived' using errcode = '22023';
  end if;

  select exists (
    select 1 from public.group_members gm
     where gm.group_id = p_group and gm.user_id = p_actor
       and gm.status = 'active' and gm.role = 'creator'
  ) into actor_is_creator;

  if not g.join_enabled and not actor_is_creator then
    raise exception 'Joining is paused. Only the group creator can add people right now.'
      using errcode = '42501';
  end if;

  select count(*) into recent_adds
    from public.group_members gm
   where gm.added_by = p_actor
     and gm.added_at > now() - interval '24 hours';

  if not p_is_new_group then
    select coalesce(array_agg(gm.user_id), '{}') into existing_members
      from public.group_members gm
     where gm.group_id = p_group and gm.status = 'active' and gm.user_id <> p_actor;
  end if;

  foreach pid in array p_people loop
    st := public.direct_add_status(p_actor, p_group, pid);
    if st = 'ok' then
      -- 24-hour limit counts only people actually added, not refused ones.
      -- Never raises, so create_group_with_people still creates the group and adds earlier people.
      if recent_adds + added_count >= 100 then
        st := 'limit_reached';
      else
        insert into public.group_members
          (group_id, user_id, role, status, joined_at, left_at, hidden_at,
           added_by, added_at, add_answered_at, removed_by)
        values
          (p_group, pid, 'member', 'active', now(), null, null,
           p_actor, now(), null, null)
        on conflict (group_id, user_id) do update
          set role = 'member',
              status = 'active',
              joined_at = now(),
              left_at = null,
              hidden_at = null,
              added_by = p_actor,
              added_at = now(),
              add_answered_at = null,
              removed_by = null;

        added_ids := array_append(added_ids, pid);
        added_count := added_count + 1;
      end if;
    end if;

    return query select pid, st;
  end loop;

  if added_count > 0 then
    actor_name := public.person_name(p_actor);

    foreach pid in array added_ids loop
      perform public.notify(
        pid, p_actor, 'member_added', p_group,
        actor_name || ' added you to ' || g.name,
        'Tap to open the group',
        jsonb_build_object('url', '/groups/' || p_group)
      );
    end loop;

    if cardinality(existing_members) > 0 then
      if added_count = 1 then
        summary_title := actor_name || ' added ' || public.person_name(added_ids[1])
                         || ' to ' || g.name;
      elsif added_count = 2 then
        summary_title := actor_name || ' added ' || public.person_name(added_ids[1])
                         || ' and 1 other to ' || g.name;
      else
        summary_title := actor_name || ' added ' || public.person_name(added_ids[1])
                         || ' and ' || (added_count - 1) || ' others to ' || g.name;
      end if;

      foreach m_id in array existing_members loop
        perform public.notify(
          m_id, p_actor, 'members_added_summary', p_group,
          summary_title,
          'New members',
          jsonb_build_object('url', '/groups/' || p_group || '?tab=members')
        );
      end loop;
    end if;
  end if;
end;
$$;

-- Shared server-side proposal builder for preview_bill_review and request_bill_review.
-- Implements the exact sharing rule for remaining amounts (non-funders first, then funders,
-- in participant order; people with weight 0 get nothing unless all weights are 0).
create function public.build_bill_review_proposal(
  p_expense uuid,
  p_actor uuid,
  p_type text,
  p_amount integer default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e public.expenses;
  g public.groups;
  my_share public.expense_shares;
  snap jsonb;
  other_ids uuid[];
  other_weights integer[];
  other_is_funder boolean[];
  other_amounts integer[];
  n_all integer;
  n_other integer;
  weight_sum bigint := 0;
  remaining bigint;
  allocated bigint := 0;
  rem bigint;
  i integer;
  solo_item text;
  new_items jsonb;
  new_custom jsonb := '{}'::jsonb;
begin
  if p_type is null or p_type not in ('not_on_bill', 'wrong_share') then
    raise exception 'Choose what is wrong with this bill' using errcode = '22023';
  end if;

  select * into e from public.expenses where id = p_expense;
  if not found or e.status = 'deleted' then
    raise exception 'Expense not found' using errcode = '42501';
  end if;

  select * into g from public.groups where id = e.group_id and deleted_at is null;
  if not found or not public.is_group_member(e.group_id) then
    raise exception 'Expense not found' using errcode = '42501';
  end if;
  if g.status <> 'active' then
    raise exception 'This group is archived' using errcode = '22023';
  end if;
  if e.status = 'locked' then
    raise exception 'A payment for this bill was confirmed, so it can''t be changed.'
      using errcode = '22023', hint = 'locked';
  end if;

  if exists (
    select 1 from public.expense_payers where expense_id = p_expense and user_id = p_actor
  ) then
    raise exception 'You paid for this bill. Use Edit instead.'
      using errcode = '22023', hint = 'you_paid';
  end if;

  select * into my_share
    from public.expense_shares
   where expense_id = p_expense and user_id = p_actor;
  if not found then
    raise exception 'You are not on this bill' using errcode = '42501';
  end if;

  select count(*) into n_all from public.expense_shares where expense_id = p_expense;

  select coalesce(array_agg(s.user_id order by s.position), '{}'),
         coalesce(array_agg(
           case when e.split = 'custom' then coalesce(s.custom_amount, 0) else 1 end
           order by s.position
         ), '{}'),
         coalesce(array_agg(
           exists (
             select 1 from public.expense_payers p
              where p.expense_id = p_expense and p.user_id = s.user_id
           )
           order by s.position
         ), '{}')
    into other_ids, other_weights, other_is_funder
    from public.expense_shares s
   where s.expense_id = p_expense
     and s.user_id <> p_actor;

  n_other := cardinality(other_ids);
  if n_other = 0 then
    raise exception 'You are the only person on this bill. Use Request delete instead.'
      using errcode = '22023', hint = 'only_participant';
  end if;

  snap := public.expense_snapshot(p_expense);

  if p_type = 'not_on_bill' then
    if e.split = 'equal' then
      return snap || jsonb_build_object('participants', to_jsonb(other_ids));
    end if;

    if e.split = 'by_item' then
      select i.name into solo_item
        from public.expense_items i
       where i.expense_id = p_expense
         and exists (
           select 1 from public.expense_item_shares x
            where x.item_id = i.id and x.user_id = p_actor
         )
         and not exists (
           select 1 from public.expense_item_shares x
            where x.item_id = i.id and x.user_id <> p_actor
         )
       order by i.position
       limit 1;
      if solo_item is not null then
        raise exception 'You are the only person on %. Use Edit the full bill.', solo_item
          using errcode = '22023', hint = 'only_on_item';
      end if;

      select coalesce(jsonb_agg(
        jsonb_build_object(
          'name', i.name,
          'price', i.price,
          'sharers', coalesce((
            select jsonb_agg(x.user_id order by s.position)
              from public.expense_item_shares x
              join public.expense_shares s
                on s.expense_id = p_expense and s.user_id = x.user_id
             where x.item_id = i.id and x.user_id <> p_actor
          ), '[]')
        ) order by i.position
      ), '[]')
        into new_items
        from public.expense_items i
       where i.expense_id = p_expense;

      return snap || jsonb_build_object(
        'participants', to_jsonb(other_ids),
        'items', new_items
      );
    end if;

    -- Custom bill: distribute the entire subtotal across the remaining participants.
    remaining := e.subtotal::bigint;
  else
    -- wrong_share: equal and custom bills only.
    if e.split = 'by_item' then
      raise exception 'Use Edit the full bill for by-item bills' using errcode = '22023';
    end if;
    if p_amount is null or p_amount < 1 or p_amount > e.subtotal then
      raise exception 'Enter an amount between Rs 1 and %', public.format_rs(e.subtotal)
        using errcode = '22023';
    end if;
    if e.split = 'custom' and p_amount = my_share.custom_amount then
      raise exception 'Enter a different amount from your current share' using errcode = '22023';
    end if;
    if e.split = 'equal' and (e.subtotal % n_all) = 0 and p_amount = (e.subtotal / n_all) then
      raise exception 'Enter a different amount from your current share' using errcode = '22023';
    end if;

    remaining := (e.subtotal - p_amount)::bigint;
  end if;

  -- Distribute `remaining` among other_ids by other_weights.
  for i in 1 .. n_other loop
    weight_sum := weight_sum + other_weights[i];
  end loop;
  if weight_sum = 0 then
    for i in 1 .. n_other loop
      other_weights[i] := 1;
    end loop;
    weight_sum := n_other;
  end if;

  other_amounts := array_fill(0, array[n_other]);
  for i in 1 .. n_other loop
    if other_weights[i] > 0 then
      other_amounts[i] := ((remaining * other_weights[i]::bigint) / weight_sum)::integer;
      allocated := allocated + other_amounts[i];
    end if;
  end loop;

  rem := remaining - allocated;
  -- Extra rupees go 1 each: non-funders first, then funders, in participant order.
  if rem > 0 then
    for i in 1 .. n_other loop
      exit when rem = 0;
      if other_weights[i] > 0 and not other_is_funder[i] then
        other_amounts[i] := other_amounts[i] + 1;
        rem := rem - 1;
      end if;
    end loop;
  end if;
  if rem > 0 then
    for i in 1 .. n_other loop
      exit when rem = 0;
      if other_weights[i] > 0 and other_is_funder[i] then
        other_amounts[i] := other_amounts[i] + 1;
        rem := rem - 1;
      end if;
    end loop;
  end if;

  for i in 1 .. n_other loop
    new_custom := new_custom || jsonb_build_object(other_ids[i]::text, other_amounts[i]);
  end loop;

  if p_type = 'not_on_bill' then
    return snap || jsonb_build_object(
      'split', 'custom',
      'participants', to_jsonb(other_ids),
      'custom', new_custom,
      'items', null
    );
  else
    new_custom := new_custom || jsonb_build_object(p_actor::text, p_amount);
    return snap || jsonb_build_object(
      'split', 'custom',
      'custom', new_custom,
      'items', null
    );
  end if;
end;
$$;

revoke execute on function public.check_member_can_leave(uuid, uuid, boolean)
  from public, anon, authenticated;
revoke execute on function public.cancel_member_pending_requests(uuid, uuid, uuid, text)
  from public, anon, authenticated;
revoke execute on function public.direct_add_status(uuid, uuid, uuid)
  from public, anon, authenticated;
revoke execute on function public.add_group_members_internal(uuid, uuid, uuid[], boolean)
  from public, anon, authenticated;
revoke execute on function public.build_bill_review_proposal(uuid, uuid, text, integer)
  from public, anon, authenticated;

-- ----------------------------------------------------------- new functions

-- Returns only (person_id, status) for everyone in the signed-in user's People list.
-- Never exposes phone numbers or allow_direct_add values.
create function public.people_i_can_add(p_group uuid default null)
returns table (person_id uuid, status text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := (select auth.uid());
  g public.groups;
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;

  if p_group is not null then
    select * into g from public.groups g where g.id = p_group and g.deleted_at is null;
    if not found or not public.is_group_member(p_group) then
      raise exception 'Group not found' using errcode = '42501';
    end if;
    if g.status <> 'active' then
      raise exception 'This group is archived' using errcode = '22023';
    end if;
  end if;

  return query
    select mp.person_id,
           public.direct_add_status(uid, p_group, mp.person_id) as status
      from public.my_people() mp;
end;
$$;

-- Adds eligible people from p_people to an existing active group; returns one status per person.
create function public.add_group_members(p_group uuid, p_people uuid[])
returns table (person_id uuid, status text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  if p_group is null then
    raise exception 'Group not found' using errcode = '42501';
  end if;
  if p_people is null or cardinality(p_people) = 0 then
    raise exception 'Choose at least one person to add' using errcode = '22023';
  end if;

  return query
    select r.person_id, r.status
      from public.add_group_members_internal(uid, p_group, p_people, false) r;
end;
$$;

-- Creates a group and directly adds eligible people in one transaction.
-- Keeps create_group(text) intact for the existing live app.
create function public.create_group_with_people(p_name text, p_people uuid[] default '{}')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  clean_name text := btrim(coalesce(p_name, ''));
  gid uuid;
  tries integer := 0;
  results jsonb := '[]'::jsonb;
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  if char_length(clean_name) not between 1 and 60 then
    raise exception 'Give the group a name (up to 60 characters)' using errcode = '22023';
  end if;

  loop
    begin
      insert into public.groups (name, created_by, join_code)
      values (clean_name, uid, public.generate_join_code())
      returning id into gid;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries >= 5 then raise; end if;
    end;
  end loop;

  insert into public.group_members (group_id, user_id, role) values (gid, uid, 'creator');

  if p_people is not null and cardinality(p_people) > 0 then
    select coalesce(
      jsonb_agg(jsonb_build_object('person_id', r.person_id, 'status', r.status)),
      '[]'::jsonb
    )
      into results
      from public.add_group_members_internal(uid, gid, p_people, true) r;
  end if;

  return jsonb_build_object('group_id', gid, 'results', results);
end;
$$;

-- Directly added member answers the banner: Stay (true) or "I'm not part of this" (false).
create function public.answer_group_add(p_group uuid, p_stay boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  g public.groups;
  m public.group_members;
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  if p_stay is null then
    raise exception 'Choose Stay or I''m not part of this' using errcode = '22023';
  end if;

  select * into g from public.groups where id = p_group and deleted_at is null for update;
  if not found then
    raise exception 'Group not found' using errcode = '42501';
  end if;

  select * into m
    from public.group_members
   where group_id = p_group and user_id = uid and status = 'active'
     for update;
  if not found then
    raise exception 'Group not found' using errcode = '42501';
  end if;

  if m.added_by is null or m.add_answered_at is not null then
    raise exception 'You have already answered this' using errcode = '22023';
  end if;

  if p_stay then
    update public.group_members
       set add_answered_at = now()
     where group_id = p_group and user_id = uid;
    return;
  end if;

  if exists (
    select 1
      from public.expenses e
     where e.group_id = p_group
       and e.status <> 'deleted'
       and (
         exists (select 1 from public.expense_shares s where s.expense_id = e.id and s.user_id = uid)
         or exists (select 1 from public.expense_payers p where p.expense_id = e.id and p.user_id = uid)
       )
  ) then
    raise exception 'You are on bills in this group. Ask to be taken off them first.'
      using errcode = 'P0001', hint = 'on_bills';
  end if;

  perform public.leave_group(p_group);

  if m.added_by is not null and exists (
    select 1 from public.group_members gm
     where gm.group_id = p_group and gm.user_id = m.added_by and gm.status = 'active'
  ) then
    perform public.notify(
      m.added_by, uid, 'member_declined_group', p_group,
      public.person_name(uid) || ' said they aren''t part of ' || g.name,
      'They left the group',
      jsonb_build_object('url', '/groups/' || p_group || '?tab=members')
    );
  end if;
end;
$$;

-- Creator removes another active member (only when settled and nothing waiting).
create function public.remove_group_member(p_group uuid, p_person uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  g public.groups;
  m public.group_members;
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  if p_group is null or p_person is null then
    raise exception 'Choose a member to remove' using errcode = '22023';
  end if;

  select * into g from public.groups where id = p_group and deleted_at is null for update;
  if not found then
    raise exception 'Group not found' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.group_members
     where group_id = p_group and user_id = uid and status = 'active' and role = 'creator'
  ) then
    raise exception 'Only the group creator can remove members' using errcode = '42501';
  end if;
  if p_person = uid then
    raise exception 'You can''t remove yourself. Use Leave group instead.' using errcode = '22023';
  end if;
  if g.status <> 'active' then
    raise exception 'This group is archived' using errcode = '22023';
  end if;

  select * into m
    from public.group_members
   where group_id = p_group and user_id = p_person and status = 'active'
     for update;
  if not found then
    raise exception 'This person is not an active member of the group' using errcode = '22023';
  end if;

  perform public.check_member_can_leave(p_group, p_person, false);
  perform public.cancel_member_pending_requests(p_group, p_person, uid, 'member_removed');

  update public.group_members
     set status = 'left', left_at = now(), role = 'member', removed_by = uid
   where group_id = p_group and user_id = p_person;

  perform public.notify(
    p_person, uid, 'member_removed', p_group,
    public.person_name(uid) || ' removed you from ' || g.name,
    'You are no longer in this group',
    jsonb_build_object('url', '/')
  );
end;
$$;

-- Returns the server-calculated proposed bill for a review request without saving anything.
create function public.preview_bill_review(
  p_expense uuid,
  p_type text,
  p_amount integer default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  return public.build_bill_review_proposal(p_expense, uid, p_type, p_amount);
end;
$$;

-- Creates a bill review request ('not_on_bill' or 'wrong_share') through the existing approval flow.
create function public.request_bill_review(
  p_expense uuid,
  p_type text,
  p_amount integer default null,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  e public.expenses;
  clean_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  proposed jsonb;
  approvers uuid[];
  new_request uuid;
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  if char_length(coalesce(clean_reason, '')) > 200 then
    raise exception 'Keep the reason under 200 characters' using errcode = '22023';
  end if;

  select * into e from public.expenses where id = p_expense for update;
  if not found or e.status = 'deleted' then
    raise exception 'Expense not found' using errcode = '42501';
  end if;

  proposed := public.build_bill_review_proposal(p_expense, uid, p_type, p_amount);

  if (
    select count(*)
      from public.expense_change_requests
     where expense_id = p_expense
       and requested_by = uid
       and review_type is not null
       and status not in ('cancelled', 'outdated')
  ) >= 3 then
    raise exception 'You have reached the limit of 3 requests for this bill'
      using errcode = '22023', hint = 'limit_reached';
  end if;

  if exists (
    select 1 from public.expense_change_requests
     where expense_id = p_expense and status = 'pending'
  ) then
    raise exception 'A change to this bill is already waiting for approval'
      using errcode = '22023', hint = 'already_waiting';
  end if;

  perform public.validate_expense_payload(e.group_id, proposed, e.category_id);

  select coalesce(array_agg(user_id order by position), '{}') into approvers
    from public.expense_payers
   where expense_id = p_expense;

  insert into public.expense_change_requests
    (expense_id, requested_by, kind, proposed, review_type, reason)
  values
    (p_expense, uid, 'edit', proposed, p_type, clean_reason)
  returning id into new_request;

  insert into public.expense_change_approvals (request_id, funder_id)
  select new_request, a from unnest(approvers) a;

  insert into public.expense_history (expense_id, changed_by, action, old_data, new_data)
  values (
    p_expense, uid, 'change_requested', public.expense_snapshot(p_expense),
    jsonb_strip_nulls(jsonb_build_object(
      'request_id', new_request,
      'kind', 'edit',
      'review_type', p_type,
      'reason', clean_reason,
      'proposed', proposed
    ))
  );

  return new_request;
end;
$$;

-- Asks to be taken off every eligible bill in a group; returns one status per bill.
create function public.request_group_bill_reviews(p_group uuid, p_reason text default null)
returns table (expense_id uuid, status text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := (select auth.uid());
  g public.groups;
  clean_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  e record;
  err_hint text;
  st text;
begin
  if uid is null then
    raise exception 'Please sign in again' using errcode = '42501';
  end if;
  if char_length(coalesce(clean_reason, '')) > 200 then
    raise exception 'Keep the reason under 200 characters' using errcode = '22023';
  end if;

  select * into g from public.groups g where g.id = p_group and g.deleted_at is null;
  if not found or not public.is_group_member(p_group) then
    raise exception 'Group not found' using errcode = '42501';
  end if;
  if g.status <> 'active' then
    raise exception 'This group is archived' using errcode = '22023';
  end if;

  for e in
    select ex.id
      from public.expenses ex
     where ex.group_id = p_group
       and ex.status <> 'deleted'
       and (
         exists (select 1 from public.expense_shares s where s.expense_id = ex.id and s.user_id = uid)
         or exists (select 1 from public.expense_payers p where p.expense_id = ex.id and p.user_id = uid)
       )
     order by ex.expense_date desc, ex.created_at desc, ex.id
  loop
    begin
      perform public.request_bill_review(e.id, 'not_on_bill', null, clean_reason);
      return query select e.id, 'requested'::text;
    exception when others then
      get stacked diagnostics err_hint = pg_exception_hint;
      st := case
        when err_hint in (
          'already_waiting', 'locked', 'you_paid', 'only_participant',
          'only_on_item', 'limit_reached'
        ) then err_hint
        else 'not_allowed'
      end;
      return query select e.id, st;
    end;
  end loop;
end;
$$;

revoke execute on function public.people_i_can_add(uuid) from public, anon;
revoke execute on function public.add_group_members(uuid, uuid[]) from public, anon;
revoke execute on function public.create_group_with_people(text, uuid[]) from public, anon;
revoke execute on function public.answer_group_add(uuid, boolean) from public, anon;
revoke execute on function public.remove_group_member(uuid, uuid) from public, anon;
revoke execute on function public.preview_bill_review(uuid, text, integer) from public, anon;
revoke execute on function public.request_bill_review(uuid, text, integer, text) from public, anon;
revoke execute on function public.request_group_bill_reviews(uuid, text) from public, anon;

grant execute on function public.people_i_can_add(uuid) to authenticated;
grant execute on function public.add_group_members(uuid, uuid[]) to authenticated;
grant execute on function public.create_group_with_people(text, uuid[]) to authenticated;
grant execute on function public.answer_group_add(uuid, boolean) to authenticated;
grant execute on function public.remove_group_member(uuid, uuid) to authenticated;
grant execute on function public.preview_bill_review(uuid, text, integer) to authenticated;
grant execute on function public.request_bill_review(uuid, text, integer, text) to authenticated;
grant execute on function public.request_group_bill_reviews(uuid, text) to authenticated;

-- ------------------------------------------ updates to existing functions

-- join_group (from 20261212130000_groups.sql): ignore deleted groups and clear direct-add /
-- removal fields when rejoining by QR or ID.
create or replace function public.join_group(p_code text)
returns table (status text, group_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := (select auth.uid());
  code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  g public.groups;
  m public.group_members;
  wrong_minute int;
  wrong_hour int;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select count(*) filter (where a.created_at > now() - interval '1 minute'),
         count(*)
    into wrong_minute, wrong_hour
    from public.join_attempts a
   where a.user_id = uid and not a.success and a.created_at > now() - interval '1 hour';
  if wrong_minute >= 5 or wrong_hour >= 20 then
    return query select 'rate_limited'::text, null::uuid;
    return;
  end if;

  if code !~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$' then
    insert into public.join_attempts (user_id, code_tried, success) values (uid, left(code, 20), false);
    return query select 'invalid'::text, null::uuid;
    return;
  end if;

  select * into g from public.groups where join_code = code and deleted_at is null;
  if not found then
    insert into public.join_attempts (user_id, code_tried, success) values (uid, code, false);
    return query select 'not_found'::text, null::uuid;
    return;
  end if;

  select * into m from public.group_members gm where gm.group_id = g.id and gm.user_id = uid;
  if found and m.status = 'active' then
    insert into public.join_attempts (user_id, code_tried, success) values (uid, code, true);
    return query select 'already_member'::text, g.id;
    return;
  end if;

  if g.status = 'archived' then
    insert into public.join_attempts (user_id, code_tried, success) values (uid, code, true);
    return query select 'archived'::text, null::uuid;
    return;
  end if;
  if not g.join_enabled then
    insert into public.join_attempts (user_id, code_tried, success) values (uid, code, true);
    return query select 'paused'::text, null::uuid;
    return;
  end if;

  if found then
    -- Re-joining after leaving: counts as a new join and clears direct-add / removal columns.
    update public.group_members gm
       set status = 'active',
           role = 'member',
           joined_at = now(),
           left_at = null,
           hidden_at = null,
           added_by = null,
           added_at = null,
           add_answered_at = null,
           removed_by = null
     where gm.group_id = g.id and gm.user_id = uid;
  else
    insert into public.group_members (group_id, user_id) values (g.id, uid);
  end if;
  insert into public.join_attempts (user_id, code_tried, success) values (uid, code, true);
  return query select 'joined'::text, g.id;
end;
$$;

-- leave_group (from 20261228120000_total_view.sql): share check_member_can_leave, cancel own
-- waiting bill requests, and clear removed_by so leaving is never treated as removed.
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
  if not exists (select 1 from public.groups where id = p_group and deleted_at is null) then
    raise exception 'You are not a member of this group' using errcode = '42501';
  end if;
  select role = 'creator' into was_creator
    from public.group_members
   where group_id = p_group and user_id = uid and status = 'active'
     for update;
  if not found then
    raise exception 'You are not a member of this group' using errcode = '42501';
  end if;

  perform public.check_member_can_leave(p_group, uid, true);
  perform public.cancel_member_pending_requests(p_group, uid, uid, 'member_left');

  update public.group_members
     set status = 'left', left_at = now(), role = 'member', removed_by = null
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

-- notify_member_joined (from 20261214120000_notifications.sql): skip people added directly;
-- add_group_members_internal sends the targeted and summary notifications.
create or replace function public.notify_member_joined()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
begin
  if new.added_by is not null then
    return new;
  end if;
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
revoke execute on function public.notify_member_joined() from public, anon, authenticated;

-- notify_change_requested (from 20261214120000_notifications.sql): clear titles for review requests.
create or replace function public.notify_change_requested()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.expense_change_requests;
  e public.expenses;
  headline text;
begin
  select * into r from public.expense_change_requests where id = new.request_id;
  select * into e from public.expenses where id = r.expense_id;
  if r.review_type = 'not_on_bill' then
    headline := public.person_name(r.requested_by) || ' says they aren''t part of ' || e.title;
  elsif r.review_type = 'wrong_share' then
    headline := public.person_name(r.requested_by) || ' says their share of ' || e.title || ' is wrong';
  else
    headline := public.person_name(r.requested_by)
      || case when r.kind = 'delete' then ' asked to delete ' else ' asked to change ' end
      || e.title;
  end if;
  perform public.notify(new.funder_id, r.requested_by, 'change_requested', e.group_id,
    headline,
    'Your approval is needed',
    jsonb_build_object('expense_id', e.id,
                       'url', '/groups/' || e.group_id || '/expenses/' || e.id));
  return new;
end;
$$;
revoke execute on function public.notify_change_requested() from public, anon, authenticated;

-- decide_expense_change (from 20261213140000_expense_changes.sql): require a reason when
-- rejecting a bill review request.
create or replace function public.decide_expense_change(
  p_request uuid,
  p_approve boolean,
  p_reason text
)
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
  if p_approve is null then
    raise exception 'Choose approve or reject' using errcode = '22023';
  end if;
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
    if r.review_type is not null and clean_reason is null then
      raise exception 'Say why you are rejecting this request' using errcode = '22023';
    end if;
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

-- perform_expense_change (from 20261228120000_total_view.sql): keep Total view outdated-settlement
-- logic and notify participants whose share actually changed (except requester and approver/editor).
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
  approver_uid uuid := (select auth.uid());
  old_shares jsonb := '{}'::jsonb;
  new_shares jsonb := '{}'::jsonb;
  e public.expenses;
  u record;
  old_amt integer;
  new_amt integer;
  s record;
begin
  if p_kind = 'edit' then
    select coalesce(jsonb_object_agg(user_id::text, share_amount), '{}'::jsonb)
      into old_shares
      from public.expense_shares
     where expense_id = p_expense;
  end if;

  if p_kind = 'delete' then
    update public.expenses set status = 'deleted', updated_at = now() where id = p_expense;
    insert into public.expense_history (expense_id, changed_by, action, old_data)
    values (p_expense, p_actor, 'deleted', before);
  else
    perform public.apply_expense_payload(p_expense, p_proposed);
    insert into public.expense_history (expense_id, changed_by, action, old_data, new_data)
    values (p_expense, p_actor, 'edited', before, public.expense_snapshot(p_expense));

    select * into e from public.expenses where id = p_expense;
    select coalesce(jsonb_object_agg(user_id::text, share_amount), '{}'::jsonb)
      into new_shares
      from public.expense_shares
     where expense_id = p_expense;

    for u in
      select uid_text::uuid as user_id, uid_text
        from (
          select jsonb_object_keys(old_shares) as uid_text
          union
          select jsonb_object_keys(new_shares) as uid_text
        ) keys
    loop
      old_amt := (old_shares ->> u.uid_text)::integer;
      new_amt := (new_shares ->> u.uid_text)::integer;
      continue when old_amt is not distinct from new_amt;
      continue when u.user_id = p_actor or u.user_id = approver_uid;

      if old_amt is null and new_amt is not null then
        perform public.notify(
          u.user_id, p_actor, 'share_changed', e.group_id,
          'You were added to ' || e.title || '. Your share is ' || public.format_rs(new_amt),
          null,
          jsonb_build_object('expense_id', e.id,
                             'url', '/groups/' || e.group_id || '/expenses/' || e.id)
        );
      elsif old_amt is not null and new_amt is null then
        perform public.notify(
          u.user_id, p_actor, 'share_changed', e.group_id,
          'You were taken off ' || e.title,
          null,
          jsonb_build_object('expense_id', e.id,
                             'url', '/groups/' || e.group_id || '/expenses/' || e.id)
        );
      else
        perform public.notify(
          u.user_id, p_actor, 'share_changed', e.group_id,
          'Your share of ' || e.title || ' changed from ' || public.format_rs(old_amt)
            || ' to ' || public.format_rs(new_amt),
          null,
          jsonb_build_object('expense_id', e.id,
                             'url', '/groups/' || e.group_id || '/expenses/' || e.id)
        );
      end if;
    end loop;
  end if;

  update public.expense_change_requests
     set status = 'outdated', decided_at = now()
   where expense_id = p_expense and status = 'pending' and id is distinct from p_keep_request;

  -- Rule 13 (Total view): if this change altered the debt between a pair on a bill covered by a
  -- pending settlement, mark that settlement outdated and notify both people (except p_actor).
  for s in
    select distinct st.id, st.payer_id, st.receiver_id
      from public.settlement_bills sb
      join public.settlements st on st.id = sb.settlement_id
      left join public.expenses ex on ex.id = sb.expense_id and ex.status <> 'deleted'
      left join public.expense_debts d
        on d.expense_id = sb.expense_id
       and d.debtor_id = sb.debtor_id
       and d.creditor_id = sb.creditor_id
     where sb.expense_id = p_expense
       and st.status = 'pending'
       and (ex.id is null or d.amount is distinct from sb.amount)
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

-- send_overdue_reminders (from 20261228120000_total_view.sql): keep Total view rules and
-- exclude bills where the debtor has a pending review request created within the last 14 days.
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
  paused_amt integer;
  effective_owed integer;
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

    -- Subtract unpaid debt on bills where the debtor has a pending review request (< 14 days old).
    select coalesce(sum(greatest(
             d.amount - coalesce((
               select sum(a.amount)
                 from public.payment_allocations a
                 join public.payments q on q.id = a.payment_id
                where a.expense_id = d.expense_id
                  and q.payer_id = r.debtor_id and q.receiver_id = r.creditor_id
                  and q.status = 'confirmed'), 0),
             0)), 0)
      into paused_amt
      from public.expense_debts d
      join public.expenses e on e.id = d.expense_id
     where e.group_id = r.group_id and e.status <> 'deleted'
       and d.debtor_id = r.debtor_id and d.creditor_id = r.creditor_id
       and not public.bill_settled_between(d.expense_id, r.debtor_id, r.creditor_id)
       and exists (
             select 1 from public.expense_change_requests req
              where req.expense_id = d.expense_id
                and req.requested_by = r.debtor_id
                and req.review_type is not null
                and req.status = 'pending'
                and req.created_at > now() - interval '14 days');

    effective_owed := owed - paused_amt;
    continue when effective_owed <= 0;

    -- when the oldest bill not yet covered by confirmed payments/settlements (and not paused) was added
    select e.created_at into oldest
      from public.expense_debts d
      join public.expenses e on e.id = d.expense_id
     where e.group_id = r.group_id and e.status <> 'deleted'
       and d.debtor_id = r.debtor_id and d.creditor_id = r.creditor_id
       and not public.bill_settled_between(d.expense_id, r.debtor_id, r.creditor_id)
       and not exists (
             select 1 from public.expense_change_requests req
              where req.expense_id = d.expense_id
                and req.requested_by = r.debtor_id
                and req.review_type is not null
                and req.status = 'pending'
                and req.created_at > now() - interval '14 days')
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
      'Reminder: you owe ' || creditor_name || ' ' || public.format_rs(effective_owed),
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
