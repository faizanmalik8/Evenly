import { describe, expect, it } from 'vitest';
import { memberNets } from './balances';
import { currentPaymentCount, simplify, simplifyPairs } from './simplify';
import type { PairBalance } from './types';

const pair = (user_a: string, user_b: string, a_owes_b: number): PairBalance => ({
  group_id: 'g',
  user_a,
  user_b,
  a_owes_b,
});

/** Each person's net after applying the transfers must be zero. */
function settles(
  nets: Map<string, number>,
  transfers: { from: string; to: string; amount: number }[],
) {
  const left = new Map(nets);
  for (const t of transfers) {
    left.set(t.from, (left.get(t.from) ?? 0) + t.amount);
    left.set(t.to, (left.get(t.to) ?? 0) - t.amount);
  }
  return [...left.values()].every((v) => v === 0);
}

describe('simplify', () => {
  it('turns a chain into one payment', () => {
    // sara owes ali 2,000; ali owes omar 2,000 → sara pays omar
    const pairs = [pair('ali', 'sara', -2000), pair('ali', 'omar', 2000)];
    expect(currentPaymentCount(pairs)).toBe(2);
    expect(simplifyPairs(pairs)).toEqual([{ from: 'sara', to: 'omar', amount: 2000 }]);
  });

  it('pairs exact matches first', () => {
    const nets = new Map([
      ['a', -500],
      ['b', -300],
      ['c', 300],
      ['d', 500],
    ]);
    expect(simplify(nets)).toEqual([
      { from: 'a', to: 'd', amount: 500 },
      { from: 'b', to: 'c', amount: 300 },
    ]);
  });

  it('is empty when everyone is settled', () => {
    expect(simplify(new Map([['a', 0]]))).toEqual([]);
    expect(simplifyPairs([])).toEqual([]);
  });

  it('refuses balances that do not add up or are not whole rupees', () => {
    expect(() => simplify(new Map([['a', -1]]))).toThrow();
    expect(() =>
      simplify(
        new Map([
          ['a', -1.5],
          ['b', 1.5],
        ]),
      ),
    ).toThrow();
  });

  it('settles random groups with at most people − 1 payments', () => {
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    for (let round = 0; round < 1000; round++) {
      const people = Array.from(
        { length: 2 + rand(12) },
        (_, i) => `u${String(i).padStart(2, '0')}`,
      );
      const pairs: PairBalance[] = [];
      for (let i = 0; i < people.length; i++)
        for (let j = i + 1; j < people.length; j++)
          if (rand(3) === 0)
            pairs.push(pair(people[i] ?? '', people[j] ?? '', rand(20001) - 10000));
      const nets = memberNets(pairs);
      const out = simplifyPairs(pairs);
      expect(settles(nets, out)).toBe(true);
      expect(out.every((t) => t.amount > 0 && Number.isInteger(t.amount) && t.from !== t.to)).toBe(
        true,
      );
      const involved = [...nets.values()].filter((v) => v !== 0).length;
      expect(out.length).toBeLessThanOrEqual(Math.max(involved - 1, 0));
    }
  });
});
