import { ApiError, unwrap } from '@/lib/apiError';
import { getSupabase } from '@/lib/supabase';
import type { AppNotification } from './types';

/** The table or function is missing: the Phase 6 migration has not been applied yet. */
function explainMissing(error: unknown): never {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'PGRST205' || code === 'PGRST202' || code === '42P01' || code === '42883') {
    throw new ApiError(
      "The notifications part of the database isn't set up yet. Paste the Phase 6 migration into the Supabase SQL Editor, then retry.",
      { status: 500, code: String(code) },
    );
  }
  throw error;
}

/** My latest notifications, newest first (RLS: only my own). */
export async function fetchInbox(): Promise<AppNotification[]> {
  try {
    const data = unwrap(
      await getSupabase()
        .from('notifications')
        .select('id, type, title, body, data, is_read, created_at')
        .order('created_at', { ascending: false })
        .limit(100),
    );
    return data as AppNotification[];
  } catch (e) {
    return explainMissing(e);
  }
}

/** How many of my notifications are unread (for the dot on the Inbox tab). */
export async function fetchUnreadCount(): Promise<number> {
  try {
    const result = await getSupabase()
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('is_read', false);
    unwrap(result);
    return result.count ?? 0;
  } catch (e) {
    return explainMissing(e);
  }
}

/** Marks the given notifications read, or all of mine when ids is null. */
export async function markNotificationsRead(ids: string[] | null): Promise<number> {
  const data = unwrap(await getSupabase().rpc('mark_notifications_read', { p_ids: ids }));
  return data as number;
}
