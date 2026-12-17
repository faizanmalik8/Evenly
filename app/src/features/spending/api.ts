import { ApiError, unwrap } from '@/lib/apiError';
import { getSupabase } from '@/lib/supabase';
import type { PersonalExpense, PersonalExpenseInput, SpendingRow } from './types';

/** The function or table is missing: a migration has not been applied yet. */
function explainMissing(error: unknown): never {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'PGRST202' || code === 'PGRST205' || code === '42883' || code === '42P01') {
    throw new ApiError(
      "The spending part of the database isn't up to date. Paste the newest migration into the Supabase SQL Editor, then retry.",
      { status: 500, code: String(code) },
    );
  }
  throw error;
}

/** My shares of bills and my personal expenses dated from..to (YYYY-MM-DD), newest first. */
export async function fetchMySpending(from: string, to: string): Promise<SpendingRow[]> {
  try {
    const data = unwrap(await getSupabase().rpc('my_spending', { p_from: from, p_to: to }));
    return (data ?? []) as SpendingRow[];
  } catch (e) {
    return explainMissing(e);
  }
}

const PERSONAL_SELECT = 'id, title, amount, category_id, expense_date, note';

/** One of my personal expenses, or null (RLS shows only my own). */
export async function fetchPersonalExpense(id: string): Promise<PersonalExpense | null> {
  try {
    const data = unwrap(
      await getSupabase()
        .from('personal_expenses')
        .select(PERSONAL_SELECT)
        .eq('id', id)
        .maybeSingle(),
    );
    return (data as PersonalExpense | null) ?? null;
  } catch (e) {
    return explainMissing(e);
  }
}

export async function savePersonalExpense(
  id: string | undefined,
  values: PersonalExpenseInput,
): Promise<void> {
  try {
    const table = getSupabase().from('personal_expenses');
    if (id) unwrap(await table.update(values).eq('id', id).select('id').single());
    else unwrap(await table.insert(values).select('id').single());
  } catch (e) {
    return explainMissing(e);
  }
}

export async function deletePersonalExpense(id: string): Promise<void> {
  try {
    unwrap(
      await getSupabase().from('personal_expenses').delete().eq('id', id).select('id').single(),
    );
  } catch (e) {
    return explainMissing(e);
  }
}
