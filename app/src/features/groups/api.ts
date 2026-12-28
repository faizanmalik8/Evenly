import { ApiError, unwrap } from '@/lib/apiError';
import { getSupabase } from '@/lib/supabase';
import type {
  AddMemberResult,
  CreateGroupWithPeopleResult,
  Group,
  GroupBillReviewResult,
  GroupMember,
  JoinStatus,
} from './types';

const GROUP_SELECT_BASE = `id, name, created_by, join_code, join_enabled, status, created_at,
  group_members ( user_id, role, status, joined_at, hidden_at, profile:profiles ( full_name, phone ) )`;

const GROUP_SELECT_V2 = `id, name, created_by, join_code, join_enabled, status, created_at,
  group_members ( user_id, role, status, joined_at, hidden_at, added_by, added_at, add_answered_at, removed_by, profile:profiles ( full_name, phone ) )`;

type GroupRow = Omit<Group, 'members' | 'everyone'> & { group_members: GroupMember[] };

function isMissingColumn(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === '42703' || code === 'PGRST204';
}

function toGroup(row: GroupRow): Group {
  const { group_members, ...rest } = row;
  const normalized = group_members.map((m) => ({
    ...m,
    added_by: m.added_by ?? null,
    added_at: m.added_at ?? null,
    add_answered_at: m.add_answered_at ?? null,
    removed_by: m.removed_by ?? null,
  }));
  const members = normalized
    .filter((m) => m.status === 'active')
    .sort((a, b) => a.joined_at.localeCompare(b.joined_at));
  return { ...rest, members, everyone: normalized };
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

/** PostgREST says the direct-add / review RPC is missing: migration 20261229120000 not applied yet. */
function explainDirectAddMissing(error: unknown): never {
  const code = (error as { code?: unknown } | null)?.code;
  if (
    code === 'PGRST202' ||
    code === 'PGRST204' ||
    code === '42883' ||
    code === '42703' ||
    code === '42P01'
  ) {
    throw new ApiError(
      "Direct adding isn't set up in the database yet. Run the latest migration in Supabase, then retry.",
      { status: 500, code: String(code) },
    );
  }
  throw error;
}

/** Groups you are an active member of (RLS shows only those), newest first. */
export async function fetchMyGroups(): Promise<Group[]> {
  try {
    const res = await getSupabase()
      .from('groups')
      .select(GROUP_SELECT_V2)
      .order('created_at', { ascending: false });
    if (res.error && isMissingColumn(res.error)) {
      const fallback = unwrap(
        await getSupabase()
          .from('groups')
          .select(GROUP_SELECT_BASE)
          .order('created_at', { ascending: false }),
      );
      return (fallback as unknown as GroupRow[]).map(toGroup);
    }
    const data = unwrap(res);
    return (data as unknown as GroupRow[]).map(toGroup);
  } catch (e) {
    return explainMissing(e);
  }
}

/** One group, or null when it does not exist or you are not a member. */
export async function fetchGroup(id: string): Promise<Group | null> {
  try {
    const res = await getSupabase()
      .from('groups')
      .select(GROUP_SELECT_V2)
      .eq('id', id)
      .maybeSingle();
    if (res.error && isMissingColumn(res.error)) {
      const fallback = unwrap(
        await getSupabase().from('groups').select(GROUP_SELECT_BASE).eq('id', id).maybeSingle(),
      );
      return fallback ? toGroup(fallback as unknown as GroupRow) : null;
    }
    const data = unwrap(res);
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

/** Creates a group and directly adds eligible people in one transaction. */
export async function createGroupWithPeople(
  name: string,
  people: string[],
): Promise<CreateGroupWithPeopleResult> {
  try {
    const data = unwrap(
      await getSupabase().rpc('create_group_with_people', { p_name: name, p_people: people }),
    ) as CreateGroupWithPeopleResult;
    return { group_id: data.group_id, results: data.results ?? [] };
  } catch (e) {
    return explainDirectAddMissing(e);
  }
}

/** Returns only (person_id, status) for everyone in my People list. */
export async function fetchPeopleICanAdd(groupId?: string | null): Promise<AddMemberResult[]> {
  try {
    const data = unwrap(await getSupabase().rpc('people_i_can_add', { p_group: groupId ?? null }));
    return (data ?? []) as AddMemberResult[];
  } catch (e) {
    return explainDirectAddMissing(e);
  }
}

/** Directly adds eligible people to an existing active group. */
export async function addGroupMembers(
  groupId: string,
  people: string[],
): Promise<AddMemberResult[]> {
  try {
    const data = unwrap(
      await getSupabase().rpc('add_group_members', { p_group: groupId, p_people: people }),
    );
    return (data ?? []) as AddMemberResult[];
  } catch (e) {
    return explainDirectAddMissing(e);
  }
}

/** Creator removes another active member (only when settled and nothing waiting). */
export async function removeGroupMember(groupId: string, personId: string): Promise<void> {
  try {
    unwrap(
      await getSupabase().rpc('remove_group_member', { p_group: groupId, p_person: personId }),
    );
  } catch (e) {
    return explainDirectAddMissing(e);
  }
}

/** Directly added member answers Stay (true) or "I'm not part of this" (false). */
export async function answerGroupAdd(groupId: string, stay: boolean): Promise<void> {
  try {
    const res = await getSupabase().rpc('answer_group_add', { p_group: groupId, p_stay: stay });
    if (res.error) {
      const hint = (res.error as { hint?: string | null }).hint ?? undefined;
      if (hint === 'on_bills') {
        throw new ApiError(res.error.message, { code: 'on_bills' });
      }
      unwrap(res);
    }
  } catch (e) {
    if (e instanceof ApiError && e.code === 'on_bills') throw e;
    return explainDirectAddMissing(e);
  }
}

/** Asks to be taken off every eligible bill in a group. */
export async function requestGroupBillReviews(
  groupId: string,
  reason?: string | null,
): Promise<GroupBillReviewResult[]> {
  try {
    const data = unwrap(
      await getSupabase().rpc('request_group_bill_reviews', {
        p_group: groupId,
        p_reason: reason ?? null,
      }),
    );
    return (data ?? []) as GroupBillReviewResult[];
  } catch (e) {
    return explainDirectAddMissing(e);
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
