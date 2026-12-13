import { describe, expect, it } from 'vitest';
import { buildDebts, computeSplit, formatExact, splitProblems, type SplitInput } from './split';

const amounts = (r: ReturnType<typeof computeSplit>) =>
  Object.fromEntries(r.shares.map((s) => [s.userId, s.amount]));
const debtList = (r: ReturnType<typeof computeSplit>) =>
  r.debts.map((d) => `${d.debtorId}->${d.creditorId}:${d.amount}`).sort();

const equal = (subtotal: number, participants: string[], payers: [string, number][], extras = 0) =>
  computeSplit({
    mode: 'equal',
    subtotal,
    extras,
    participants,
    payers: payers.map(([userId, amount]) => ({ userId, amount })),
  });

describe('equal split', () => {
  it('splits an even bill exactly', () => {
    const r = equal(900, ['ali', 'sara', 'omar'], [['ali', 900]]);
    expect(amounts(r)).toEqual({ ali: 300, sara: 300, omar: 300 });
    expect(r.extraToFunders).toBe(0);
    expect(debtList(r)).toEqual(['omar->ali:300', 'sara->ali:300']);
  });

  it('rounds people who owe up; the funder absorbs (NOTES example)', () => {
    const r = equal(1000, ['ali', 'sara', 'omar'], [['ali', 1000]]);
    expect(amounts(r)).toEqual({ ali: 332, sara: 334, omar: 334 });
    expect(r.sharesTotal).toBe(1000);
    const sara = r.shares.find((s) => s.userId === 'sara');
    expect(sara?.rounding).toBe('up');
    expect(sara && formatExact(sara.exactNumerator, sara.exactDenominator)).toBe('333.33');
    expect(r.shares.find((s) => s.userId === 'ali')?.rounding).toBe('down');
  });

  it('gives the funder the extra when they did not take part (user exception to rule H)', () => {
    const r = equal(1000, ['sara', 'omar', 'zain'], [['ali', 1000]]);
    expect(amounts(r)).toEqual({ sara: 334, omar: 334, zain: 334 });
    expect(r.sharesTotal).toBe(1002);
    expect(r.extraToFunders).toBe(2);
    expect(debtList(r)).toEqual(['omar->ali:334', 'sara->ali:334', 'zain->ali:334']);
  });

  it('handles many participants with a tiny bill', () => {
    const people = Array.from({ length: 12 }, (_, i) => `p${i}`);
    const r = equal(7, people, [['p0', 7]]);
    // 11 people owe 7/12 each -> Rs 1 each = 11 > 7, so the funder pays 0 and gets Rs 4 extra.
    expect(r.shares.filter((s) => s.userId !== 'p0').every((s) => s.amount === 1)).toBe(true);
    expect(amounts(r).p0).toBe(0);
    expect(r.extraToFunders).toBe(4);
  });

  it('two funders who both took part share what is left', () => {
    // 1000 / 4 = 250 each, exact: no rounding.
    const r = equal(
      1000,
      ['ali', 'sara', 'omar', 'zain'],
      [
        ['ali', 600],
        ['sara', 400],
      ],
    );
    expect(amounts(r)).toEqual({ ali: 250, sara: 250, omar: 250, zain: 250 });
    expect(debtList(r)).toEqual([
      'omar->ali:175',
      'omar->sara:75',
      'zain->ali:175',
      'zain->sara:75',
    ]);
  });

  it('two funders, odd total: leftover rupee to the one who paid most', () => {
    // 1001 / 4 = 250.25. omar and zain owe 251 each = 502; ali + sara share 499 by exact share
    // (equal weights): 249 + 249 + 1 leftover -> ali paid more.
    const r = equal(
      1001,
      ['ali', 'sara', 'omar', 'zain'],
      [
        ['sara', 401],
        ['ali', 600],
      ],
    );
    expect(amounts(r)).toEqual({ ali: 250, sara: 249, omar: 251, zain: 251 });
    expect(r.sharesTotal).toBe(1001);
  });

  it('splits tax, service charge and tip equally and rounds once', () => {
    // 1000 subtotal + 100 tip among 3: exact 366.67 each -> sara/omar 367, ali 366.
    const r = equal(1000, ['ali', 'sara', 'omar'], [['ali', 1100]], 100);
    expect(amounts(r)).toEqual({ ali: 366, sara: 367, omar: 367 });
    expect(r.sharesTotal).toBe(1100);
  });
});

