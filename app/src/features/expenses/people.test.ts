import { describe, expect, it } from 'vitest';
import type { Group } from '@/features/groups/types';
import { myPosition, nameIn } from './people';
import type { Expense } from './types';

const member = (user_id: string, full_name: string, status: 'active' | 'left' = 'active') => ({
  user_id,
  role: 'member' as const,
  status,
  joined_at: '2026-12-01T00:00:00Z',
  profile: { full_name, phone: null },
});
const group = {
  everyone: [member('ali', 'Ali'), member('zoe', 'Zoe', 'left')],
} as unknown as Group;

const bill = (change: Partial<Expense>): Expense =>
  ({ shares: [], debts: [], payers: [], ...change }) as unknown as Expense;

describe('names', () => {
  it('uses You for me and keeps people who left', () => {
    expect(nameIn(group, 'ali', 'ali')).toBe('You');
    expect(nameIn(group, 'ali', 'zoe')).toBe('Zoe');
    expect(nameIn(group, 'ali', 'nobody')).toBe('Former member');
  });
});

describe('my position on a bill (always in words)', () => {
  it('owed, owe, share only, not in it', () => {
    const debts = [
      { debtor_id: 'sara', creditor_id: 'ali', amount: 334 },
      { debtor_id: 'omar', creditor_id: 'ali', amount: 334 },
    ];
    expect(myPosition(bill({ debts }), 'ali').text).toBe('You are owed Rs 668');
    expect(myPosition(bill({ debts }), 'sara')).toEqual({ text: 'You owe Rs 334', tone: 'owe' });
    const shares = [{ user_id: 'ali', share_amount: 500 }] as Expense['shares'];
    expect(myPosition(bill({ shares }), 'ali').text).toBe('Your share Rs 500');
    expect(myPosition(bill({}), 'ali').text).toBe("You're not in this bill");
  });
});
