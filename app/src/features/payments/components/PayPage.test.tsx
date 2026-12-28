import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Expense } from '@/features/expenses/types';
import type { Group } from '@/features/groups/types';
import { displayName, sameNameKeys } from '@/features/people/people';
import type { Person } from '@/features/people/types';
import PayPage from './PayPage';
import { ShareBillOnWhatsApp } from './WhatsApp';

const ok = <T,>(data: T) => ({ status: 'success', data, isPending: false, isError: false });

const people: Person[] = [
  {
    person_id: 'ali',
    full_name: 'Ali Khan',
    phone: '+923001234567',
    is_favorite: true,
    nickname: 'Ali Office',
    last_together_at: '2026-12-28T10:00:00Z',
    shares_group: true,
  },
  {
    person_id: 'sara',
    full_name: 'Sara Ahmed',
    phone: '+923219876543',
    is_favorite: false,
    nickname: 'Sara Work',
    last_together_at: '2026-12-28T10:00:00Z',
    shares_group: true,
  },
];

const member = (user_id: string, full_name: string) => ({
  user_id,
  role: 'member' as const,
  status: 'active' as const,
  joined_at: '2026-12-01T00:00:00Z',
  hidden_at: null,
  profile: { full_name, phone: null },
});

const group = {
  id: 'g1',
  name: 'Murree Trip',
  status: 'active',
  members: [member('sara', 'Sara Ahmed'), member('ali', 'Ali Khan')],
  everyone: [member('sara', 'Sara Ahmed'), member('ali', 'Ali Khan')],
} as unknown as Group;

vi.mock('@tanstack/react-query', () => ({
  useQuery: () =>
    ok([
      {
        id: 'm1',
        user_id: 'ali',
        type: 'bank',
        title: 'Meezan',
        account_holder: 'Ali Khan',
        account_number: 'PK36MEZN0001',
        is_default: true,
        created_at: '2026-12-01T00:00:00Z',
      },
    ]),
  useQueries: () => [
    ok([
      {
        id: 'm1',
        user_id: 'ali',
        type: 'bank',
        title: 'Meezan',
        account_holder: 'Ali Khan',
        account_number: 'PK36MEZN0001',
        is_default: true,
        created_at: '2026-12-01T00:00:00Z',
      },
    ]),
  ],
}));

vi.mock('@/features/profile/hooks', () => ({
  useUserId: () => 'sara',
  usePaymentMethods: () => ok([]),
}));

vi.mock('@/features/groups/hooks', () => ({
  useGroup: () => ok(group),
}));

vi.mock('@/features/people/hooks', () => ({
  useDisplayName: () => {
    const sameNames = sameNameKeys(people);
    return {
      people,
      sameNames,
      format: (personId: string, fallback: string) =>
        displayName(personId, fallback, people, 'sara', sameNames),
    };
  },
}));

vi.mock('../hooks', () => ({
  useGroupBalances: () => ok([{ group_id: 'g1', user_a: 'ali', user_b: 'sara', a_owes_b: -1000 }]),
  useGroupPayments: () => ok([]),
  useMySettlements: () => ok([]),
  useRecordPayment: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false }),
}));

describe('PayPage and ShareBillOnWhatsApp with nicknames', () => {
  it('shows both nickname and real name on PayPage and inside the I paid sheet', async () => {
    render(
      <MemoryRouter initialEntries={['/groups/g1/pay/ali']}>
        <Routes>
          <Route path="/groups/:id/pay/:userId" element={<PayPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('You owe Ali Office')).toBeInTheDocument();
    expect(screen.getAllByText('Ali Khan').length).toBeGreaterThan(0);

    await userEvent.click(screen.getByRole('button', { name: 'I paid' }));
    const sheet = screen.getByRole('dialog', { name: 'I paid Ali Office' });
    expect(within(sheet).getByText(/Ali Khan will be asked to confirm/)).toBeInTheDocument();
  });

  it('ShareBillOnWhatsApp uses real names and never includes nicknames in the message or URL', () => {
    const expense = {
      id: 'e1',
      title: 'Dinner',
      total_amount: 2000,
      expense_date: '2026-12-20',
      debts: [{ debtor_id: 'sara', creditor_id: 'ali', amount: 1000 }],
    } as unknown as Expense;

    render(<ShareBillOnWhatsApp group={group} expense={expense} />);
    const link = screen.getByRole('link', { name: 'Share this bill on WhatsApp' });
    const href = link.getAttribute('href') ?? '';
    const text = decodeURIComponent(href.split('?text=')[1] ?? '');

    expect(text).toContain('Sara Ahmed owes Ali Khan Rs 1,000');
    expect(text).toContain('Pay Ali Khan:');
    expect(text).not.toContain('Ali Office');
    expect(text).not.toContain('Sara Work');
    expect(href).not.toContain('Ali%20Office');
    expect(href).not.toContain('Sara%20Work');
  });
});
