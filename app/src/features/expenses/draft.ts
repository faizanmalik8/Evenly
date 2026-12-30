/**
 * The Add / Edit expense wizard's state, validation and summary helpers, kept free of React
 * so they can be unit-tested directly. Amounts are kept as typed text and parsed with parseRupees.
 */
import { formatRs, parseRupees } from '@/lib/money';
import {
  computeSplit,
  MAX_BILL,
  splitProblems,
  type SplitInput,
  type SplitMode,
} from '@/lib/split';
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

export type DraftField =
  'total' | 'title' | 'category' | 'payers' | 'participants' | 'extras' | 'split' | 'date';

export type DraftErrors = Partial<Record<DraftField, string>>;

export const FIELD_ORDER: readonly DraftField[] = [
  'total',
  'title',
  'category',
  'payers',
  'participants',
  'extras',
  'split',
  'date',
];

/** Steps kept for compatibility with existing helpers/tests. */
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

/** True when the draft has any tax, service charge, or tip (legacy edited bills). */
export function hasSavedExtras(d: Pick<Draft, 'tax' | 'service' | 'tip'>): boolean {
  return (optional(d.tax) ?? 0) > 0 || (optional(d.service) ?? 0) > 0 || (optional(d.tip) ?? 0) > 0;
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

/** Replace "before tax and tip" with "the total" when the bill has no extras. */
function adaptTotalWord(message: string, extras: number): string {
  if (extras > 0) return message;
  return message.replace(/the bill before tax and tip/g, 'the total');
}

/** Validates every field of the main screen so errors can be shown next to each field. */
export function validateDraft(d: Draft): DraftErrors {
  const errors: DraftErrors = {};
  const total = totalOf(d);
  const extras = extrasOf(d);

  if (d.total.trim() === '') errors.total = 'Enter the total amount.';
  else if (total === null) errors.total = 'Enter the amount in whole rupees, like 8,000.';
  else if (total <= 0) errors.total = 'The total must be more than Rs 0.';
  else if (total > MAX_BILL) errors.total = 'The bill can be at most Rs 1,00,00,000.';

  if (d.title.trim() === '') errors.title = 'Give the expense a title.';
  else if (d.title.trim().length > 80) errors.title = 'Use at most 80 characters for the title.';

  if (!d.categoryId) errors.category = 'Choose a category.';

  if (d.payers.length === 0) {
    errors.payers = 'Choose who paid.';
  } else if (d.payers.length > 1) {
    const amounts = payerAmounts(d);
    if (amounts.some((p) => p.amount === null || p.amount <= 0)) {
      errors.payers = 'Enter what each person paid, in whole rupees above Rs 0.';
    } else if (total !== null) {
      const sum = amounts.reduce((s, p) => s + (p.amount ?? 0), 0);
      if (sum !== total) {
        errors.payers =
          sum < total
            ? `Rs ${(total - sum).toLocaleString('en-US')} still to assign.`
            : `That is Rs ${(sum - total).toLocaleString('en-US')} more than the total.`;
      }
    }
  }

  if (d.participants.length === 0) {
    errors.participants = 'Choose at least one person';
  }

  if (extras === null) {
    errors.extras = 'Enter tax, service charge and tip in whole rupees (or leave empty).';
  } else if (total !== null && total > 0 && extras >= total) {
    errors.extras = 'Tax, service charge and tip must be less than the total.';
  }

  if (!errors.total && !errors.payers && !errors.participants && !errors.extras) {
    if (d.mode === 'by_item' && d.items.some((i) => i.name.trim() === '')) {
      errors.split = 'Give each item a name.';
    } else if (d.mode === 'by_item') {
      const unpicked = d.items.find((i) => itemSharers(d, i).length === 0);
      if (unpicked) {
        errors.split = `Pick who shared ${unpicked.name.trim()}.`;
      }
    }
    if (!errors.split) {
      const input = toSplitInput(d);
      if (!input) {
        errors.split = 'Some amounts are not whole rupees.';
      } else {
        const first = splitProblems(input)[0];
        if (first) errors.split = adaptTotalWord(first, extras ?? 0);
      }
    }
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) errors.date = 'Choose a date.';
  else if (d.date > todayLocal()) errors.date = "The date can't be in the future.";

  return errors;
}

/** First field with an error in visual top-to-bottom order, or null when valid. */
export function firstErrorField(errors: DraftErrors): DraftField | null {
  for (const field of FIELD_ORDER) {
    if (errors[field]) return field;
  }
  return null;
}

/** The first problem that stops the user leaving a step, or null. */
export function stepProblem(step: Step, d: Draft): string | null {
  const e = validateDraft(d);
  switch (step) {
    case 'details':
      return e.total ?? e.title ?? e.category ?? e.date ?? null;
    case 'paid':
      return e.payers ?? null;
    case 'shared':
      return e.participants ?? null;
    case 'extras':
      return e.extras ?? null;
    case 'split':
    case 'review':
      return (
        e.total ??
        e.title ??
        e.category ??
        e.payers ??
        e.participants ??
        e.extras ??
        e.split ??
        e.date ??
        null
      );
  }
}

/** Row summary for Paid by: "You", "Ali", "You and Ali", or "3 people". */
export function paidByLabel(
  payers: readonly { userId: string }[],
  members: readonly { id: string; name: string }[],
  me: string,
): string {
  if (payers.length === 0) return 'Choose who paid';
  const labelFor = (id: string) =>
    id === me ? 'You' : (members.find((m) => m.id === id)?.name ?? 'Member');
  if (payers.length === 1) return labelFor(payers[0]?.userId ?? '');
  if (payers.length === 2) {
    return `${labelFor(payers[0]?.userId ?? '')} and ${labelFor(payers[1]?.userId ?? '')}`;
  }
  return `${payers.length} people`;
}

/**
 * Live summary line under Shared by faces.
 * Never throws while typing incomplete amounts.
 * Uses computeSplit() for Equal mode; when rounding makes shares unequal, shows "about" with the
 * amount most people pay (e.g. Rs 1,000 for 3 people -> "about Rs 334 each").
 */
export function sharedBySummary(d: Draft, totalMembers: number): string {
  const count = d.participants.length;
  const prefix =
    count === totalMembers && totalMembers > 0
      ? `Everyone (${count})`
      : `${count} of ${totalMembers} people`;

  if (d.mode !== 'equal' || count === 0) return prefix;

  const input = toSplitInput(d);
  if (!input || splitProblems(input).length > 0) return prefix;

  try {
    const result = computeSplit(input);
    const amounts = result.shares.map((s) => s.amount);
    if (amounts.length === 0) return prefix;
    const unique = new Set(amounts);
    if (unique.size === 1) {
      return `${prefix} · ${formatRs(amounts[0] ?? 0)} each`;
    }
    // Mode (most frequent share amount); tie-break toward the larger share (non-funder rounded-up).
    const freq = new Map<number, number>();
    for (const a of amounts) freq.set(a, (freq.get(a) ?? 0) + 1);
    let bestAmt = amounts[0] ?? 0;
    let bestCount = 0;
    for (const [amt, c] of freq) {
      if (c > bestCount || (c === bestCount && amt > bestAmt)) {
        bestAmt = amt;
        bestCount = c;
      }
    }
    return `${prefix} · about ${formatRs(bestAmt)} each`;
  } catch {
    return prefix;
  }
}

/** True when removing `userId` from Shared by would delete their custom amount or item picks. */
export function memberHasSpecificData(d: Draft, userId: string): boolean {
  if ((d.custom[userId] ?? '').trim() !== '') return true;
  return d.items.some((i) => !i.everyone && i.sharers.includes(userId));
}

/** True when the user has typed or changed anything compared to the initial draft. */
export function isDraftDirty(current: Draft, initial: Draft): boolean {
  return JSON.stringify(current) !== JSON.stringify(initial);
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
