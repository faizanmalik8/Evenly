import { ApiError, unwrap } from '@/lib/apiError';
import { getSupabase } from '@/lib/supabase';
import type { GroupSummary, NewPayment, PairBalance, Payment } from './types';

const PAYMENT_SELECT = `id, group_id, payer_id, receiver_id, amount, from_method, to_method, note,
  status, reject_reason, created_at, responded_at`;

/** The table or function is missing: the Phase 5 migration has not been applied yet. */
function explainMissing(error: unknown): never {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'PGRST205' || code === 'PGRST202' || code === '42P01' || code === '42883') {
    throw new ApiError(
      "The payments part of the database isn't set up yet. Paste the Phase 5 migration into the Supabase SQL Editor, then retry.",
      { status: 500, code: String(code) },
    );
  }
  throw error;
}

/** The private-balances functions are missing: that migration has not been applied yet. */
function explainPrivateMissing(error: unknown): never {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'PGRST202' || code === '42883') {
    throw new ApiError(
      'The database needs the latest update. Paste the private balances migration (20261220120000_private_balances.sql) into the Supabase SQL Editor, then retry.',
      { status: 500, code: String(code) },
    );
  }
  throw error;
}

/** My pairs in one group (NOTES 2026-12-19: only pairs I am part of). */
export async function fetchGroupBalances(groupId: string): Promise<PairBalance[]> {
  try {
    const data = unwrap(await getSupabase().rpc('my_pair_balances', { p_group: groupId }));
    return data as PairBalance[];
  } catch (e) {
    return explainPrivateMissing(e);
  }
}

/** My pairs in all my groups (Home). */
export async function fetchMyBalances(): Promise<PairBalance[]> {
  try {
    const data = unwrap(await getSupabase().rpc('my_pair_balances', {}));
    return data as PairBalance[];
  } catch (e) {
    return explainPrivateMissing(e);
  }
}

/** Group-wide total pending, payment counts and my Simplify steps, without anyone's lines. */
export async function fetchGroupSummary(groupId: string): Promise<GroupSummary> {
  try {
    const data = unwrap(await getSupabase().rpc('group_balance_summary', { p_group: groupId }));
    return data as GroupSummary;
  } catch (e) {
    return explainPrivateMissing(e);
  }
}

/** My payments in a group (sent or received; RLS hides the rest), newest first. */
export async function fetchGroupPayments(groupId: string): Promise<Payment[]> {
  try {
    const data = unwrap(
      await getSupabase()
        .from('payments')
        .select(PAYMENT_SELECT)
        .eq('group_id', groupId)
        .order('created_at', { ascending: false })
        .limit(200),
    );
    return data as Payment[];
  } catch (e) {
    return explainMissing(e);
  }
}

/** Payments waiting for an answer that I sent or must answer, in all my groups (Home). */
export async function fetchMyWaitingPayments(me: string): Promise<Payment[]> {
  try {
    const data = unwrap(
      await getSupabase()
        .from('payments')
        .select(PAYMENT_SELECT)
        .eq('status', 'pending')
        .or(`payer_id.eq.${me},receiver_id.eq.${me}`)
        .order('created_at', { ascending: false }),
    );
    return data as Payment[];
  } catch (e) {
    return explainMissing(e);
  }
}

export async function recordPayment(p: NewPayment): Promise<string> {
  try {
    return unwrap(
      await getSupabase().rpc('record_payment', {
        p_group: p.groupId,
        p_receiver: p.receiverId,
        p_amount: p.amount,
        p_from_method: p.fromMethodId,
        p_to_method: p.toMethodId,
        p_note: p.note,
      }),
    ) as string;
  } catch (e) {
    return explainMissing(e);
  }
}

export async function cancelPayment(paymentId: string): Promise<void> {
  unwrap(await getSupabase().rpc('cancel_payment', { p_payment: paymentId }));
}

export async function respondPayment(
  paymentId: string,
  confirm: boolean,
  reason?: string,
): Promise<'confirmed' | 'rejected'> {
  return unwrap(
    await getSupabase().rpc('respond_payment', {
      p_payment: paymentId,
      p_confirm: confirm,
      p_reason: reason ?? null,
    }),
  ) as 'confirmed' | 'rejected';
}

export async function archiveGroup(groupId: string): Promise<void> {
  try {
    unwrap(await getSupabase().rpc('archive_group', { p_group: groupId }));
  } catch (e) {
    return explainMissing(e);
  }
}
