import { ApiError, unwrap } from '@/lib/apiError';
import { getSupabase } from '@/lib/supabase';
import type { Group, GroupMember, JoinStatus } from './types';

const GROUP_SELECT = `id, name, created_by, join_code, join_enabled, status, created_at,
  group_members ( user_id, role, status, joined_at, hidden_at, profile:profiles ( full_name, phone ) )`;

type GroupRow = Omit<Group, 'members' | 'everyone'> & { group_members: GroupMember[] };

function toGroup(row: GroupRow): Group {
  const { group_members, ...rest } = row;
  const members = group_members
    .filter((m) => m.status === 'active')
    .sort((a, b) => a.joined_at.localeCompare(b.joined_at));
  return { ...rest, members, everyone: group_members };
}

/** PostgREST says the table or function is missing: the migration has not been applied yet. */
function explainMissing(error: unknown): never {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'PGRST205' || code === 'PGRST202' || code === '42P01' || code === '42883') {
    throw new ApiError(
      "The groups part of the database isn't set up yet. Paste the Phase 3 migration into the Supabase SQL Editor, then retry.",
      { status: 500, code: String(code) },
    );
  }
  throw error;
}

/** Groups you are an active member of (RLS shows only those), newest first. */
export async function fetchMyGroups(): Promise<Group[]> {
  try {
    const data = unwrap(
      await getSupabase()
        .from('groups')
        .select(GROUP_SELECT)
        .order('created_at', { ascending: false }),
    );
    return (data as unknown as GroupRow[]).map(toGroup);
  } catch (e) {
    return explainMissing(e);
  }
}

/** One group, or null when it does not exist or you are not a member. */
export async function fetchGroup(id: string): Promise<Group | null> {
  try {
    const data = unwrap(
      await getSupabase().from('groups').select(GROUP_SELECT).eq('id', id).maybeSingle(),
    );
    return data ? toGroup(data as unknown as GroupRow) : null;
  } catch (e) {
    return explainMissing(e);
  }
}

/** The creator deletes an archived, settled group for everyone. */
export async function deleteGroup(groupId: string): Promise<void> {
  unwrap(await getSupabase().rpc('delete_group', { p_group: groupId }));
}

/** Hides an archived group from my own list, or shows it again. */
export async function setGroupHidden(groupId: string, hidden: boolean): Promise<void> {
  unwrap(await getSupabase().rpc('set_group_hidden', { p_group: groupId, p_hidden: hidden }));
}

export async function createGroup(name: string): Promise<string> {
  try {
    return unwrap(await getSupabase().rpc('create_group', { p_name: name })) as string;
  } catch (e) {
    return explainMissing(e);
  }
}

export async function joinGroup(
  code: string,
): Promise<{ status: JoinStatus; groupId: string | null }> {
  try {
    const rows = unwrap(await getSupabase().rpc('join_group', { p_code: code })) as {
      status: JoinStatus;
      group_id: string | null;
    }[];
    const row = rows[0];
    if (!row) throw new ApiError('No answer from the server. Please try again.');
    return { status: row.status, groupId: row.group_id };
  } catch (e) {
    return explainMissing(e);
  }
}

export async function setJoinEnabled(groupId: string, enabled: boolean): Promise<void> {
  unwrap(await getSupabase().rpc('set_join_enabled', { p_group: groupId, p_enabled: enabled }));
}

export async function regenerateJoinCode(groupId: string): Promise<string> {
  return unwrap(await getSupabase().rpc('regenerate_join_code', { p_group: groupId })) as string;
}

export async function leaveGroup(groupId: string): Promise<void> {
  unwrap(await getSupabase().rpc('leave_group', { p_group: groupId }));
}
