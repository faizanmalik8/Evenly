/** Matches public.groups and public.group_members (supabase/migrations/20261212130000_groups.sql). */
export type GroupStatus = 'active' | 'archived';
export type MemberRole = 'creator' | 'member';

export type GroupMember = {
  user_id: string;
  role: MemberRole;
  status: 'active' | 'left';
  joined_at: string;
  /** Set when this member hid the (archived) group from their own list. */
  hidden_at: string | null;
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
