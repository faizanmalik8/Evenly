import { describe, expect, it } from 'vitest';
import {
  maxPayable,
  memberNets,
  memberStatus,
  myLines,
  myStatus,
  owedBetween,
  totalPending,
  waitingTo,
} from './balances';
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

  it('member nets add up to zero', () => {
    const nets = memberNets(pairs);
    expect(Object.fromEntries(nets)).toEqual({ a: 800, b: -500, c: -300, d: 0 });
    expect([...nets.values()].reduce((s, n) => s + n, 0)).toBe(0);
  });

  it('total pending counts every open pair once', () => {
    expect(totalPending(pairs)).toBe(1000);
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

  it('member status on the Balances tab', () => {
    expect(memberStatus(-300, [payment({})], 'b')).toBe('waiting');
    expect(memberStatus(-300, [], 'b')).toBe('owes');
    expect(memberStatus(800, [], 'a')).toBe('owed');
    expect(memberStatus(0, [], 'd')).toBe('settled');
  });
});
