/**
 * Turning a stored bill into an editable draft, and describing changes and history in words.
 * Pure functions so they can be tested.
 */
import { formatDate } from '@/lib/dates';
import { formatRs } from '@/lib/money';
import type { Draft } from './draft';
import type { Expense, ExpenseSnapshot, HistoryEntry } from './types';

const MODE_LABEL = { equal: 'Equal', by_item: 'By item', custom: 'Custom amounts' } as const;

export const totalOfSnapshot = (s: ExpenseSnapshot) =>
  s.subtotal + s.tax_amount + s.service_charge + s.tip_amount;

export function isSnapshot(x: unknown): x is ExpenseSnapshot {
  return (
    typeof x === 'object' &&
    x !== null &&
    'title' in x &&
    'payers' in x &&
    'participants' in x &&
    'subtotal' in x
  );
}

/** The bill as it is now, in the shape change_expense() takes. Needs the detail view (items). */
export function snapshotOf(e: Expense): ExpenseSnapshot {
  return {
    title: e.title,
    category_id: e.category_id,
    expense_date: e.expense_date,
    split: e.split,
    subtotal: e.subtotal,
    tax_amount: e.tax_amount,
    service_charge: e.service_charge,
    tip_amount: e.tip_amount,
    participants: e.shares.map((s) => s.user_id),
    payers: e.payers.map((p) => ({ user_id: p.user_id, amount: p.amount_paid })),
    items:
      e.split === 'by_item'
        ? (e.items ?? []).map((i) => ({ name: i.name, price: i.price, sharers: i.sharers }))
        : null,
    custom:
      e.split === 'custom'
        ? Object.fromEntries(e.shares.map((s) => [s.user_id, s.custom_amount ?? 0]))
        : null,
  };
}

const text = (n: number) => (n === 0 ? '' : String(n));

/** Starts the Add expense wizard from an existing bill. */
export function draftFromSnapshot(s: ExpenseSnapshot): Draft {
  return {
    total: String(totalOfSnapshot(s)),
    title: s.title,
    categoryId: s.category_id,
    date: s.expense_date,
    payers: s.payers.map((p) => ({ userId: p.user_id, amount: String(p.amount) })),
    participants: [...s.participants],
    tax: text(s.tax_amount),
    service: text(s.service_charge),
    tip: text(s.tip_amount),
    mode: s.split,
    items: (s.items ?? []).map((i, n) => ({
      key: `item-saved-${n}`,
      name: i.name,
      price: String(i.price),
      // An item everyone on the bill shared opens as "Everyone"; otherwise "Only some".
      everyone: s.participants.every((u) => i.sharers.includes(u)),
      sharers: [...i.sharers],
    })),
    custom: Object.fromEntries(Object.entries(s.custom ?? {}).map(([u, a]) => [u, String(a)])),
  };
}

type Namer = (userId: string) => string;
type CategoryNamer = (categoryId: string | null) => string;

const list = (ids: string[], name: Namer) => ids.map(name).join(', ');
const payersText = (s: ExpenseSnapshot, name: Namer) =>
  s.payers.map((p) => `${name(p.user_id)} ${formatRs(p.amount)}`).join(', ');

