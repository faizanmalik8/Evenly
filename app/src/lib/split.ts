/**
 * Expense split and rounding (Feature List D2-D6, NOTES 2026-12-13 rounding rule).
 *
 * 1. Each participant's exact share is a fraction: their part of the subtotal (equal, by item or
 *    custom) plus an equal part of tax + service charge + tip. Kept exact with BigInt.
 * 2. Rounded once per person. People who owe (participants who are not funders) round UP.
 * 3. Funders who took part share what is left of the total, in proportion to their exact shares
 *    (rounded down, leftover rupees to the one who paid most). A funder's share is never below 0.
 * 4. If the rounded-up shares exceed the total (no funder took part, or nothing is left for the
 *    funders), the funders receive the extra rupees: shares then add up to more than the total.
 *
 * The database function compute_expense() in the expenses migration does the same; the two are
 * checked against the same examples.
 */
import type { Rupees } from './money';

export type SplitMode = 'equal' | 'by_item' | 'custom';

/** Largest bill we accept: Rs 1 crore. Keeps every sum far from overflow. */
export const MAX_BILL = 10_000_000;

export type SplitInput = {
  mode: SplitMode;
  /** Bill before tax, service charge and tip. */
  subtotal: Rupees;
  /** Tax + service charge + tip, split equally among participants. */
  extras: Rupees;
  /** Who took part, in a fixed order (group member order). Used to break ties. */
  participants: string[];
  /** Who paid and how much. Must add up to subtotal + extras. */
  payers: { userId: string; amount: Rupees }[];
  /** by_item: each item's price and who shared it. */
  items?: { price: Rupees; sharers: string[] }[];
  /** custom: each participant's part of the subtotal. */
  custom?: Record<string, Rupees>;
};

export type Rounding = 'exact' | 'up' | 'down';

export type Share = {
  userId: string;
  amount: Rupees;
  /** Exact share before rounding = numerator / denominator. */
  exactNumerator: bigint;
  exactDenominator: bigint;
  rounding: Rounding;
};

export type Debt = { debtorId: string; creditorId: string; amount: Rupees };

export type SplitResult = {
  shares: Share[];
  debts: Debt[];
  total: Rupees;
  sharesTotal: Rupees;
  /** sharesTotal - total: rupees the funders receive on top of the bill (0 in most bills). */
  extraToFunders: Rupees;
};

const isWhole = (n: number) => Number.isSafeInteger(n);
const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? a : gcd(b, a % b));
const lcm = (a: bigint, b: bigint) => (a / gcd(a, b)) * b;
const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b; // a >= 0, b > 0

/** Plain-language problems that stop the bill from being saved; empty when it is valid. */
export function splitProblems(input: SplitInput): string[] {
  const problems: string[] = [];
  const { mode, subtotal, extras, participants, payers } = input;
  const total = subtotal + extras;

  if (!isWhole(subtotal) || subtotal <= 0) problems.push('Enter the bill amount.');
  if (!isWhole(extras) || extras < 0)
    problems.push('Tax, service charge and tip must be 0 or more.');
  if (total > MAX_BILL) problems.push('The bill can be at most Rs 1,00,00,000.');
  if (participants.length === 0) problems.push('Choose who took part.');
  if (new Set(participants).size !== participants.length) problems.push('Someone is listed twice.');

  if (payers.length === 0) problems.push('Choose who paid.');
  if (new Set(payers.map((p) => p.userId)).size !== payers.length)
    problems.push('A funder is listed twice.');
  if (payers.some((p) => !isWhole(p.amount) || p.amount <= 0))
    problems.push('Each funder must have paid more than Rs 0.');
  else if (payers.length > 0 && payers.reduce((s, p) => s + p.amount, 0) !== total)
    problems.push('What the funders paid must add up to the total.');

  const inGroup = new Set(participants);
  if (mode === 'by_item') {
    const items = input.items ?? [];
    if (items.length === 0) problems.push('Add at least one item.');
    if (items.some((i) => !isWhole(i.price) || i.price <= 0))
      problems.push('Each item needs a price above Rs 0.');
    if (items.some((i) => i.sharers.length === 0))
      problems.push('Each item needs at least one person.');
    if (
      items.some(
        (i) =>
          new Set(i.sharers).size !== i.sharers.length || i.sharers.some((u) => !inGroup.has(u)),
      )
    )
      problems.push('Items can only be shared by people who took part.');
    if (items.reduce((s, i) => s + i.price, 0) !== subtotal)
      problems.push('Item prices must add up to the bill before tax and tip.');
    const used = new Set(items.flatMap((i) => i.sharers));
    if (participants.some((u) => !used.has(u)))
      problems.push('Everyone who took part needs at least one item.');
  }
  if (mode === 'custom') {
    const custom = input.custom ?? {};
    if (Object.keys(custom).some((u) => !inGroup.has(u)))
      problems.push('Amounts can only be for people who took part.');
    const amounts = participants.map((u) => custom[u]);
    if (amounts.some((a) => a === undefined || !isWhole(a) || a < 0))
      problems.push('Enter an amount (0 or more) for each person.');
    else if (amounts.reduce<number>((s, a) => s + (a ?? 0), 0) !== subtotal)
      problems.push('The amounts must add up to the bill before tax and tip.');
  }
  return problems;
}

