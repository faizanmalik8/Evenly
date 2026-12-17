import { describe, expect, it } from 'vitest';
import { personalExpenseSchema } from './schema';

const base = { title: 'Groceries', amount: '1,200', categoryId: '', date: '2026-12-12', note: '' };

describe('personal expense form', () => {
  it('turns the typed amount into whole rupees and trims text', () => {
    const v = personalExpenseSchema.parse({ ...base, title: '  Groceries ', note: ' weekly ' });
    expect(v).toEqual({ ...base, amount: 1200, note: 'weekly' });
  });

  it.each([['0'], ['-5'], ['12.5'], ['abc'], [''], ['10000001']])('refuses amount %j', (amount) => {
    expect(personalExpenseSchema.safeParse({ ...base, amount }).success).toBe(false);
  });

  it('needs a title and a date', () => {
    expect(personalExpenseSchema.safeParse({ ...base, title: '  ' }).success).toBe(false);
    expect(personalExpenseSchema.safeParse({ ...base, date: '' }).success).toBe(false);
  });
});