/** "Total: Rs 8,000 → Rs 9,000" lines for everything that differs. */
export function describeChanges(
  before: ExpenseSnapshot,
  after: ExpenseSnapshot,
  name: Namer,
  category: CategoryNamer,
): string[] {
  const out: string[] = [];
  const pair = (label: string, a: string, b: string) => {
    if (a !== b) out.push(`${label}: ${a} → ${b}`);
  };
  pair('Title', before.title, after.title);
  pair('Total', formatRs(totalOfSnapshot(before)), formatRs(totalOfSnapshot(after)));
  pair('Date', formatDate(before.expense_date), formatDate(after.expense_date));
  pair('Category', category(before.category_id), category(after.category_id));
  pair('Paid by', payersText(before, name), payersText(after, name));

  const added = after.participants.filter((u) => !before.participants.includes(u));
  const removed = before.participants.filter((u) => !after.participants.includes(u));
  if (added.length) out.push(`Added to the bill: ${list(added, name)}`);
  if (removed.length) out.push(`Taken off the bill: ${list(removed, name)}`);

  pair('Split', MODE_LABEL[before.split], MODE_LABEL[after.split]);
  pair('Tax (GST)', formatRs(before.tax_amount), formatRs(after.tax_amount));
  pair('Service charge', formatRs(before.service_charge), formatRs(after.service_charge));
  pair('Tip', formatRs(before.tip_amount), formatRs(after.tip_amount));

  if (before.split === 'by_item' && after.split === 'by_item') {
    const show = (s: ExpenseSnapshot) =>
      (s.items ?? [])
        .map((i) => `${i.name} ${formatRs(i.price)} (${list(i.sharers, name)})`)
        .join('; ');
    if (show(before) !== show(after)) out.push('Items changed');
  }
  if (before.split === 'custom' && after.split === 'custom') {
    const changed = after.participants.filter(
      (u) => before.participants.includes(u) && before.custom?.[u] !== after.custom?.[u],
    );
    for (const u of changed)
      out.push(
        `${name(u)}'s amount: ${formatRs(before.custom?.[u] ?? 0)} → ${formatRs(after.custom?.[u] ?? 0)}`,
      );
  }
  return out;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** One history entry in words, with the list of changes for edits. */
export function historyLine(
  entry: HistoryEntry,
  name: Namer,
  category: CategoryNamer,
): { text: string; details: string[] } {
  const who = name(entry.changed_by);
  const data = (entry.new_data ?? {}) as Record<string, unknown>;
  const kind = str(data.kind);
  const asker = data.requested_by ? name(str(data.requested_by)) : 'their';
  const whose = data.requested_by ? `${asker}'s` : 'the';
  const what = kind === 'delete' ? 'request to delete the bill' : 'change';

  switch (entry.action) {
    case 'created': {
      const s = isSnapshot(entry.new_data) ? entry.new_data : null;
      return {
        text: `${who} added ${s ? `${s.title} (${formatRs(totalOfSnapshot(s))})` : 'the bill'}`,
        details: [],
      };
    }
    case 'edited':
      return {
        text: `${who} changed the bill`,
        details:
          isSnapshot(entry.old_data) && isSnapshot(entry.new_data)
            ? describeChanges(entry.old_data, entry.new_data, name, category)
            : [],
      };
    case 'deleted':
      return { text: `${who} deleted the bill`, details: [] };
    case 'change_requested': {
      const proposed = data.proposed;
      return {
        text:
          kind === 'delete' ? `${who} asked to delete the bill` : `${who} asked to change the bill`,
        details:
          kind === 'edit' && isSnapshot(entry.old_data) && isSnapshot(proposed)
            ? describeChanges(entry.old_data, proposed, name, category)
            : [],
      };
    }
    case 'change_approved':
      return { text: `${who} approved ${whose} ${what}`, details: [] };
    case 'change_rejected': {
      const reason = str(data.reason);
      return {
        text: `${who} rejected ${whose} ${what}`,
        details: reason ? [`Reason: ${reason}`] : [],
      };
    }
    case 'change_cancelled':
      return { text: `${who} cancelled their ${what}`, details: [] };
    case 'locked': {
      if (data.settlement_id) {
        const payer = data.payer_id ? name(str(data.payer_id)) : 'Someone';
        const receiver = data.receiver_id ? name(str(data.receiver_id)) : 'someone';
        return {
          text: `${payer} and ${receiver} settled up, so the bill is locked`,
          details: [],
        };
      }
      const amount = typeof data.amount === 'number' ? data.amount : null;
      const payer = data.payer_id ? name(str(data.payer_id)) : 'someone';
      return {
        text: `${who} confirmed a payment from ${payer}, so the bill is locked`,
        details: amount ? [`${formatRs(amount)} of it counted against this bill`] : [],
      };
    }
  }
}
