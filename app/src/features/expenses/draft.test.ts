import { describe, expect, it } from 'vitest';
import { computeSplit } from '@/lib/split';
import { newDraft, stepProblem, toNewExpense, toSplitInput, type Draft } from './draft';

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
    expect(stepProblem('split', d)).toMatch(/add up/);
  });
});
