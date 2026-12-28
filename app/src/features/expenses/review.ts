/**
 * Pure helpers for bill review previews and old -> new share tables.
 * Never calculates the sharing rule itself: takes the server-proposed ExpenseSnapshot
 * (from preview_bill_review() or expense_change_requests.proposed) and runs computeSplit()
 * so the displayed shares always match the saved result.
 */
import { formatRs } from '@/lib/money';
import { computeSplit, type SplitInput } from '@/lib/split';
import type { ChangeRequest, Expense, ExpenseSnapshot } from './types';

export type ShareComparisonRow = {
  userId: string;
  oldShare: number | null;
  newShare: number | null;
};

export type ShareComparison = {
  rows: ShareComparisonRow[];
  oldTotal: number;
  newTotal: number;
};

export function snapshotToSplitInput(snapshot: ExpenseSnapshot): SplitInput {
  return {
    mode: snapshot.split,
    subtotal: snapshot.subtotal,
    extras:
      (snapshot.tax_amount ?? 0) + (snapshot.service_charge ?? 0) + (snapshot.tip_amount ?? 0),
    participants: snapshot.participants,
    payers: snapshot.payers.map((p) => ({ userId: p.user_id, amount: p.amount })),
    items: snapshot.items
      ? snapshot.items.map((i) => ({ price: i.price, sharers: i.sharers }))
      : undefined,
    custom: snapshot.custom ?? undefined,
  };
}

/**
 * Builds the old -> new share table for every participant affected by a proposed edit.
 * Returns null if the proposal cannot be split cleanly.
 */
export function buildShareComparison(
  expense: Expense,
  proposed: ExpenseSnapshot,
): ShareComparison | null {
  try {
    const split = computeSplit(snapshotToSplitInput(proposed));
    const oldMap = new Map<string, number>();
    for (const s of expense.shares) oldMap.set(s.user_id, s.share_amount);

    const newMap = new Map<string, number>();
    for (const s of split.shares) newMap.set(s.userId, s.amount);

    const order: string[] = [];
    for (const s of expense.shares) {
      if (!order.includes(s.user_id)) order.push(s.user_id);
    }
    for (const uid of proposed.participants) {
      if (!order.includes(uid)) order.push(uid);
    }

    const rows: ShareComparisonRow[] = order.map((userId) => ({
      userId,
      oldShare: oldMap.has(userId) ? (oldMap.get(userId) ?? null) : null,
      newShare: newMap.has(userId) ? (newMap.get(userId) ?? null) : null,
    }));

    return { rows, oldTotal: expense.total_amount, newTotal: split.total };
  } catch {
    return null;
  }
}

/** Plain-English summary of a bill review request for the approval card. */
export function describeReviewRequest(
  request: Pick<ChangeRequest, 'review_type' | 'requested_by' | 'proposed'>,
  requesterName: string,
): string | null {
  if (request.review_type === 'not_on_bill') {
    return `${requesterName} says they aren't part of this bill`;
  }
  if (request.review_type === 'wrong_share') {
    const proposed = request.proposed as Partial<ExpenseSnapshot>;
    const amt = proposed.custom?.[request.requested_by];
    if (typeof amt === 'number' && Number.isFinite(amt)) {
      return `${requesterName} says their share should be ${formatRs(amt)}`;
    }
    return `${requesterName} says their share is wrong`;
  }
  return null;
}
