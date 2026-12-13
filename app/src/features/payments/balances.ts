/**
 * Who owes whom, from the database's pair balances, seen from one person. Pure functions.
 * The database is the source of truth; this only rearranges its numbers for screens.
 */
import type { PairBalance, Payment } from './types';

/** One person I owe (amount > 0) or who owes me. */
export type Line = { userId: string; amount: number };

/** Signed: positive means `debtor` owes `creditor`. */
export function owedBetween(pairs: PairBalance[], debtor: string, creditor: string): number {
  let total = 0;
  for (const p of pairs) {
    if (p.user_a === debtor && p.user_b === creditor) total += p.a_owes_b;
    else if (p.user_a === creditor && p.user_b === debtor) total -= p.a_owes_b;
  }
  return total;
}

/** People I owe and people who owe me, biggest first. Zero pairs are left out. */
export function myLines(pairs: PairBalance[], me: string): { owe: Line[]; owed: Line[] } {
  const net = new Map<string, number>();
  for (const p of pairs) {
    if (p.user_a === me) net.set(p.user_b, (net.get(p.user_b) ?? 0) + p.a_owes_b);
    else if (p.user_b === me) net.set(p.user_a, (net.get(p.user_a) ?? 0) - p.a_owes_b);
  }
  const owe: Line[] = [];
  const owed: Line[] = [];
  for (const [userId, amount] of net) {
    if (amount > 0) owe.push({ userId, amount });
    else if (amount < 0) owed.push({ userId, amount: -amount });
  }
  const byAmount = (a: Line, b: Line) => b.amount - a.amount || a.userId.localeCompare(b.userId);
  return { owe: owe.sort(byAmount), owed: owed.sort(byAmount) };
}

/** Each person's overall position in a group: positive = is owed, negative = owes. */
export function memberNets(pairs: PairBalance[]): Map<string, number> {
  const net = new Map<string, number>();
  for (const p of pairs) {
    net.set(p.user_a, (net.get(p.user_a) ?? 0) - p.a_owes_b);
    net.set(p.user_b, (net.get(p.user_b) ?? 0) + p.a_owes_b);
  }
  return net;
}

/** E7 "Total pending": everything still owed between people in the group. */
export function totalPending(pairs: PairBalance[]): number {
  return pairs.reduce((sum, p) => sum + Math.abs(p.a_owes_b), 0);
}

/** Sum of my payments to `receiver` that are still waiting. */
export function waitingTo(payments: Payment[], me: string, receiver: string): number {
  return payments
    .filter((p) => p.status === 'pending' && p.payer_id === me && p.receiver_id === receiver)
    .reduce((s, p) => s + p.amount, 0);
}

/** The most "I paid" can record now (same rule as record_payment). */
export function maxPayable(owed: number, waiting: number): number {
  return Math.max(owed - waiting, 0);
}

export type MyStatus =
  | { kind: 'owe'; amount: number }
  | { kind: 'waiting'; amount: number }
  | { kind: 'owed'; amount: number }
  | { kind: 'settled'; amount: 0 };

/**
 * The Home card chip (NOTES 2026-12-13): my own position in a group.
 * Waiting wins while a payment I sent, or one sent to me, waits for an answer; then what I owe;
 * then what I'm owed; otherwise settled. `amount` is what I owe (or am owed) in total.
 */
export function myStatus(pairs: PairBalance[], payments: Payment[], me: string): MyStatus {
  const { owe, owed } = myLines(pairs, me);
  const oweTotal = owe.reduce((s, l) => s + l.amount, 0);
  const owedTotal = owed.reduce((s, l) => s + l.amount, 0);
  const waiting = payments.some(
    (p) => p.status === 'pending' && (p.payer_id === me || p.receiver_id === me),
  );
  if (waiting) return { kind: 'waiting', amount: oweTotal || owedTotal };
  if (oweTotal > 0) return { kind: 'owe', amount: oweTotal };
  if (owedTotal > 0) return { kind: 'owed', amount: owedTotal };
  return { kind: 'settled', amount: 0 };
}

/** A member's chip on the Balances tab (C7): owes, waiting, gets back, or settled. */
export function memberStatus(
  net: number,
  payments: Payment[],
  userId: string,
): 'owes' | 'waiting' | 'owed' | 'settled' {
  if (payments.some((p) => p.status === 'pending' && p.payer_id === userId)) return 'waiting';
  if (net < 0) return 'owes';
  if (net > 0) return 'owed';
  return 'settled';
}
