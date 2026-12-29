/**
 * Total view between the signed-in user (`me`) and one other person across all active shared
 * groups. Pure functions built on top of `owedBetween` and `myLines` from `balances.ts`.
 */
import type { Group } from '@/features/groups/types';
import { myLines, owedBetween } from './balances';
import type { PairBalance, Payment, Settlement } from './types';

export type GroupRef = Pick<Group, 'id' | 'name' | 'status'>;

export type GroupBreakdownLine = {
  groupId: string;
  groupName: string;
  /** 'owe' = I owe them in this group; 'owed' = they owe me in this group. */
  direction: 'owe' | 'owed';
  amount: number;
};

export type PersonStatus =
  | { kind: 'waiting'; amount: number }
  | { kind: 'owe'; amount: number }
  | { kind: 'owed'; amount: number }
  | { kind: 'even'; amount: 0 }
  | { kind: 'settled'; amount: 0 };

export type PersonTotal = {
  userId: string;
  lines: GroupBreakdownLine[];
  iOweTotal: number;
  theyOweTotal: number;
  subtracted: number;
  /** Positive = I owe them; negative = they owe me; 0 = even or settled. */
  net: number;
  finalAmount: number;
  status: PersonStatus;
  pendingSettlement: Settlement | null;
  hasPendingGroupPayment: boolean;
};

const isPair = (a: string, b: string, u1: string, u2: string) =>
  (a === u1 && b === u2) || (a === u2 && b === u1);

/** Only pairs from active groups count toward live totals (Rule 2). */
export function activePairs(
  pairs: PairBalance[],
  groups: Pick<Group, 'id' | 'status'>[],
): PairBalance[] {
  const active = new Set(groups.filter((g) => g.status === 'active').map((g) => g.id));
  return pairs.filter((p) => active.has(p.group_id));
}

/** Pending total settlement between `me` and `other` (in either direction), if any. */
export function pendingSettlementForPair(
  settlements: Settlement[],
  me: string,
  other: string,
): Settlement | null {
  if (!other || other === me) return null;
  return (
    settlements.find(
      (s) => s.status === 'pending' && isPair(s.payer_id, s.receiver_id, me, other),
    ) ?? null
  );
}

/** True when a pending total settlement includes `groupId` (used for Home group card chips). */
export function groupHasPendingSettlement(settlements: Settlement[], groupId: string): boolean {
  return settlements.some(
    (s) => s.status === 'pending' && s.lines.some((l) => l.group_id === groupId),
  );
}

/** Number of active groups where `me` and `other` have a non-zero balance. */
export function openGroupCountWith(
  pairs: PairBalance[],
  groups: Pick<Group, 'id' | 'status'>[],
  me: string,
  other: string,
): number {
  if (!other || other === me) return 0;
  let count = 0;
  for (const g of groups) {
    if (g.status !== 'active') continue;
    const amt = owedBetween(
      pairs.filter((p) => p.group_id === g.id),
      me,
      other,
    );
    if (amt !== 0) count += 1;
  }
  return count;
}

/** Live total and per-group breakdown between `me` and `other`. */
export function personTotal(
  pairs: PairBalance[],
  groups: GroupRef[],
  settlements: Settlement[],
  waitingPayments: Payment[],
  me: string,
  other: string,
): PersonTotal {
  if (!other || other === me) {
    return {
      userId: other,
      lines: [],
      iOweTotal: 0,
      theyOweTotal: 0,
      subtracted: 0,
      net: 0,
      finalAmount: 0,
      status: { kind: 'settled', amount: 0 },
      pendingSettlement: null,
      hasPendingGroupPayment: false,
    };
  }

  const lines: GroupBreakdownLine[] = [];
  let iOweTotal = 0;
  let theyOweTotal = 0;

  for (const g of groups) {
    if (g.status !== 'active') continue;
    const signed = owedBetween(
      pairs.filter((p) => p.group_id === g.id),
      me,
      other,
    );
    if (signed > 0) {
      iOweTotal += signed;
      lines.push({ groupId: g.id, groupName: g.name, direction: 'owe', amount: signed });
    } else if (signed < 0) {
      theyOweTotal += -signed;
      lines.push({ groupId: g.id, groupName: g.name, direction: 'owed', amount: -signed });
    }
  }

  lines.sort((a, b) => b.amount - a.amount || a.groupName.localeCompare(b.groupName));

  const subtracted = Math.min(iOweTotal, theyOweTotal);
  const net = iOweTotal - theyOweTotal;
  const finalAmount = Math.abs(net);
  const pendingSettlement = pendingSettlementForPair(settlements, me, other);
  const hasPendingGroupPayment = waitingPayments.some(
    (p) => p.status === 'pending' && isPair(p.payer_id, p.receiver_id, me, other),
  );

  let status: PersonStatus;
  if (pendingSettlement || hasPendingGroupPayment) {
    status = {
      kind: 'waiting',
      amount: pendingSettlement ? pendingSettlement.amount : finalAmount,
    };
  } else if (net > 0) {
    status = { kind: 'owe', amount: net };
  } else if (net < 0) {
    status = { kind: 'owed', amount: -net };
  } else if (lines.length > 0) {
    status = { kind: 'even', amount: 0 };
  } else {
    status = { kind: 'settled', amount: 0 };
  }

  return {
    userId: other,
    lines,
    iOweTotal,
    theyOweTotal,
    subtracted,
    net,
    finalAmount,
    status,
    pendingSettlement,
    hasPendingGroupPayment,
  };
}

