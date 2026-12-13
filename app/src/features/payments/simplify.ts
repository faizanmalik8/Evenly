/**
 * E6 Simplify: a short list of payments that would settle the whole group, from each person's
 * overall balance. Preview only (NOTES 2026-12-13): nothing is recorded.
 *
 * Finding the true minimum is a hard problem in general, so this uses the usual method:
 * first pair people whose amounts match exactly (one payment settles both), then repeatedly let
 * the person who owes most pay the person owed most. It never needs more than (people − 1)
 * payments, moves exactly the same money, and is deterministic (ties by user id).
 */
import type { PairBalance } from './types';
import { memberNets } from './balances';

export type Transfer = { from: string; to: string; amount: number };

export function simplify(nets: Map<string, number>): Transfer[] {
  const debtors: { id: string; left: number }[] = [];
  const creditors: { id: string; left: number }[] = [];
  for (const [id, net] of [...nets].sort(([a], [b]) => a.localeCompare(b))) {
    if (!Number.isInteger(net)) throw new Error('Balances must be whole rupees');
    if (net < 0) debtors.push({ id, left: -net });
    else if (net > 0) creditors.push({ id, left: net });
  }
  const owed = debtors.reduce((s, d) => s + d.left, 0);
  const due = creditors.reduce((s, c) => s + c.left, 0);
  if (owed !== due) throw new Error('Balances do not add up to zero');

  const out: Transfer[] = [];
  // 1. exact matches
  for (const d of debtors) {
    const c = creditors.find((x) => x.left > 0 && x.left === d.left);
    if (c) {
      out.push({ from: d.id, to: c.id, amount: d.left });
      c.left = 0;
      d.left = 0;
    }
  }
  // 2. largest debtor pays largest creditor
  const biggest = (list: { id: string; left: number }[]) =>
    list.filter((x) => x.left > 0).sort((a, b) => b.left - a.left || a.id.localeCompare(b.id))[0];
  for (;;) {
    const d = biggest(debtors);
    const c = biggest(creditors);
    if (!d || !c) break;
    const amount = Math.min(d.left, c.left);
    out.push({ from: d.id, to: c.id, amount });
    d.left -= amount;
    c.left -= amount;
  }
  return out.sort((a, b) => b.amount - a.amount || a.from.localeCompare(b.from));
}

/** How many payments settle the group today without simplifying (one per open pair). */
export function currentPaymentCount(pairs: PairBalance[]): number {
  return pairs.filter((p) => p.a_owes_b !== 0).length;
}

export function simplifyPairs(pairs: PairBalance[]): Transfer[] {
  return simplify(memberNets(pairs));
}
