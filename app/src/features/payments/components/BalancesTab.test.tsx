import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Group } from '@/features/groups/types';
import { displayName, sameNameKeys } from '@/features/people/people';
import type { Person } from '@/features/people/types';
import type { GroupSummary, PairBalance, Payment, Settlement } from '../types';
import { BalancesTab } from './BalancesTab';

let pairs: PairBalance[] = [];
let allPairs: PairBalance[] = [];
let payments: Payment[] = [];
let settlements: Settlement[] = [];
let myGroups: Group[] = [];
let myPeople: Person[] = [];
let currentMe = 'sara';
let summary: GroupSummary = { total_pending: 0, open_pairs: 0, step_count: 0, my_steps: [] };
const respond = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null };
const cancel = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null };
const ok = (data: unknown) => ({ status: 'success', data, isPending: false, isError: false });
vi.mock('../hooks', () => ({
  useGroupBalances: () => ok(pairs),
  useGroupPayments: () => ok(payments),
  useGroupSummary: () => ok(summary),
  useMyOverview: () => ({
    balances: ok(allPairs),
    waiting: ok([]),
    settlements: ok(settlements),
  }),
  useRespondPayment: () => respond,
  useCancelPayment: () => cancel,
}));

vi.mock('@/features/groups/hooks', () => ({
  useMyGroups: () => ok(myGroups),
}));

vi.mock('@/features/people/hooks', () => ({
  useDisplayName: () => {
    const sameNames = sameNameKeys(myPeople);
    return {
      people: myPeople,
      sameNames,
      format: (personId: string, fallback: string) =>
        displayName(personId, fallback, myPeople, currentMe, sameNames),
    };
  },
}));

vi.mock('@/features/profile/hooks', () => ({
  usePaymentMethods: () =>
    ok([{ id: 'm1', title: 'Meezan', account_holder: 'Ali Khan', account_number: '0281' }]),
}));

const member = (user_id: string, full_name: string, phone: string | null = null) => ({
  user_id,
  role: 'member',
  status: 'active',
  joined_at: '2026-12-01T00:00:00Z',
  profile: { full_name, phone },
});
const people = [
  member('ali', 'Ali'),
  member('sara', 'Sara', '+923001234567'),
  member('zaid', 'Zaid'),
];
const group = {
  id: 'g1',
  name: 'Murree Trip',
  status: 'active',
  members: people,
  everyone: people,
} as unknown as Group;

const payment = (change: Partial<Payment>): Payment => ({
  id: 'p1',
  group_id: 'g1',
  payer_id: 'sara',
  receiver_id: 'ali',
  amount: 1000,
  from_method: 'My JazzCash · 0300',
  to_method: 'Meezan · 0281',
  note: 'ref 42',
  status: 'pending',
  reject_reason: null,
  settlement_id: null,
  created_at: '2026-12-13T10:00:00Z',
  responded_at: null,
  ...change,
});

const renderAs = (me: string) => {
  currentMe = me;
  return render(
    <MemoryRouter>
      <BalancesTab group={group} me={me} />
    </MemoryRouter>,
  );
};