const STATUS_ORDER: Record<PersonStatus['kind'], number> = {
  waiting: 0,
  owe: 1,
  owed: 2,
  even: 3,
  settled: 4,
};

/**
 * All people `me` has an open balance or past settlement with, split into `open` and `settled`,
 * plus the Home summary totals ("You owe" / "You are owed") computed via `myLines`.
 */
export function allPersonTotals(
  pairs: PairBalance[],
  groups: GroupRef[],
  settlements: Settlement[],
  waitingPayments: Payment[],
  me: string,
): {
  open: PersonTotal[];
  settled: PersonTotal[];
  youOwe: number;
  youAreOwed: number;
} {
  const active = activePairs(pairs, groups);
  const ids = new Set<string>();

  for (const p of active) {
    if (p.a_owes_b === 0) continue;
    if (p.user_a === me && p.user_b !== me) ids.add(p.user_b);
    else if (p.user_b === me && p.user_a !== me) ids.add(p.user_a);
  }
  for (const s of settlements) {
    if (s.payer_id === me && s.receiver_id !== me) ids.add(s.receiver_id);
    else if (s.receiver_id === me && s.payer_id !== me) ids.add(s.payer_id);
  }
  for (const p of waitingPayments) {
    if (p.status !== 'pending') continue;
    if (p.payer_id === me && p.receiver_id !== me) ids.add(p.receiver_id);
    else if (p.receiver_id === me && p.payer_id !== me) ids.add(p.payer_id);
  }

  const open: PersonTotal[] = [];
  const settled: PersonTotal[] = [];
  for (const id of ids) {
    const t = personTotal(active, groups, settlements, waitingPayments, me, id);
    if (t.status.kind === 'settled') settled.push(t);
    else open.push(t);
  }

  open.sort(
    (a, b) =>
      STATUS_ORDER[a.status.kind] - STATUS_ORDER[b.status.kind] ||
      b.finalAmount - a.finalAmount ||
      a.userId.localeCompare(b.userId),
  );
  settled.sort((a, b) => a.userId.localeCompare(b.userId));

  const { owe, owed } = myLines(active, me);
  const youOwe = owe.reduce((sum, l) => sum + l.amount, 0);
  const youAreOwed = owed.reduce((sum, l) => sum + l.amount, 0);

  return { open, settled, youOwe, youAreOwed };
}

/** Totals computed from a saved settlement's lines (used for waiting card and history). */
export function settlementSummary(
  s: Pick<Settlement, 'lines'>,
  me: string,
): { iOweTotal: number; theyOweTotal: number; subtracted: number } {
  let iOweTotal = 0;
  let theyOweTotal = 0;
  for (const l of s.lines) {
    if (l.debtor_id === me) iOweTotal += l.amount;
    else if (l.creditor_id === me) theyOweTotal += l.amount;
  }
  return {
    iOweTotal,
    theyOweTotal,
    subtracted: Math.min(iOweTotal, theyOweTotal),
  };
}

/** Settlements between `me` and `other`, newest first. */
export function settlementsForPair(
  settlements: Settlement[],
  me: string,
  other: string,
): Settlement[] {
  if (!other || other === me) return [];
  return settlements.filter((s) => isPair(s.payer_id, s.receiver_id, me, other));
}

type GroupWithPeople = {
  everyone: { user_id: string; profile: { full_name: string } | null }[];
};

/** Finds another person's real name from shared groups or past settlements, else 'Someone'. */
export function personNameFrom(
  groups: readonly GroupWithPeople[],
  settlements: readonly Pick<
    Settlement,
    'payer_id' | 'receiver_id' | 'payer_name' | 'receiver_name'
  >[],
  me: string,
  userId: string,
): string {
  for (const g of groups) {
    const found = g.everyone.find((m) => m.user_id === userId)?.profile?.full_name;
    if (found) return found;
  }
  const s = settlements.find(
    (x) =>
      (x.payer_id === me && x.receiver_id === userId) ||
      (x.receiver_id === me && x.payer_id === userId),
  );
  if (s) return s.payer_id === userId ? s.payer_name : s.receiver_name;
  return 'Someone';
}
