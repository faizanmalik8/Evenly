import { ApiError, unwrap } from '@/lib/apiError';
import { getSupabase } from '@/lib/supabase';
import type { SpendingRow } from './types';

/** My shares of bills dated from..to (YYYY-MM-DD), newest first. */
export async function fetchMySpending(from: string, to: string): Promise<SpendingRow[]> {
  try {
    const data = unwrap(await getSupabase().rpc('my_spending', { p_from: from, p_to: to }));
    return (data ?? []) as SpendingRow[];
  } catch (e) {
    const code = (e as { code?: unknown } | null)?.code;
    if (code === 'PGRST202' || code === '42883') {
      throw new ApiError(
        "The spending part of the database isn't set up yet. Paste the Phase 7 migration into the Supabase SQL Editor, then retry.",
        { status: 500, code: String(code) },
      );
    }
    throw e;
  }
}
