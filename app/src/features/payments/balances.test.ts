import { describe, expect, it } from 'vitest';
import { maxPayable, myLines, myStatus, owedBetween, waitingTo } from './balances';
import type { PairBalance, Payment } from './types';

const pair = (user_a: string, user_b: string, a_owes_b: number): PairBalance => ({
  group_id: 'g',
  user_a,
  user_b,
  a_owes_b,
});
const payment = (change: Partial<Payment>): Payment => ({
  id: 'p',
  group_id: 'g',
  payer_id: 'b',
  receiver_id: 'a',
  amount: 100,
  from_method: null,
  to_method: null,
  note: null,
  status: 'pending',
  reject_reason: null,
  settlement_id: null,
  created_at: '2026-12-13T10:00:00Z',
  responded_at: null,
  ...change,
});

// a < b < c < d (pairs are stored with user_a < user_b)
const pairs = [pair('a', 'b', -300), pair('a', 'c', -500), pair('b', 'c', 200), pair('c', 'd', 0)];

describe('balances', () => {
  it('reads a pair from either side', () => {
    expect(owedBetween(pairs, 'b', 'a')).toBe(300);
    expect(owedBetween(pairs, 'a', 'b')).toBe(-300);
    expect(owedBetween(pairs, 'a', 'd')).toBe(0);
  });

  it('splits my pairs into owe and owed, leaving out zero', () => {
    expect(myLines(pairs, 'c')).toEqual({
      owe: [{ userId: 'a', amount: 500 }],
      owed: [{ userId: 'b', amount: 200 }],
    });
    expect(myLines(pairs, 'd')).toEqual({ owe: [], owed: [] });
  });

  it('limits I paid to what is owed minus waiting payments', () => {
    const list = [
      payment({ amount: 100 }),
      payment({ amount: 50, status: 'confirmed' }),
      payment({ amount: 70, receiver_id: 'c' }),
    ];
    expect(waitingTo(list, 'b', 'a')).toBe(100);
    expect(maxPayable(300, 100)).toBe(200);
    expect(maxPayable(100, 100)).toBe(0);
    expect(maxPayable(50, 100)).toBe(0);
  });
});

describe('status chips', () => {
  it('my status: waiting, owe, owed, settled', () => {
    expect(myStatus(pairs, [payment({})], 'b')).toEqual({ kind: 'waiting', amount: 500 });
    expect(myStatus(pairs, [payment({})], 'a')).toEqual({ kind: 'waiting', amount: 800 });
    expect(myStatus(pairs, [], 'c')).toEqual({ kind: 'owe', amount: 500 });
    expect(myStatus(pairs, [payment({ status: 'rejected' })], 'a')).toEqual({
      kind: 'owed',
      amount: 800,
    });
    expect(myStatus(pairs, [], 'd')).toEqual({ kind: 'settled', amount: 0 });
  });
});