describe('split by item', () => {
  it('splits each item among its sharers and rounds the person total once', () => {
    // Pizza 500 shared by 3 (166.67 each), drinks 100 for sara only, tip 30 among 3.
    const r = computeSplit({
      mode: 'by_item',
      subtotal: 600,
      extras: 30,
      participants: ['ali', 'sara', 'omar'],
      payers: [{ userId: 'ali', amount: 630 }],
      items: [
        { price: 500, sharers: ['ali', 'sara', 'omar'] },
        { price: 100, sharers: ['sara'] },
      ],
    });
    // sara: 166.67 + 100 + 10 = 276.67 -> 277; omar: 176.67 -> 177; ali takes 630 - 454 = 176.
    expect(amounts(r)).toEqual({ ali: 176, sara: 277, omar: 177 });
    expect(r.sharesTotal).toBe(630);
  });

  it('does not pile up rounding across many items', () => {
    const items = Array.from({ length: 10 }, () => ({
      price: 10,
      sharers: ['ali', 'sara', 'omar'],
    }));
    const r = computeSplit({
      mode: 'by_item',
      subtotal: 100,
      extras: 0,
      participants: ['ali', 'sara', 'omar'],
      payers: [{ userId: 'ali', amount: 100 }],
      items,
    });
    // Exact 33.33 each -> 34 (not 10 x 4 = 40).
    expect(amounts(r)).toEqual({ ali: 32, sara: 34, omar: 34 });
  });

  it('a funder with a zero exact share still gets the leftover', () => {
    const r = computeSplit({
      mode: 'by_item',
      subtotal: 10,
      extras: 0,
      participants: ['ali', 'sara', 'omar'],
      payers: [{ userId: 'ali', amount: 10 }],
      items: [
        { price: 5, sharers: ['sara', 'omar', 'ali'] },
        { price: 5, sharers: ['sara', 'omar'] },
      ],
    });
    expect(r.sharesTotal).toBe(10);
    expect(amounts(r)).toEqual({ ali: 0, sara: 5, omar: 5 });
  });
});

describe('custom amounts', () => {
  it('uses the typed amounts and splits extras equally', () => {
    const r = computeSplit({
      mode: 'custom',
      subtotal: 1000,
      extras: 50,
      participants: ['ali', 'sara', 'omar'],
      payers: [{ userId: 'sara', amount: 1050 }],
      custom: { ali: 500, sara: 300, omar: 200 },
    });
    // extras 16.67 each: ali 516.67 -> 517, omar 216.67 -> 217, sara takes 1050 - 734 = 316.
    expect(amounts(r)).toEqual({ ali: 517, sara: 316, omar: 217 });
  });
});

describe('validation', () => {
  const base: SplitInput = {
    mode: 'equal',
    subtotal: 1000,
    extras: 0,
    participants: ['ali', 'sara'],
    payers: [{ userId: 'ali', amount: 1000 }],
  };
  it('accepts a valid bill', () => expect(splitProblems(base)).toEqual([]));
  it.each<[string, Partial<SplitInput>, RegExp]>([
    ['decimals', { subtotal: 10.5 }, /bill amount/],
    ['payers short', { payers: [{ userId: 'ali', amount: 900 }] }, /add up to the total/],
    ['no participants', { participants: [] }, /who took part/],
    [
      'too big',
      { subtotal: 20_000_000, payers: [{ userId: 'ali', amount: 20_000_000 }] },
      /at most/,
    ],
    ['custom off', { mode: 'custom', custom: { ali: 500, sara: 400 } }, /add up to the bill/],
    ['custom missing', { mode: 'custom', custom: { ali: 1000 } }, /each person/],
    [
      'items off',
      { mode: 'by_item', items: [{ price: 900, sharers: ['ali', 'sara'] }] },
      /Item prices/,
    ],
    [
      'item stranger',
      { mode: 'by_item', items: [{ price: 1000, sharers: ['zz'] }] },
      /people who took part/,
    ],
    [
      'person without item',
      { mode: 'by_item', items: [{ price: 1000, sharers: ['ali'] }] },
      /at least one item/,
    ],
  ])('rejects %s', (_, change, message) => {
    expect(splitProblems({ ...base, ...change }).join(' ')).toMatch(message);
    expect(() => computeSplit({ ...base, ...change })).toThrow();
  });
});

