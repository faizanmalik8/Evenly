import type { MonthKey, SpendingRow } from './types';

/** Pure helpers for My Spending. Money is whole rupees; sums are integer additions. */

export function monthOf(date: string): MonthKey {
  return date.slice(0, 7);
}

export function currentMonth(now = new Date()): MonthKey {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function addMonths(key: MonthKey, n: number): MonthKey {
  const [y, m] = key.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + n;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** The n months ending at `end`, oldest first. */
export function lastMonths(end: MonthKey, n: number): MonthKey[] {
  return Array.from({ length: n }, (_, i) => addMonths(end, i - (n - 1)));
}

/** First and last day of the months from `first` to `last`, for the database query. */
export function dateRange(first: MonthKey, last: MonthKey): { from: string; to: string } {
  const [y, m] = last.split('-').map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${first}-01`, to: `${last}-${String(lastDay).padStart(2, '0')}` };
}

const monthName = (key: MonthKey, style: 'long' | 'short') => {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return new Intl.DateTimeFormat('en-GB', { month: style, timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, 1)))
    .replace(/Sept/, 'Sep');
};

/** "December 2026". */
export function monthLabel(key: MonthKey): string {
  return `${monthName(key, 'long')} ${key.slice(0, 4)}`;
}

/** "Dec". */
export function shortMonth(key: MonthKey): string {
  return monthName(key, 'short');
}

/** "December". */
export function longMonth(key: MonthKey): string {
  return monthName(key, 'long');
}

export function inMonth(rows: SpendingRow[], key: MonthKey): SpendingRow[] {
  return rows.filter((r) => monthOf(r.expense_date) === key);
}

export function total(rows: SpendingRow[]): number {
  return rows.reduce((s, r) => s + r.share_amount, 0);
}

export function totalsByMonth(rows: SpendingRow[], months: MonthKey[]): number[] {
  return months.map((m) => total(inMonth(rows, m)));
}

export type CategoryTotal = {
  /** Category id, or 'none' for bills without one. */
  key: string;
  name: string;
  icon: string | null;
  total: number;
  count: number;
};

/** Spending by category, biggest first (ties by name). */
export function byCategory(rows: SpendingRow[]): CategoryTotal[] {
  const map = new Map<string, CategoryTotal>();
  for (const r of rows) {
    const key = r.category_id ?? 'none';
    const entry = map.get(key) ?? {
      key,
      name: r.category_name ?? 'No category',
      icon: r.category_icon,
      total: 0,
      count: 0,
    };
    entry.total += r.share_amount;
    entry.count += 1;
    map.set(key, entry);
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

/** "12% less than last month", with the direction as a word (never colour alone). */
export function comparison(
  thisMonth: number,
  lastMonth: number,
): { text: string; direction: 'less' | 'more' | 'same' } | null {
  if (lastMonth === 0) {
    return thisMonth === 0 ? null : { text: 'Nothing spent last month', direction: 'more' };
  }
  if (thisMonth === lastMonth) return { text: 'Same as last month', direction: 'same' };
  const diff = Math.abs(thisMonth - lastMonth);
  // whole percent, rounded half up, using integers only
  const pct = Math.floor((diff * 200 + lastMonth) / (2 * lastMonth));
  const word = thisMonth < lastMonth ? 'less' : 'more';
  return {
    text: pct === 0 ? `A little ${word} than last month` : `${pct}% ${word} than last month`,
    direction: word,
  };
}
