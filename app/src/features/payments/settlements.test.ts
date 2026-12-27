import { describe, expect, it } from 'vitest';
import {
  allPersonTotals,
  groupHasPendingSettlement,
  openGroupCountWith,
  personTotal,
  settlementSummary,
  type GroupRef,
} from './settlements';
import type { PairBalance, Payment, Settlement } from './types';

const ME = 'u-me';
const BILAL = 'u-bilal';
const FAIZAN = 'u-faizan';

const groups: GroupRef[] = [
  { id: 'g-dinner', name: 'Dinner', status: 'active' },
  { id: 'g-murree', name: 'Murree', status: 'active' },
  { id: 'g-old', name: 'Old Trip', status: 'archived' },
];

const pair = (group_id: string, user_a: string, user_b: string, a_owes_b: number): PairBalance => ({
  group_id,
  user_a,
  user_b,
  a_owes_b,
});

const settlement = (overrides: Partial<Settlement> = {}): Settlement => ({
  id: 's-1',
  payer_id: BILAL,
  receiver_id: ME,
  payer_name: 'Bilal',
  receiver_name: 'Manan',
  amount: 300,
  from_method: null,
  to_method: null,
  note: null,
  status: 'pending',
  reject_reason: null,
  created_at: '2026-12-28T10:00:00Z',
  responded_at: null,
  lines: [
    {
      group_id: 'g-dinner',
      group_name: 'Dinner',
      debtor_id: BILAL,
      creditor_id: ME,
      amount: 500,
    },
    {
      group_id: 'g-murree',
      group_name: 'Murree',
      debtor_id: ME,
      creditor_id: BILAL,
      amount: 200,
    },
  ],
  ...overrides,
});

const payment = (overrides: Partial<Payment> = {}): Payment => ({
  id: 'p-1',
  group_id: 'g-dinner',
  payer_id: BILAL,
  receiver_id: ME,
  amount: 200,
  from_method: null,
  to_method: null,
  note: null,
  status: 'pending',
  reject_reason: null,
  settlement_id: null,
  created_at: '2026-12-28T10:00:00Z',
  responded_at: null,
  ...overrides,
});