/** Splits a valid bill. Throws if splitProblems() would report anything. */
export function computeSplit(input: SplitInput): SplitResult {
  const problems = splitProblems(input);
  if (problems.length > 0) throw new Error(problems.join(' '));

  const { mode, participants, payers } = input;
  const subtotal = BigInt(input.subtotal);
  const extras = BigInt(input.extras);
  const total = input.subtotal + input.extras;
  const n = BigInt(participants.length);
  const items = input.items ?? [];

  // Common denominator so every exact share is numerator / D with a whole numerator.
  let D = n;
  if (mode === 'by_item') for (const i of items) D = lcm(D, BigInt(i.sharers.length));

  const exact = new Map<string, bigint>(participants.map((u) => [u, (extras * D) / n]));
  for (const u of participants) {
    let part = 0n;
    if (mode === 'equal') part = (subtotal * D) / n;
    if (mode === 'custom') part = BigInt(input.custom?.[u] ?? 0) * D;
    exact.set(u, (exact.get(u) ?? 0n) + part);
  }
  if (mode === 'by_item') {
    for (const i of items) {
      const each = (BigInt(i.price) * D) / BigInt(i.sharers.length);
      for (const u of i.sharers) exact.set(u, (exact.get(u) ?? 0n) + each);
    }
  }

  const paid = new Map(payers.map((p) => [p.userId, p.amount]));
  const amount = new Map<string, number>();

  // People who owe round up.
  for (const u of participants) {
    if (!paid.has(u)) amount.set(u, Number(ceilDiv(exact.get(u) ?? 0n, D)));
  }

  // Funders who took part absorb the rest, never below zero.
  const funderParts = participants.filter((u) => paid.has(u));
  if (funderParts.length > 0) {
    const owed = [...amount.values()].reduce((s, a) => s + a, 0);
    const rest = BigInt(Math.max(total - owed, 0));
    const weights = funderParts.map((u) => exact.get(u) ?? 0n);
    const weightSum = weights.reduce((s, w) => s + w, 0n);
    const base = weights.map((w) => (weightSum === 0n ? 0n : (rest * w) / weightSum));
    let left = Number(rest - base.reduce((s, b) => s + b, 0n));
    // Leftover rupees: the funder who paid most first; ties by participant order.
    const byPaid = funderParts
      .map((u, idx) => ({ u, idx }))
      .sort((a, b) => (paid.get(b.u) ?? 0) - (paid.get(a.u) ?? 0) || a.idx - b.idx);
    funderParts.forEach((u, idx) => amount.set(u, Number(base[idx] ?? 0n)));
    for (let k = 0; left > 0; k = (k + 1) % byPaid.length, left--) {
      const u = byPaid[k]?.u;
      if (u) amount.set(u, (amount.get(u) ?? 0) + 1);
    }
  }

  const shares: Share[] = participants.map((u) => {
    const a = amount.get(u) ?? 0;
    const e = exact.get(u) ?? 0n;
    const scaled = BigInt(a) * D;
    return {
      userId: u,
      amount: a,
      exactNumerator: e,
      exactDenominator: D,
      rounding: scaled === e ? 'exact' : scaled > e ? 'up' : 'down',
    };
  });
  const sharesTotal = shares.reduce((s, x) => s + x.amount, 0);

  return {
    shares,
    debts: buildDebts(shares, payers),
    total,
    sharesTotal,
    extraToFunders: sharesTotal - total,
  };
}

/**
 * Who owes whom for one bill. net = paid - share. Each person who owes pays each person who is
 * owed in proportion to what that person is owed; leftover rupees go to the largest creditor
 * (ties: the funder listed first). Each debtor's debts add up exactly to what they owe.
 */
export function buildDebts(
  shares: { userId: string; amount: Rupees }[],
  payers: { userId: string; amount: Rupees }[],
): Debt[] {
  const people = [...new Set([...shares.map((s) => s.userId), ...payers.map((p) => p.userId)])];
  const share = new Map(shares.map((s) => [s.userId, s.amount]));
  const paid = new Map(payers.map((p) => [p.userId, p.amount]));
  const net = people.map((u) => ({ u, net: (paid.get(u) ?? 0) - (share.get(u) ?? 0) }));

  const creditors = net
    .filter((x) => x.net > 0)
    .map((x) => ({
      u: x.u,
      owed: BigInt(x.net),
      order: payers.findIndex((p) => p.userId === x.u),
    }));
  const largest = [...creditors].sort((a, b) =>
    a.owed === b.owed ? a.order - b.order : a.owed > b.owed ? -1 : 1,
  )[0];
  const creditSum = creditors.reduce((s, c) => s + c.owed, 0n);
  if (!largest || creditSum === 0n) return [];

  const debts: Debt[] = [];
  for (const d of net.filter((x) => x.net < 0)) {
    const owes = BigInt(-d.net);
    const parts = creditors.map((c) => ({ c, amount: (owes * c.owed) / creditSum }));
    const left = owes - parts.reduce((s, p) => s + p.amount, 0n);
    for (const p of parts) {
      const a = p.amount + (p.c === largest ? left : 0n);
      if (a > 0n) debts.push({ debtorId: d.u, creditorId: p.c.u, amount: Number(a) });
    }
  }
  return debts;
}

/** Exact share for display, e.g. 333.33. Rounded half up to two decimals. */
export function formatExact(numerator: bigint, denominator: bigint): string {
  const hundredths = (numerator * 200n + denominator) / (2n * denominator);
  const whole = hundredths / 100n;
  const frac = hundredths % 100n;
  const grouped = new Intl.NumberFormat('en-US').format(whole);
  return frac === 0n ? grouped : `${grouped}.${frac.toString().padStart(2, '0')}`;
}
