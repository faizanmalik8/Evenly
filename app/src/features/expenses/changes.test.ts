import { describe, expect, it } from 'vitest';
import { describeChanges, draftFromSnapshot, historyLine, snapshotOf } from './changes';
import { toNewExpense } from './draft';
import type { Expense, ExpenseSnapshot, HistoryEntry } from './types';

const names: Record<string, string> = { ali: 'Ali', sara: 'Sara', omar: 'Omar' };
const name = (u: string) => names[u] ?? 'Someone';
const category = (id: string | null) =>
  id === 'c-food' ? 'Food' : id === 'c-fuel' ? 'Fuel' : 'None';

const before: ExpenseSnapshot = {
  title: 'Dinner',
  category_id: 'c-food',
  expense_date: '2026-12-10',
  split: 'equal',
  subtotal: 6800,
  tax_amount: 800,
  service_charge: 400,
  tip_amount: 0,
  participants: ['ali', 'sara'],
  payers: [{ user_id: 'ali', amount: 8000 }],
  items: null,
  custom: null,
};

describe('describeChanges', () => {
  it('lists each difference in words', () => {
    const after: ExpenseSnapshot = {
      ...before,
      title: 'Dinner at Savour',
      subtotal: 7800,
      payers: [
        { user_id: 'ali', amount: 5000 },
        { user_id: 'sara', amount: 4000 },
      ],
      participants: ['ali', 'sara', 'omar'],
      category_id: 'c-fuel',
    };
    expect(describeChanges(before, after, name, category)).toEqual([
      'Title: Dinner → Dinner at Savour',
      'Total: Rs 8,000 → Rs 9,000',
      'Category: Food → Fuel',
      'Paid by: Ali Rs 8,000 → Ali Rs 5,000, Sara Rs 4,000',
      'Added to the bill: Omar',
    ]);
  });

  it('shows custom amount changes per person', () => {
    const a = { ...before, split: 'custom' as const, custom: { ali: 3400, sara: 3400 } };
    const b = { ...a, custom: { ali: 4000, sara: 2800 } };
    expect(describeChanges(a, b, name, category)).toEqual([
      "Ali's amount: Rs 3,400 → Rs 4,000",
      "Sara's amount: Rs 3,400 → Rs 2,800",
    ]);
  });

  it('is empty when nothing changed', () => {
    expect(describeChanges(before, { ...before }, name, category)).toEqual([]);
  });
});

describe('editing an existing bill', () => {
  it('round-trips bill → draft → payload', () => {
    const expense = {
      id: 'e1',
      group_id: 'g1',
      title: 'Pizza',
      category_id: 'c-food',
      expense_date: '2026-12-10',
      split: 'by_item',
      subtotal: 900,
      tax_amount: 0,
      service_charge: 0,
      tip_amount: 100,
      total_amount: 1000,
      payers: [{ user_id: 'ali', amount_paid: 1000, position: 1 }],
      shares: [
        { user_id: 'ali', position: 1, custom_amount: null },
        { user_id: 'sara', position: 2, custom_amount: null },
      ],
      items: [
        { id: 'i1', name: 'Pizza', price: 600, position: 1, sharers: ['ali', 'sara'] },
        { id: 'i2', name: 'Cola', price: 300, position: 2, sharers: ['sara'] },
      ],
    } as unknown as Expense;
    const snap = snapshotOf(expense);
    const draft = draftFromSnapshot(snap);
    expect(draft).toMatchObject({ total: '1000', tip: '100', tax: '', mode: 'by_item' });
    // an item everyone shared opens as "Everyone", the others as "Only some"
    expect(draft.items.map((i) => i.everyone)).toEqual([true, false]);
    const { group_id, ...payload } = toNewExpense(draft, 'g1');
    expect(group_id).toBe('g1');
    expect(payload).toEqual({ ...snap, items: snap.items, custom: undefined });
  });
});

describe('historyLine', () => {
  const entry = (change: Partial<HistoryEntry>): HistoryEntry => ({
    id: 1,
    changed_by: 'ali',
    action: 'created',
    old_data: null,
    new_data: null,
    created_at: '2026-12-10T15:30:00Z',
    ...change,
  });

  it('describes every kind of event', () => {
    expect(historyLine(entry({ new_data: before }), name, category).text).toBe(
      'Ali added Dinner (Rs 8,000)',
    );
    expect(historyLine(entry({ action: 'deleted' }), name, category).text).toBe(
      'Ali deleted the bill',
    );
    expect(
      historyLine(
        entry({ action: 'change_requested', changed_by: 'sara', new_data: { kind: 'delete' } }),
        name,
        category,
      ).text,
    ).toBe('Sara asked to delete the bill');
    expect(
      historyLine(
        entry({ action: 'change_approved', new_data: { kind: 'edit', requested_by: 'sara' } }),
        name,
        category,
      ).text,
    ).toBe("Ali approved Sara's change");
    const rejected = historyLine(
      entry({
        action: 'change_rejected',
        new_data: { kind: 'delete', requested_by: 'sara', reason: 'We ate it' },
      }),
      name,
      category,
    );
    expect(rejected).toEqual({
      text: "Ali rejected Sara's request to delete the bill",
      details: ['Reason: We ate it'],
    });
    expect(
      historyLine(
        entry({ action: 'change_cancelled', changed_by: 'sara', new_data: { kind: 'edit' } }),
        name,
        category,
      ).text,
    ).toBe('Sara cancelled their change');
    expect(
      historyLine(
        entry({ action: 'locked', new_data: { payer_id: 'sara', amount: 1200 } }),
        name,
        category,
      ),
    ).toEqual({
      text: 'Ali confirmed a payment from Sara, so the bill is locked',
      details: ['Rs 1,200 of it counted against this bill'],
    });
    expect(
      historyLine(
        entry({
          action: 'locked',
          new_data: { settlement_id: 's1', payer_id: 'sara', receiver_id: 'ali' },
        }),
        name,
        category,
      ),
    ).toEqual({
      text: 'Sara and Ali settled up, so the bill is locked',
      details: [],
    });
  });

  it('lists the changes of an edit and of a request', () => {
    const after = { ...before, title: 'Lunch' };
    expect(
      historyLine(entry({ action: 'edited', old_data: before, new_data: after }), name, category),
    ).toEqual({
      text: 'Ali changed the bill',
      details: ['Title: Dinner → Lunch'],
    });
    expect(
      historyLine(
        entry({
          action: 'change_requested',
          changed_by: 'sara',
          old_data: before,
          new_data: { kind: 'edit', proposed: after },
        }),
        name,
        category,
      ).details,
    ).toEqual(['Title: Dinner → Lunch']);
  });
});