describe('personTotal', () => {
  it('calculates one group where I owe them', () => {
    // user_a = BILAL < ME; a_owes_b = -500 means ME owes BILAL 500
    const pairs = [pair('g-dinner', BILAL, ME, -500)];
    const t = personTotal(pairs, groups, [], [], ME, BILAL);
    expect(t.iOweTotal).toBe(500);
    expect(t.theyOweTotal).toBe(0);
    expect(t.subtracted).toBe(0);
    expect(t.net).toBe(500);
    expect(t.finalAmount).toBe(500);
    expect(t.status).toEqual({ kind: 'owe', amount: 500 });
    expect(t.lines).toEqual([
      { groupId: 'g-dinner', groupName: 'Dinner', direction: 'owe', amount: 500 },
    ]);
  });

  it('subtracts across several groups in both directions (Rs 500 vs Rs 200 = Rs 300)', () => {
    const pairs = [
      pair('g-dinner', BILAL, ME, 500), // Bilal owes me 500
      pair('g-murree', BILAL, ME, -200), // I owe Bilal 200
    ];
    const t = personTotal(pairs, groups, [], [], ME, BILAL);
    expect(t.iOweTotal).toBe(200);
    expect(t.theyOweTotal).toBe(500);
    expect(t.subtracted).toBe(200);
    expect(t.net).toBe(-300);
    expect(t.finalAmount).toBe(300);
    expect(t.status).toEqual({ kind: 'owed', amount: 300 });
    expect(t.lines).toEqual([
      { groupId: 'g-dinner', groupName: 'Dinner', direction: 'owed', amount: 500 },
      { groupId: 'g-murree', groupName: 'Murree', direction: 'owe', amount: 200 },
    ]);
  });

  it('returns even when groups cancel out to Rs 0', () => {
    const pairs = [pair('g-dinner', BILAL, ME, 400), pair('g-murree', BILAL, ME, -400)];
    const t = personTotal(pairs, groups, [], [], ME, BILAL);
    expect(t.net).toBe(0);
    expect(t.subtracted).toBe(400);
    expect(t.lines).toHaveLength(2);
    expect(t.status).toEqual({ kind: 'even', amount: 0 });
  });

  it('never includes a third person’s balance or archived groups', () => {
    const pairs = [
      pair('g-dinner', BILAL, ME, 500),
      pair('g-dinner', BILAL, FAIZAN, 900), // third party pair
      pair('g-dinner', FAIZAN, ME, -700), // my balance with Faizan, not Bilal
      pair('g-old', BILAL, ME, 1000), // archived group
    ];
    const t = personTotal(pairs, groups, [], [], ME, BILAL);
    expect(t.theyOweTotal).toBe(500);
    expect(t.iOweTotal).toBe(0);
    expect(t.finalAmount).toBe(500);
    expect(t.lines).toHaveLength(1);
  });

  it('returns settled for myself (other === me)', () => {
    const pairs = [pair('g-dinner', BILAL, ME, 500)];
    const t = personTotal(pairs, groups, [], [], ME, ME);
    expect(t.status).toEqual({ kind: 'settled', amount: 0 });
    expect(t.lines).toEqual([]);
  });

  it('marks waiting when a total settlement or group payment is pending', () => {
    const pairs = [pair('g-dinner', BILAL, ME, 500)];
    const withSettlement = personTotal(pairs, groups, [settlement()], [], ME, BILAL);
    expect(withSettlement.status).toEqual({ kind: 'waiting', amount: 300 });
    expect(withSettlement.pendingSettlement?.id).toBe('s-1');

    const withGroupPay = personTotal(pairs, groups, [], [payment()], ME, BILAL);
    expect(withGroupPay.status).toEqual({ kind: 'waiting', amount: 500 });
    expect(withGroupPay.hasPendingGroupPayment).toBe(true);
  });
});

describe('allPersonTotals', () => {
  it('computes per-person open/settled lists and overall Home totals via myLines', () => {
    const pairs = [
      pair('g-dinner', BILAL, ME, 500), // Bilal owes me 500
      pair('g-murree', BILAL, ME, -200), // I owe Bilal 200 -> net Bilal owes me 300
      pair('g-dinner', FAIZAN, ME, -150), // I owe Faizan 150
      pair('g-dinner', BILAL, FAIZAN, 999), // third-party pair ignored
    ];
    const pastWithOldFriend = settlement({
      id: 's-old',
      payer_id: 'u-sara',
      receiver_id: ME,
      status: 'confirmed',
    });

    const res = allPersonTotals(pairs, groups, [pastWithOldFriend], [], ME);
    expect(res.youOwe).toBe(150);
    expect(res.youAreOwed).toBe(300);
    expect(res.open.map((p) => p.userId)).toEqual([FAIZAN, BILAL]);
    expect(res.settled.map((p) => p.userId)).toEqual(['u-sara']);
  });
});

describe('helpers', () => {
  it('detects whether a group is included in a pending settlement', () => {
    expect(groupHasPendingSettlement([settlement()], 'g-dinner')).toBe(true);
    expect(groupHasPendingSettlement([settlement()], 'g-old')).toBe(false);
    expect(groupHasPendingSettlement([settlement({ status: 'confirmed' })], 'g-dinner')).toBe(
      false,
    );
  });

  it('counts open active groups with another person', () => {
    const pairs = [
      pair('g-dinner', BILAL, ME, 500),
      pair('g-murree', BILAL, ME, -200),
      pair('g-old', BILAL, ME, 100),
    ];
    expect(openGroupCountWith(pairs, groups, ME, BILAL)).toBe(2);
    expect(openGroupCountWith(pairs, groups, ME, FAIZAN)).toBe(0);
  });

  it('summarises saved settlement lines from my perspective', () => {
    expect(settlementSummary(settlement(), ME)).toEqual({
      iOweTotal: 200,
      theyOweTotal: 500,
      subtracted: 200,
    });
  });
});
