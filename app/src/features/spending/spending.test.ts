import { describe, expect, it } from 'vitest';
import {
  addMonths,
  byCategory,
  comparison,
  currentMonth,
  dateRange,
  inMonth,
  lastMonths,
  monthLabel,
  shortMonth,
  total,
  totalsByMonth,
} from './spending';
import type { SpendingRow } from './types';

const row = (change: Partial<SpendingRow>): SpendingRow => ({
  expense_id: 'e',
  group_id: 'g',
  group_name: 'Murree Trip',
  title: 'Dinner',
  expense_date: '2026-12-10',
  category_id: 'food',
  category_name: 'Food',
  category_icon: 'food',
  share_amount: 1000,
  can_open: true,
  kind: 'group',
  note: null,
  group_deleted: false,
  ...change,
});

describe('months', () => {
  it('moves across years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-03', -14)).toBe('2025-01');
    expect(lastMonths('2026-02', 6)).toEqual([
      '2025-09',
      '2025-10',
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
  });
  it('gives the full date range, including leap years', () => {
    expect(dateRange('2025-09', '2026-02')).toEqual({ from: '2025-09-01', to: '2026-02-28' });
    expect(dateRange('2028-02', '2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(dateRange('2026-12', '2026-12').to).toBe('2026-12-31');
  });
  it('labels months', () => {
    expect(monthLabel('2026-12')).toBe('December 2026');
    expect(shortMonth('2026-09')).toBe('Sep');
    expect(currentMonth(new Date(2026, 11, 18))).toBe('2026-12');
  });
});

describe('totals', () => {
  const rows = [
    row({ share_amount: 1600 }),
    row({
      expense_date: '2026-12-01',
      category_id: 'hotel',
      category_name: 'Hotel',
      share_amount: 2400,
    }),
    row({ expense_date: '2026-11-30', share_amount: 999 }),
    row({ category_id: null, category_name: null, category_icon: null, share_amount: 1 }),
  ];
  it('adds up by month in whole rupees', () => {
    expect(total(inMonth(rows, '2026-12'))).toBe(4001);
    expect(totalsByMonth(rows, ['2026-10', '2026-11', '2026-12'])).toEqual([0, 999, 4001]);
  });
  it('groups by category, biggest first', () => {
    expect(byCategory(inMonth(rows, '2026-12')).map((c) => [c.name, c.total, c.count])).toEqual([
      ['Hotel', 2400, 1],
      ['Food', 1600, 1],
      ['No category', 1, 1],
    ]);
  });
});

describe('comparison', () => {
  it('says how this month compares, in words', () => {
    expect(comparison(18400, 20909)).toEqual({
      text: '12% less than last month',
      direction: 'less',
    });
    expect(comparison(1500, 1000)).toEqual({ text: '50% more than last month', direction: 'more' });
    expect(comparison(1005, 1000)?.text).toBe('1% more than last month'); // 0.5% rounds up
    expect(comparison(1004, 1000)?.text).toBe('A little more than last month');
    expect(comparison(1000, 1000)?.text).toBe('Same as last month');
    expect(comparison(0, 1000)?.text).toBe('100% less than last month');
    expect(comparison(500, 0)?.text).toBe('Nothing spent last month');
    expect(comparison(0, 0)).toBeNull();
  });
});
