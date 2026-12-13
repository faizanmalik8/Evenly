import { describe, expect, it } from 'vitest';
import { formatDate } from './dates';

describe('formatDate', () => {
  it('shows a calendar date as written', () =>
    expect(formatDate('2026-12-10')).toBe('10 Dec 2026'));
  it('shows September as Sep', () => expect(formatDate('2026-09-01')).toBe('01 Sep 2026'));
  it('returns empty text for nonsense', () => expect(formatDate('soon')).toBe(''));
});

describe('formatDateTime', () => {
  it('shows day, month and time', async () => {
    const { formatDateTime } = await import('./dates');
    expect(formatDateTime(new Date(2026, 11, 10, 21, 45))).toBe('10 Dec, 9:45 PM');
  });
});
