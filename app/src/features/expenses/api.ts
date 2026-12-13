import { ApiError, unwrap } from '@/lib/apiError';
import { getSupabase } from '@/lib/supabase';
import type { Category, Expense, ExpenseItem, NewExpense } from './types';

const LIST_SELECT = `id, group_id, title, expense_date, created_at, created_by, split, subtotal,
  tax_amount, service_charge, tip_amount, total_amount, status,
  category:categories ( name, icon ),
  payers:expense_payers ( user_id, amount_paid, position ),
  shares:expense_shares ( user_id, share_amount, position, custom_amount, exact_numerator, exact_denominator ),
  debts:expense_debts ( debtor_id, creditor_id, amount )`;

const DETAIL_SELECT = `${LIST_SELECT},
  items:expense_items ( id, name, price, position, item_shares:expense_item_shares ( user_id ) )`;

type ItemRow = Omit<ExpenseItem, 'sharers'> & { item_shares: { user_id: string }[] };
type ExpenseRow = Omit<Expense, 'items'> & { items?: ItemRow[] };

const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;

function toExpense(row: ExpenseRow): Expense {
  const { items, ...rest } = row;
  return {
    ...rest,
    payers: [...row.payers].sort(byPosition),
    shares: [...row.shares].sort(byPosition),
    items: items
      ?.map(({ item_shares, ...i }) => ({ ...i, sharers: item_shares.map((s) => s.user_id) }))
      .sort(byPosition),
  };
}

/** The table or function is missing: the Phase 4 migration has not been applied yet. */
function explainMissing(error: unknown): never {
  const code = (error as { code?: unknown } | null)?.code;
  if (
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    code === 'PGRST200' ||
    code === '42P01' ||
    code === '42883'
  ) {
    throw new ApiError(
      "The expenses part of the database isn't set up yet. Paste the Phase 4 migration into the Supabase SQL Editor, then retry.",
      { status: 500, code: String(code) },
    );
  }
  throw error;
}

/** A group's expenses, newest first (deleted ones hidden). */
export async function fetchGroupExpenses(groupId: string): Promise<Expense[]> {
  try {
    const data = unwrap(
      await getSupabase()
        .from('expenses')
        .select(LIST_SELECT)
        .eq('group_id', groupId)
        .neq('status', 'deleted')
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false }),
    );
    return (data as unknown as ExpenseRow[]).map(toExpense);
  } catch (e) {
    return explainMissing(e);
  }
}

/** One expense with its items, or null when it does not exist or you cannot see it. */
export async function fetchExpense(id: string): Promise<Expense | null> {
  try {
    const data = unwrap(
      await getSupabase().from('expenses').select(DETAIL_SELECT).eq('id', id).maybeSingle(),
    );
    return data ? toExpense(data as unknown as ExpenseRow) : null;
  } catch (e) {
    return explainMissing(e);
  }
}

/** Built-in categories first, then your own, by name. */
export async function fetchMyCategories(userId: string): Promise<Category[]> {
  try {
    const data = unwrap(
      await getSupabase()
        .from('categories')
        .select('id, name, icon, owner_id')
        .or(`owner_id.is.null,owner_id.eq.${userId}`)
        .order('created_at')
        .order('name'),
    );
    const list = data as Category[];
    return [...list.filter((c) => !c.owner_id), ...list.filter((c) => c.owner_id)];
  } catch (e) {
    return explainMissing(e);
  }
}

export async function addCategory(name: string): Promise<string> {
  return unwrap(await getSupabase().rpc('add_category', { p_name: name })) as string;
}

export async function createExpense(expense: NewExpense): Promise<string> {
  try {
    return unwrap(await getSupabase().rpc('create_expense', { p_expense: expense })) as string;
  } catch (e) {
    return explainMissing(e);
  }
}
