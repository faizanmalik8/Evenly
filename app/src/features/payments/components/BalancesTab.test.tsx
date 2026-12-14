import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Group } from '@/features/groups/types';
import type { PairBalance, Payment } from '../types';
import { BalancesTab } from './BalancesTab';

let pairs: PairBalance[] = [];
let payments: Payment[] = [];
const respond = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null };
const cancel = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null };
const ok = (data: unknown) => ({ status: 'success', data, isPending: false, isError: false });
vi.mock('../hooks', () => ({
  useGroupBalances: () => ok(pairs),
  useGroupPayments: () => ok(payments),
  useRespondPayment: () => respond,
  useCancelPayment: () => cancel,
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
  created_at: '2026-12-13T10:00:00Z',
  responded_at: null,
  ...change,
});

const renderAs = (me: string) =>
  render(
    <MemoryRouter>
      <BalancesTab group={group} me={me} />
    </MemoryRouter>,
  );

describe('Balances tab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // sara owes ali 1,600; zaid owes ali 400 (ids sort: ali < sara < zaid)
    pairs = [
      { group_id: 'g1', user_a: 'ali', user_b: 'sara', a_owes_b: -1600 },
      { group_id: 'g1', user_a: 'ali', user_b: 'zaid', a_owes_b: -400 },
    ];
    payments = [];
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

  it("shows everyone's status in words", () => {
    payments = [payment({})];
    renderAs('ali');
    expect(screen.getByText('Gets back Rs 2,000')).toBeInTheDocument();
    expect(screen.getByText('Paid, waiting')).toBeInTheDocument();
    expect(screen.getByText('Owes Rs 400')).toBeInTheDocument();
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

  it('Simplify shows a preview of the fewest payments', async () => {
    // sara owes ali 2,000 and ali owes zaid 2,000 (ali < sara < zaid)
    pairs = [
      { group_id: 'g1', user_a: 'ali', user_b: 'sara', a_owes_b: -2000 },
      { group_id: 'g1', user_a: 'ali', user_b: 'zaid', a_owes_b: 2000 },
    ];
    renderAs('sara');
    await userEvent.click(
      screen.getByRole('button', { name: 'Simplify: see the fewest payments' }),
    );
    const sheet = screen.getByRole('dialog', { name: 'Simplify payments' });
    expect(within(sheet).getByText(/2 payments settle the group today/)).toBeInTheDocument();
    expect(within(sheet).getByText('Rs 2,000')).toBeInTheDocument();
    expect(within(sheet).getByText(/You/)).toBeInTheDocument();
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
});