describe('debts', () => {
  it('a funder who paid less than their share owes the other funder', () => {
    const debts = buildDebts(
      [
        { userId: 'ali', amount: 500 },
        { userId: 'sara', amount: 500 },
      ],
      [
        { userId: 'ali', amount: 900 },
        { userId: 'sara', amount: 100 },
      ],
    );
    expect(debts).toEqual([{ debtorId: 'sara', creditorId: 'ali', amount: 400 }]);
  });
});

describe('invariants over many random bills', () => {
  // Small deterministic random generator so failures can be reproduced.
  let seed = 42;
  const rand = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };

  it('holds for 2,000 bills', () => {
    for (let t = 0; t < 2000; t++) {
      const people = Array.from({ length: 1 + rand(9) }, (_, i) => `u${i}`);
      const everyone = [...people, 'outsider'];
      const subtotal = 1 + rand(20000);
      const extras = rand(3) === 0 ? rand(500) : 0;
      const total = subtotal + extras;
      const payerCount = 1 + rand(Math.min(3, everyone.length));
      const payerIds = [...everyone].sort(() => rand(3) - 1).slice(0, payerCount);
      const payers = payerIds.map((userId) => ({ userId, amount: 0 }));
      let left = total;
      payers.forEach((p, i) => {
        const take =
          i === payers.length - 1 ? left : Math.min(left - (payers.length - 1 - i), 1 + rand(left));
        p.amount = take;
        left -= take;
      });
      if (payers.some((p) => p.amount <= 0)) continue;

      const mode = (['equal', 'by_item', 'custom'] as const)[rand(3)] ?? 'equal';
      const input: SplitInput = { mode, subtotal, extras, participants: people, payers };
      if (mode === 'by_item') {
        const items = people.map((u) => ({ price: 1, sharers: [u] }));
        let rest = subtotal - items.length;
        if (rest < 0) continue;
        for (let k = 0; k < 1 + rand(4); k++) {
          const price = k === 3 || rest === 0 ? rest : rand(rest + 1);
          if (price > 0)
            items.push({
              price,
              sharers: people
                .filter(() => rand(2) === 0)
                .concat(people.slice(0, 1))
                .filter((u, i, a) => a.indexOf(u) === i),
            });
          rest -= price;
        }
        const first = items[0];
        if (rest > 0 && first) first.price += rest;
        input.items = items;
      }
      if (mode === 'custom') {
        const custom: Record<string, number> = {};
        let rest = subtotal;
        people.forEach((u, i) => {
          const a = i === people.length - 1 ? rest : rand(rest + 1);
          custom[u] = a;
          rest -= a;
        });
        input.custom = custom;
      }

      expect(splitProblems(input)).toEqual([]);
      const r = computeSplit(input);
      const paid = new Map(payers.map((p) => [p.userId, p.amount]));
      const fundersTookPart = people.some((u) => paid.has(u));

      // Never less than the bill; equal to it whenever a funder took part and had room.
      expect(r.sharesTotal).toBeGreaterThanOrEqual(total);
      if (!fundersTookPart) expect(r.extraToFunders).toBeLessThan(people.length);
      for (const s of r.shares) {
        expect(s.amount).toBeGreaterThanOrEqual(0);
        const d = s.exactDenominator;
        const up = Number((s.exactNumerator + d - 1n) / d);
        // People who owe pay their exact share rounded up; funders never pay more than that.
        if (!paid.has(s.userId)) expect(s.amount).toBe(up);
        else expect(s.amount).toBeLessThanOrEqual(up);
      }
      // Each person who owes owes exactly (share - paid) in total.
      for (const s of r.shares) {
        const owes = s.amount - (paid.get(s.userId) ?? 0);
        const sum = r.debts
          .filter((d) => d.debtorId === s.userId)
          .reduce((a, d) => a + d.amount, 0);
        expect(sum).toBe(Math.max(owes, 0));
      }
      // Funders receive at least what they paid beyond their own share.
      const received = r.debts.reduce((a, d) => a + d.amount, 0);
      const credit = [...paid].reduce((a, [u, p]) => a + Math.max(p - (amounts(r)[u] ?? 0), 0), 0);
      expect(received).toBeGreaterThanOrEqual(credit);
      expect(received - credit).toBe(r.extraToFunders);
    }
  });
});

describe('formatExact', () => {
  it.each([
    [1000n, 3n, '333.33'],
    [2000n, 3n, '666.67'],
    [500n, 1n, '500'],
    [1234567n, 2n, '617,283.50'],
  ])('%s / %s', (n, d, text) => expect(formatExact(n, d)).toBe(text));
});
