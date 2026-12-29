import { describe, expect, it } from 'vitest';
import { computeSplit } from '@/lib/split';
import {
  isDraftDirty,
  memberHasSpecificData,
  newDraft,
  paidByLabel,
  sharedBySummary,
  stepProblem,
  toNewExpense,
  toSplitInput,
  validateDraft,
  type Draft,
} from './draft';

const members = ['ali', 'sara', 'omar'];
const filled = (change: Partial<Draft> = {}): Draft => ({
  ...newDraft('ali', members, '2026-12-10'),
  total: '8,000',
  title: 'Dinner at Savour',
  categoryId: 'food',
  ...change,
});

describe('Add expense steps', () => {
  it('details needs total, title, category and a past date', () => {
    expect(stepProblem('details', newDraft('ali', members))).toMatch(/total/);
    expect(stepProblem('details', filled({ total: '10.5' }))).toMatch(/whole rupees/);
    expect(stepProblem('details', filled({ title: ' ' }))).toMatch(/title/);
    expect(stepProblem('details', filled({ categoryId: null }))).toMatch(/category/);
    expect(stepProblem('details', filled({ date: '2999-01-01' }))).toMatch(/future/);
    expect(stepProblem('details', filled())).toBeNull();
  });

  it('a single funder pays the whole bill', () => {
    const d = filled();
    expect(stepProblem('paid', d)).toBeNull();
    expect(toSplitInput(d)?.payers).toEqual([{ userId: 'ali', amount: 8000 }]);
  });

  it('several funders must add up to the total', () => {
    const d = filled({
      payers: [
        { userId: 'ali', amount: '5,000' },
        { userId: 'sara', amount: '2,000' },
      ],
    });
    expect(stepProblem('paid', d)).toBe('Rs 1,000 still to assign.');
    d.payers[1] = { userId: 'sara', amount: '3000' };
    expect(stepProblem('paid', d)).toBeNull();
  });

  it('extras are optional and must leave a subtotal', () => {
    expect(stepProblem('extras', filled())).toBeNull();
    expect(stepProblem('extras', filled({ tax: '8000' }))).toMatch(/less than the total/);
    expect(stepProblem('extras', filled({ tip: 'abc' }))).toMatch(/whole rupees/);
  });

  it('equal split of the Figma example: Rs 8,000 with Rs 1,200 extras among 5', () => {
    const d = filled({
      participants: ['ali', 'sara', 'omar', 'zaid', 'anas'],
      tax: '800',
      service: '400',
    });
    expect(stepProblem('review', d)).toBeNull();
    const input = toSplitInput(d);
    if (!input) throw new Error('incomplete');
    const r = computeSplit(input);
    expect(r.shares.map((s) => s.amount)).toEqual([1600, 1600, 1600, 1600, 1600]);
    const e = toNewExpense(d, 'g1');
    expect(e).toMatchObject({
      subtotal: 6800,
      tax_amount: 800,
      service_charge: 400,
      tip_amount: 0,
    });
  });

  it('by item needs names and prices that add up to the subtotal', () => {
    const d = filled({
      total: '1000',
      mode: 'by_item',
      items: [
        { key: '1', name: 'Pizza', price: '600', everyone: true, sharers: [] },
        { key: '2', name: '', price: '300', everyone: false, sharers: ['sara'] },
      ],
    });
    expect(stepProblem('split', d)).toMatch(/name/);
    d.items = d.items.map((i) => (i.key === '2' ? { ...i, name: 'Drinks' } : i));
    expect(stepProblem('split', d)).toMatch(/add up/);
    d.items = d.items.map((i) => (i.key === '2' ? { ...i, price: '400' } : i));
    expect(stepProblem('split', d)).toBeNull();
    expect(toNewExpense(d, 'g1').items).toHaveLength(2);
  });

  it('by item: everyone, or only the people picked (5 friends, 3 cold drinks)', () => {
    const five = ['ali', 'sara', 'omar', 'zaid', 'bilal'];
    const d = filled({
      total: '5300',
      participants: five,
      mode: 'by_item',
      items: [
        { key: '1', name: 'Food', price: '5000', everyone: true, sharers: [] },
        { key: '2', name: 'Cold drinks', price: '300', everyone: false, sharers: [] },
      ],
    });
    expect(stepProblem('split', d)).toBe('Pick who shared Cold drinks.');
    d.items = d.items.map((i) => (i.key === '2' ? { ...i, sharers: ['zaid', 'ali', 'omar'] } : i));
    expect(stepProblem('split', d)).toBeNull();
    const items = toNewExpense(d, 'g1').items;
    expect(items?.[0]?.sharers).toEqual(five);
    expect(items?.[1]?.sharers).toEqual(['ali', 'omar', 'zaid']); // bill order
    // "Everyone" follows the bill's people; picks of someone no longer on the bill are dropped
    d.participants = ['ali', 'sara', 'omar', 'zaid'];
    const again = toNewExpense(d, 'g1').items;
    expect(again?.[0]?.sharers).toEqual(['ali', 'sara', 'omar', 'zaid']);
  });

  it('custom amounts treat empty as 0 and must add up', () => {
    const d = filled({ total: '1000', mode: 'custom', custom: { ali: '600', sara: '400' } });
    expect(stepProblem('split', d)).toBeNull();
    expect(toNewExpense(d, 'g1').custom).toEqual({ ali: 600, sara: 400, omar: 0 });
    d.custom.sara = '300';
    expect(stepProblem('split', d)).toMatch(/add up to the total/);
  });

  it('formats Paid by labels for You, one other, two people, and 3+ people', () => {
    const list = [
      { id: 'ali', name: 'Ali' },
      { id: 'sara', name: 'Sara' },
      { id: 'omar', name: 'Omar' },
    ];
    expect(paidByLabel([{ userId: 'ali' }], list, 'ali')).toBe('You');
    expect(paidByLabel([{ userId: 'sara' }], list, 'ali')).toBe('Sara');
    expect(paidByLabel([{ userId: 'ali' }, { userId: 'sara' }], list, 'ali')).toBe('You and Sara');
    expect(
      paidByLabel([{ userId: 'ali' }, { userId: 'sara' }, { userId: 'omar' }], list, 'ali'),
    ).toBe('3 people');
  });

  it('formats Shared by live line safely while typing, with exact or "about" rounding, and count-only for custom/by-item', () => {
    // Incomplete amount -> never throws, count only
    expect(sharedBySummary(newDraft('ali', members), 3)).toBe('Everyone (3)');
    // Exact equal split: Rs 900 / 3 = Rs 300 each
    expect(sharedBySummary(filled({ total: '900' }), 3)).toBe('Everyone (3) · Rs 300 each');
    // Unequal rounding: Rs 1,000 / 3 -> shares 332, 334, 334 -> most people pay 334 -> "about Rs 334 each"
    expect(sharedBySummary(filled({ total: '1000' }), 3)).toBe('Everyone (3) · about Rs 334 each');
    // Subset of members
    expect(sharedBySummary(filled({ total: '1000', participants: ['ali', 'sara'] }), 3)).toBe(
      '2 of 3 people · Rs 500 each',
    );
    // Custom / By item -> count only
    expect(sharedBySummary(filled({ total: '1000', mode: 'custom' }), 3)).toBe('Everyone (3)');
    expect(sharedBySummary(filled({ total: '1000', mode: 'by_item' }), 3)).toBe('Everyone (3)');
  });

  it('validates empty Shared by as "Choose at least one person" and checks memberHasSpecificData / isDraftDirty', () => {
    const base = newDraft('ali', members, '2026-12-10');
    expect(isDraftDirty(base, base)).toBe(false);
    expect(isDraftDirty({ ...base, title: 'Tea' }, base)).toBe(true);

    const noPeople = filled({ participants: [] });
    expect(validateDraft(noPeople).participants).toBe('Choose at least one person');

    const withCustom = filled({ mode: 'custom', custom: { sara: '400' } });
    expect(memberHasSpecificData(withCustom, 'sara')).toBe(true);
    expect(memberHasSpecificData(withCustom, 'omar')).toBe(false);
  });

  it('"Tax and service" item shared by everyone gives the exact same shares as the old extras fields', () => {
    const oldBill = filled({
      total: '1000',
      participants: ['ali', 'sara', 'omar'],
      mode: 'by_item',
      tax: '100',
      service: '50',
      items: [
        { key: '1', name: 'Pizza', price: '600', everyone: false, sharers: ['ali', 'sara'] },
        { key: '2', name: 'Burger', price: '250', everyone: false, sharers: ['omar'] },
      ],
    });
    const newBill = filled({
      total: '1000',
      participants: ['ali', 'sara', 'omar'],
      mode: 'by_item',
      tax: '',
      service: '',
      items: [
        { key: '1', name: 'Pizza', price: '600', everyone: false, sharers: ['ali', 'sara'] },
        { key: '2', name: 'Burger', price: '250', everyone: false, sharers: ['omar'] },
        { key: '3', name: 'Tax and service', price: '150', everyone: true, sharers: [] },
      ],
    });
    const oldInput = toSplitInput(oldBill);
    const newInput = toSplitInput(newBill);
    expect(oldInput).not.toBeNull();
    expect(newInput).not.toBeNull();
    if (oldInput && newInput) {
      expect(computeSplit(newInput).shares.map((s) => s.amount)).toEqual(
        computeSplit(oldInput).shares.map((s) => s.amount),
      );
    }
  });
});