describe('Balances tab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // sara owes ali 1,600; zaid owes ali 400 (ids sort: ali < sara < zaid)
    pairs = [
      { group_id: 'g1', user_a: 'ali', user_b: 'sara', a_owes_b: -1600 },
      { group_id: 'g1', user_a: 'ali', user_b: 'zaid', a_owes_b: -400 },
    ];
    allPairs = pairs;
    payments = [];
    settlements = [];
    myGroups = [group];
    myPeople = [];
    summary = { total_pending: 2000, open_pairs: 2, step_count: 2, my_steps: [] };
  });

  it('shows what I owe with a Pay link', () => {
    renderAs('sara');
    expect(screen.getByText('You owe Rs 1,600')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pay' })).toHaveAttribute('href', '/groups/g1/pay/ali');
  });

  it('shows a waiting payment, and the payer can cancel it', async () => {
    payments = [payment({})];
    renderAs('sara');
    expect(screen.getByText('Rs 1,000 sent, waiting for Ali')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel this payment' }));
    expect(cancel.mutate).toHaveBeenCalledWith('p1');
  });

  it('the funder confirms, or must give a reason to reject', async () => {
    payments = [payment({})];
    renderAs('ali');
    const card = screen.getByRole('region', { name: 'Payments to confirm' });
    expect(within(card).getByText('Sara says they paid you Rs 1,000')).toBeInTheDocument();
    expect(within(card).getByText('My JazzCash · 0300')).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Confirm' }));
    expect(respond.mutate).toHaveBeenCalledWith({ paymentId: 'p1', confirm: true });

    await userEvent.click(within(card).getByRole('button', { name: 'Reject' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reject payment' }));
    expect(screen.getByText('Say why, so they know what to fix')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Reason'), 'Not received');
    await userEvent.click(screen.getByRole('button', { name: 'Reject payment' }));
    expect(respond.mutate).toHaveBeenLastCalledWith(
      { paymentId: 'p1', confirm: false, reason: 'Not received' },
      expect.anything(),
    );
  });

  it("never shows other people's totals (no Everyone list)", () => {
    renderAs('sara');
    expect(screen.queryByRole('region', { name: 'Everyone' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Zaid/)).not.toBeInTheDocument();
  });

  it('the funder sees everyone who owes them', () => {
    renderAs('ali');
    const owed = screen.getByRole('region', { name: 'Owed to you' });
    expect(within(owed).getByText('Owes you Rs 1,600')).toBeInTheDocument();
    expect(within(owed).getByText('Owes you Rs 400')).toBeInTheDocument();
  });

  it('shows the payment result, with the reason when rejected', () => {
    payments = [
      payment({ id: 'p2', status: 'confirmed' }),
      payment({ id: 'p3', status: 'rejected', reject_reason: 'Wrong amount' }),
    ];
    renderAs('sara');
    expect(screen.getByText('Payment accepted')).toBeInTheDocument();
    expect(screen.getByText('Reason: Wrong amount')).toBeInTheDocument();
  });

  it('Simplify shows only my steps of the fewest payments', async () => {
    // the server says: 2 payments today, 1 would do; my step is to pay zaid 2,000
    summary = {
      total_pending: 4000,
      open_pairs: 2,
      step_count: 1,
      my_steps: [{ from: 'sara', to: 'zaid', amount: 2000 }],
    };
    renderAs('sara');
    await userEvent.click(
      screen.getByRole('button', { name: 'Simplify: see the fewest payments' }),
    );
    const sheet = screen.getByRole('dialog', { name: 'Simplify payments' });
    expect(within(sheet).getByText(/2 payments settle the group today/)).toBeInTheDocument();
    expect(within(sheet).getByText('Rs 2,000')).toBeInTheDocument();
    expect(within(sheet).getByText(/You pay/)).toBeInTheDocument();
    expect(within(sheet).getByText('Zaid')).toBeInTheDocument();
    expect(within(sheet).getByText(/preview only/)).toBeInTheDocument();
  });

  it('reminds a person on WhatsApp with the amount and my account', () => {
    renderAs('ali');
    const link = screen.getByRole('link', { name: 'Remind Sara on WhatsApp' });
    const href = link.getAttribute('href') ?? '';
    expect(href.startsWith('https://wa.me/923001234567?text=')).toBe(true);
    const text = decodeURIComponent(href.split('?text=')[1] ?? '');
    expect(text).toContain('Hi Sara, a reminder from Evenly: you owe me Rs 1,600 in Murree Trip.');
    expect(text).toContain('Meezan · Ali Khan · 0281');
    expect(
      screen.getByRole('link', { name: 'Remind Zaid on WhatsApp' }).getAttribute('href'),
    ).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });

  it('replaces Pay with Waiting in total view when a total settlement is pending', () => {
    settlements = [
      {
        id: 's1',
        payer_id: 'sara',
        receiver_id: 'ali',
        payer_name: 'Sara',
        receiver_name: 'Ali',
        amount: 1600,
        from_method: null,
        to_method: null,
        note: null,
        status: 'pending',
        reject_reason: null,
        created_at: '2026-12-28T10:00:00Z',
        responded_at: null,
        lines: [],
      },
    ];
    renderAs('sara');
    expect(screen.queryByRole('link', { name: 'Pay' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Waiting in total view' })).toHaveAttribute(
      'href',
      '/people/ali',
    );
  });

  it('shows See total when sharing more than one open group and formats total settlement rows', () => {
    const g2 = { ...group, id: 'g2', name: 'Dinner' } as unknown as Group;
    myGroups = [group, g2];
    allPairs = [...pairs, { group_id: 'g2', user_a: 'ali', user_b: 'sara', a_owes_b: 400 }];
    payments = [payment({ id: 'p-tot', status: 'confirmed', settlement_id: 's1' })];

    renderAs('sara');
    expect(screen.getByRole('link', { name: 'See total' })).toHaveAttribute('href', '/people/ali');
    expect(screen.getByText('Settled in total with Ali')).toBeInTheDocument();
    expect(screen.queryByText(/paid Ali Rs 1,000/)).not.toBeInTheDocument();
  });

  it('shows nickname and real name on waiting confirmation, and never puts nickname in WhatsApp reminder', () => {
    myPeople = [
      {
        person_id: 'sara',
        full_name: 'Sara',
        phone: '+923001234567',
        is_favorite: true,
        nickname: 'Sara Office',
        last_together_at: '2026-12-28T10:00:00Z',
        shares_group: true,
      },
    ];
    payments = [payment({})];
    renderAs('ali');

    // Payments to confirm shows BOTH nickname and real name
    const card = screen.getByRole('region', { name: 'Payments to confirm' });
    expect(
      within(card).getByText('Sara Office (Sara) says they paid you Rs 1,000'),
    ).toBeInTheDocument();

    // Owed to you shows nickname on screen, but WhatsApp link uses real name only
    const owed = screen.getByRole('region', { name: 'Owed to you' });
    expect(within(owed).getByText('Sara Office')).toBeInTheDocument();
    const link = within(owed).getByRole('link', { name: 'Remind Sara on WhatsApp' });
    const href = link.getAttribute('href') ?? '';
    const text = decodeURIComponent(href.split('?text=')[1] ?? '');
    expect(text).toContain('Hi Sara,');
    expect(text).not.toContain('Sara Office');
    expect(href).not.toContain('Sara%20Office');
  });
});

describe('Simplify button', () => {
  it('is hidden when the group has fewer than 2 open pairs', () => {
    pairs = [{ group_id: 'g1', user_a: 'ali', user_b: 'sara', a_owes_b: -1600 }];
    payments = [];
    summary = { total_pending: 1600, open_pairs: 1, step_count: 1, my_steps: [] };
    renderAs('sara');
    expect(
      screen.queryByRole('button', { name: 'Simplify: see the fewest payments' }),
    ).not.toBeInTheDocument();
  });
});
