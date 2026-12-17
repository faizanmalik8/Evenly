/**
 * The Add expense wizard's state and checks, kept free of React so they can be tested.
 * Amounts are kept as typed text and parsed with parseRupees (whole rupees only).
 */
import { parseRupees } from '@/lib/money';
import { MAX_BILL, splitProblems, type SplitInput, type SplitMode } from '@/lib/split';
import type { NewExpense } from './types';

/**
 * One item of a by-item bill. `everyone` = shared by everyone on the bill (the default; follows
 * the bill's people if they change). Otherwise only the people in `sharers`, picked one by one.
 */
export type DraftItem = {
  key: string;
  name: string;
  price: string;
  everyone: boolean;
  sharers: string[];
};

/** Who an item is split among: everyone on the bill, or the people picked for it. */
export function itemSharers(d: Pick<Draft, 'participants'>, item: DraftItem): string[] {
  return item.everyone
    ? [...d.participants]
    : d.participants.filter((u) => item.sharers.includes(u));
}

export type Draft = {
  total: string;
  title: string;
  categoryId: string | null;
  date: string; // YYYY-MM-DD
  /** Funders in the order chosen, with what each paid (text). One funder pays the whole bill. */
  payers: { userId: string; amount: string }[];
  /** Who took part, in group member order. */
  participants: string[];
  tax: string;
  service: string;
  tip: string;
  mode: SplitMode;
  items: DraftItem[];
  custom: Record<string, string>;
};

/** Steps in order. Extras come before Split mode so items and custom amounts know their target. */
export const STEPS = ['details', 'paid', 'shared', 'extras', 'split', 'review'] as const;
export type Step = (typeof STEPS)[number];

export function todayLocal(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function newDraft(me: string, memberIds: string[], today = todayLocal()): Draft {
  return {
    total: '',
    title: '',
    categoryId: null,
    date: today,
    payers: [{ userId: me, amount: '' }],
    participants: [...memberIds],
    tax: '',
    service: '',
    tip: '',
    mode: 'equal',
    items: [],
    custom: {},
  };
}

/** Empty text counts as 0 for optional amounts; anything else must be whole rupees. */
const optional = (text: string) => (text.trim() === '' ? 0 : parseRupees(text));

export function totalOf(d: Draft): number | null {
  return parseRupees(d.total);
}

export function extrasOf(d: Draft): number | null {
  const parts = [optional(d.tax), optional(d.service), optional(d.tip)];
  return parts.some((p) => p === null) ? null : parts.reduce<number>((s, p) => s + (p ?? 0), 0);
}

/** Bill before tax, service charge and tip. */
export function subtotalOf(d: Draft): number | null {
  const total = totalOf(d);
  const extras = extrasOf(d);
  return total === null || extras === null ? null : total - extras;
}

/** What each funder paid. A single funder always pays the whole bill. */
export function payerAmounts(d: Draft): { userId: string; amount: number | null }[] {
  const total = totalOf(d);
  if (d.payers.length === 1) {
    const only = d.payers[0];
    return only ? [{ userId: only.userId, amount: total }] : [];
  }
  return d.payers.map((p) => ({ userId: p.userId, amount: parseRupees(p.amount) }));
}

export function toSplitInput(d: Draft): SplitInput | null {
  const subtotal = subtotalOf(d);
  const extras = extrasOf(d);
  const payers = payerAmounts(d);
  if (subtotal === null || extras === null || payers.some((p) => p.amount === null)) return null;
  const items =
    d.mode === 'by_item'
      ? d.items.map((i) => ({ price: parseRupees(i.price) ?? -1, sharers: itemSharers(d, i) }))
      : undefined;
  const custom =
    d.mode === 'custom'
      ? Object.fromEntries(d.participants.map((u) => [u, optional(d.custom[u] ?? '') ?? -1]))
      : undefined;
  return {
    mode: d.mode,
    subtotal,
    extras,
    participants: d.participants,
    payers: payers.map((p) => ({ userId: p.userId, amount: p.amount ?? 0 })),
    items,
    custom,
  };
}

/** The first problem that stops the user leaving this step, or null. */
export function stepProblem(step: Step, d: Draft): string | null {
  const total = totalOf(d);
  switch (step) {
    case 'details':
      if (d.total.trim() === '') return 'Enter the total amount.';
      if (total === null) return 'Enter the amount in whole rupees, like 8,000.';
      if (total <= 0) return 'The total must be more than Rs 0.';
      if (total > MAX_BILL) return 'The bill can be at most Rs 1,00,00,000.';
      if (d.title.trim() === '') return 'Give the expense a title.';
      if (d.title.trim().length > 80) return 'Use at most 80 characters for the title.';
      if (!d.categoryId) return 'Choose a category.';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return 'Choose a date.';
      if (d.date > todayLocal()) return "The date can't be in the future.";
      return null;
    case 'paid': {
      if (d.payers.length === 0) return 'Choose who paid.';
      const amounts = payerAmounts(d);
      if (amounts.some((p) => p.amount === null || p.amount <= 0))
        return 'Enter what each person paid, in whole rupees above Rs 0.';
      const sum = amounts.reduce((s, p) => s + (p.amount ?? 0), 0);
      if (total !== null && sum !== total)
        return sum < total
          ? `Rs ${(total - sum).toLocaleString('en-US')} still to assign.`
          : `That is Rs ${(sum - total).toLocaleString('en-US')} more than the total.`;
      return null;
    }
    case 'shared':
      return d.participants.length === 0 ? 'Choose who shared this bill.' : null;
    case 'extras': {
      const extras = extrasOf(d);
      if (extras === null)
        return 'Enter tax, service charge and tip in whole rupees (or leave empty).';
      if (total !== null && extras >= total)
        return 'Tax, service charge and tip must be less than the total.';
      return null;
    }
    case 'split':
    case 'review': {
      const input = toSplitInput(d);
      if (!input) return 'Some amounts are not whole rupees.';
      if (d.mode === 'by_item' && d.items.some((i) => i.name.trim() === ''))
        return 'Give each item a name.';
      if (d.mode === 'by_item') {
        const unpicked = d.items.find((i) => itemSharers(d, i).length === 0);
        if (unpicked) return `Pick who shared ${unpicked.name.trim()}.`;
      }
      return splitProblems(input)[0] ?? null;
    }
  }
}

export function toNewExpense(d: Draft, groupId: string): NewExpense {
  const input = toSplitInput(d);
  if (!input) throw new Error('The expense is not complete.');
  return {
    group_id: groupId,
    title: d.title.trim(),
    category_id: d.categoryId,
    expense_date: d.date,
    split: d.mode,
    subtotal: input.subtotal,
    tax_amount: optional(d.tax) ?? 0,
    service_charge: optional(d.service) ?? 0,
    tip_amount: optional(d.tip) ?? 0,
    participants: input.participants,
    payers: input.payers.map((p) => ({ user_id: p.userId, amount: p.amount })),
    items:
      d.mode === 'by_item'
        ? d.items.map((i) => ({
            name: i.name.trim(),
            price: parseRupees(i.price) ?? 0,
            sharers: itemSharers(d, i),
          }))
        : undefined,
    custom: d.mode === 'custom' ? input.custom : undefined,
  };
}
