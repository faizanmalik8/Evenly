import { describe, expect, it } from 'vitest';
import { computeSplit } from '@/lib/split';
import { buildShareComparison, describeReviewRequest, snapshotToSplitInput } from './review';
import type { Expense, ExpenseSnapshot } from './types';

function makeExpense(overrides?: Partial<Expense>): Expense {
  return {
    id: 'e-1',
    group_id: 'g-1',
    title: 'Dinner',
    expense_date: '2026-12-28',
    created_at: '2026-12-28T00:00:00Z',
    created_by: 'u-manan',
    split: 'equal',
    subtotal: 1000,
    tax_amount: 0,
    service_charge: 0,
    tip_amount: 0,
    total_amount: 1000,
    status: 'open',
    category_id: null,
    category: null,
    payers: [{ user_id: 'u-manan', amount_paid: 1000, position: 1 }],
    shares: [
      {
        user_id: 'u-ali',
        share_amount: 250,
        position: 1,
        custom_amount: null,
        exact_numerator: 250,
        exact_denominator: 1,
      },
      {
        user_id: 'u-sara',
        share_amount: 250,
        position: 2,
        custom_amount: null,
        exact_numerator: 250,
        exact_denominator: 1,
      },
      {
        user_id: 'u-omar',
        share_amount: 250,
        position: 3,
        custom_amount: null,
        exact_numerator: 250,
        exact_denominator: 1,
      },
      {
        user_id: 'u-manan',
        share_amount: 250,
        position: 4,
        custom_amount: null,
        exact_numerator: 250,
        exact_denominator: 1,
      },
    ],
    debts: [],
    ...overrides,
  };
}

describe('buildShareComparison', () => {
  it('builds old -> new rows for a custom proposal and matches computeSplit()', () => {
    const expense = makeExpense();
    const proposed: ExpenseSnapshot = {
      title: 'Dinner',
      category_id: null,
      expense_date: '2026-12-28',
      split: 'custom',
      subtotal: 1000,
      tax_amount: 0,
      service_charge: 0,
      tip_amount: 0,
      participants: ['u-ali', 'u-sara', 'u-omar', 'u-manan'],
      payers: [{ user_id: 'u-manan', amount: 1000 }],
      custom: { 'u-ali': 50, 'u-sara': 317, 'u-omar': 317, 'u-manan': 316 },
    };

    const cmp = buildShareComparison(expense, proposed);
    const direct = computeSplit(snapshotToSplitInput(proposed));

    expect(cmp).not.toBeNull();
    expect(cmp?.oldTotal).toBe(1000);
    expect(cmp?.newTotal).toBe(1000);
    expect(cmp?.rows).toEqual([
      { userId: 'u-ali', oldShare: 250, newShare: 50 },
      { userId: 'u-sara', oldShare: 250, newShare: 317 },
      { userId: 'u-omar', oldShare: 250, newShare: 317 },
      { userId: 'u-manan', oldShare: 250, newShare: 316 },
    ]);
    for (const s of direct.shares) {
      expect(cmp?.rows.find((r) => r.userId === s.userId)?.newShare).toBe(s.amount);
    }
  });

  it('handles equal bills with extras and removed participants', () => {
    const expense = makeExpense({
      subtotal: 900,
      tax_amount: 100,
      total_amount: 1000,
      payers: [{ user_id: 'u-manan', amount_paid: 1000, position: 1 }],
    });
    const proposed: ExpenseSnapshot = {
      title: 'Dinner',
      category_id: null,
      expense_date: '2026-12-28',
      split: 'equal',
      subtotal: 900,
      tax_amount: 100,
      service_charge: 0,
      tip_amount: 0,
      participants: ['u-sara', 'u-omar', 'u-manan'],
      payers: [{ user_id: 'u-manan', amount: 1000 }],
    };

    const cmp = buildShareComparison(expense, proposed);
    const direct = computeSplit(snapshotToSplitInput(proposed));

    expect(cmp?.rows.find((r) => r.userId === 'u-ali')).toEqual({
      userId: 'u-ali',
      oldShare: 250,
      newShare: null,
    });
    for (const s of direct.shares) {
      expect(cmp?.rows.find((r) => r.userId === s.userId)?.newShare).toBe(s.amount);
    }
  });

  it('handles by-item proposals and matches computeSplit()', () => {
    const expense = makeExpense({
      split: 'by_item',
      subtotal: 500,
      total_amount: 500,
      payers: [{ user_id: 'u-manan', amount_paid: 500, position: 1 }],
      shares: [
        {
          user_id: 'u-ali',
          share_amount: 200,
          position: 1,
          custom_amount: null,
          exact_numerator: 200,
          exact_denominator: 1,
        },
        {
          user_id: 'u-sara',
          share_amount: 300,
          position: 2,
          custom_amount: null,
          exact_numerator: 300,
          exact_denominator: 1,
        },
      ],
    });
    const proposed: ExpenseSnapshot = {
      title: 'Cafe',
      category_id: null,
      expense_date: '2026-12-28',
      split: 'by_item',
      subtotal: 500,
      tax_amount: 0,
      service_charge: 0,
      tip_amount: 0,
      participants: ['u-sara'],
      payers: [{ user_id: 'u-manan', amount: 500 }],
      items: [
        { name: 'Pizza', price: 400, sharers: ['u-sara'] },
        { name: 'Tea', price: 100, sharers: ['u-sara'] },
      ],
    };

    const cmp = buildShareComparison(expense, proposed);
    expect(cmp?.rows).toEqual([
      { userId: 'u-ali', oldShare: 200, newShare: null },
      { userId: 'u-sara', oldShare: 300, newShare: 500 },
    ]);
  });
});

describe('describeReviewRequest', () => {
  it('describes not_on_bill and wrong_share in plain words', () => {
    expect(
      describeReviewRequest(
        { review_type: 'not_on_bill', requested_by: 'u-ali', proposed: {} },
        'Ali',
      ),
    ).toBe("Ali says they aren't part of this bill");

    expect(
      describeReviewRequest(
        {
          review_type: 'wrong_share',
          requested_by: 'u-ali',
          proposed: {
            title: 'Dinner',
            category_id: null,
            expense_date: '2026-12-28',
            split: 'custom',
            subtotal: 1000,
            tax_amount: 0,
            service_charge: 0,
            tip_amount: 0,
            participants: ['u-ali', 'u-manan'],
            payers: [{ user_id: 'u-manan', amount: 1000 }],
            custom: { 'u-ali': 50, 'u-manan': 950 },
          },
        },
        'Ali',
      ),
    ).toBe('Ali says their share should be Rs 50');

    expect(
      describeReviewRequest({ review_type: null, requested_by: 'u-ali', proposed: {} }, 'Ali'),
    ).toBeNull();
  });
});
