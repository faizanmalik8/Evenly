import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Group, GroupMember } from '@/features/groups/types';
import type { PairBalance, Settlement } from '../types';
import PersonPage from './PersonPage';

const ME = '11111111-1111-4111-8111-111111111111';
const BILAL = '22222222-2222-4222-8222-222222222222';

const member = (user_id: string, full_name: string): GroupMember => ({
  user_id,
  role: 'member',
  status: 'active',
  joined_at: '2026-12-01T00:00:00Z',
  hidden_at: null,
  profile: { full_name, phone: null },
});

const groupsData: Group[] = [
  {
    id: 'g-dinner',
    name: 'Dinner',
    created_by: ME,
    join_code: 'ABC1234567',
    join_enabled: true,
    status: 'active',
    created_at: '2026-12-01T00:00:00Z',
    members: [member(ME, 'Manan'), member(BILAL, 'Bilal')],
    everyone: [member(ME, 'Manan'), member(BILAL, 'Bilal')],
  },
];

let currentSettlements: Settlement[] = [
  {
    id: 's-1',
    payer_id: BILAL,
    receiver_id: ME,
    payer_name: 'Bilal',
    receiver_name: 'Manan',
    amount: 500,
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
    ],
  },
];

const currentBalances: PairBalance[] = [
  { group_id: 'g-dinner', user_a: ME, user_b: BILAL, a_owes_b: -600 },
];

vi.mock('@/lib/supabase', () => ({
  getSupabase: () => {
    const channel = {
      on: () => channel,
      subscribe: () => channel,
    };
    return {
      channel: () => channel,
      removeChannel: vi.fn(),
    };
  },
}));

vi.mock('@/features/profile/hooks', () => ({
  useUserId: () => ME,
  usePaymentMethods: () => ({ status: 'success', data: [], isPending: false, isError: false }),
}));

vi.mock('@/features/profile/api', () => ({
  fetchPaymentMethods: vi.fn(async () => []),
}));

vi.mock('@/features/groups/api', () => ({
  fetchMyGroups: vi.fn(async () => groupsData),
}));

vi.mock('@/features/people/api', () => ({
  fetchMyPeople: vi.fn(async () => []),
  setPersonFavorite: vi.fn(),
  setPersonNickname: vi.fn(),
}));

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    // 100 ms slower than fetchMySettlements so WaitingSettlementCard unmounts before
    // useRespondSettlement's onSuccess Promise.all finishes.
    fetchMyBalances: vi.fn(
      () =>
        new Promise<PairBalance[]>((resolve) => setTimeout(() => resolve(currentBalances), 100)),
    ),
    fetchMyWaitingPayments: vi.fn(async () => []),
    fetchMySettlements: vi.fn(async () => currentSettlements),
    respondSettlement: vi.fn(async () => {
      currentSettlements = currentSettlements.map((s) => ({ ...s, status: 'outdated' }));
      return 'outdated' as const;
    }),
  };
});

describe('PersonPage outdated notice with real hooks and QueryClient', () => {
  it('still shows the outdated notice when WaitingSettlementCard unmounts before balance refresh finishes', async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[`/people/${BILAL}`]}>
          <Routes>
            <Route path="/people/:userId" element={<PersonPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const receivedBtn = await screen.findByRole('button', { name: 'Received' });
    await userEvent.click(receivedBtn);

    expect(
      await screen.findByText(
        'A bill changed, so this request was cancelled. Check the new total.',
      ),
    ).toBeInTheDocument();
  });
});
