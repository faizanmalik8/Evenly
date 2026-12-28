/** Matches public.groups and public.group_members (supabase/migrations/20261212130000_groups.sql+). */
export type GroupStatus = 'active' | 'archived';
export type MemberRole = 'creator' | 'member';

export type GroupMember = {
  user_id: string;
  role: MemberRole;
  status: 'active' | 'left';
  joined_at: string;
  /** Set when this member hid the (archived) group from their own list. */
  hidden_at: string | null;
  /** Set when another member added this person directly. */
  added_by?: string | null;
  added_at?: string | null;
  /** Set when a directly added member tapped Stay. */
  add_answered_at?: string | null;
  /** Set when the creator removed this member. */
  removed_by?: string | null;
  profile: { full_name: string; phone: string | null } | null;
};

export type Group = {
  id: string;
  name: string;
  created_by: string;
  join_code: string;
  join_enabled: boolean;
  status: GroupStatus;
  created_at: string;
  /** Active members only, oldest first. */
  members: GroupMember[];
  /** Everyone who has ever been in the group, including people who left (for names on old bills). */
  everyone: GroupMember[];
};

/** What join_group(code) answers. */
export type JoinStatus =
  'joined' | 'already_member' | 'not_found' | 'paused' | 'archived' | 'rate_limited' | 'invalid';

/** What people_i_can_add / add_group_members / create_group_with_people return per person. */
export type DirectAddStatus =
  | 'ok'
  | 'already_member'
  | 'left_before'
  | 'setting_off'
  | 'joining_paused'
  | 'removed_by_creator'
  | 'no_shared_group'
  | 'limit_reached'
  | 'not_allowed';

export type AddMemberResult = {
  person_id: string;
  status: DirectAddStatus | string;
};

export type CreateGroupWithPeopleResult = {
  group_id: string;
  results: AddMemberResult[];
};

export type GroupBillReviewResult = {
  expense_id: string;
  status:
    | 'requested'
    | 'already_waiting'
    | 'locked'
    | 'you_paid'
    | 'only_participant'
    | 'only_on_item'
    | 'limit_reached'
    | 'not_allowed'
    | string;
};
