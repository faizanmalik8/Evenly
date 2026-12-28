import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiError';
import type { Expense } from '@/features/expenses/types';
import type { Group } from '../types';
import { AddedBanner } from './AddedBanner';

const mockAnswerGroupAdd = vi.fn();
const mockRequestGroupBillReviews = vi.fn();
const mockRequestBillReview = vi.fn();
const mockFetchPendingChangeExpenseIds = vi.fn<() => Promise<string[]>>();
const mockLeaveGroup = vi.fn();
const mockExpenses = vi.fn<() => Expense[]>();
const mockBalancesQuery = vi.fn();
const mockPaymentsQuery = vi.fn();
const mockSettlementsQuery = vi.fn();

vi.mock('@/features/people/hooks', () => ({
  useDisplayName: () => ({
    format: (_id: string, fallback: string) => ({
      main: fallback,
      secondary: null,
      realName: fallback,
    }),
  }),
}));

vi.mock('@/features/expenses/hooks', () => ({
  useGroupExpenses: () => ({
    data: mockExpenses(),
    isPending: false,
    refetch: vi.fn(),
  }),
}));

vi.mock('@/features/expenses/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/expenses/api')>();
  return {
    ...actual,
    requestBillReview: (...args: unknown[]) => mockRequestBillReview(...args),
    fetchPendingChangeExpenseIds: () => mockFetchPendingChangeExpenseIds(),
  };
});

vi.mock('@/features/payments/hooks', () => ({
  useGroupBalances: () => mockBalancesQuery(),
  useGroupPayments: () => mockPaymentsQuery(),
  useMySettlements: () => mockSettlementsQuery(),
}));

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    answerGroupAdd: (...args: unknown[]) => mockAnswerGroupAdd(...args),
    requestGroupBillReviews: (...args: unknown[]) => mockRequestGroupBillReviews(...args),
    leaveGroup: (...args: unknown[]) => mockLeaveGroup(...args),
  };
});

function makeGroup(overrides?: Partial<Group['members'][number]>): Group {
  const members: Group['members'] = [
    {
      user_id: 'u-manan',
      role: 'creator',
      status: 'active',
      joined_at: '2026-12-28T00:00:00Z',
      hidden_at: null,
      added_by: null,
      added_at: null,
      add_answered_at: null,
      removed_by: null,
      profile: { full_name: 'Manan', phone: '+923001111111' },
    },
    {
      user_id: 'u-ali',
      role: 'member',
      status: 'active',
      joined_at: '2026-12-28T00:00:00Z',
      hidden_at: null,
      added_by: 'u-manan',
      added_at: '2026-12-28T00:00:00Z',
      add_answered_at: null,
      removed_by: null,
      profile: { full_name: 'Ali', phone: '+923002222222' },
      ...overrides,
    },
  ];
  return {
    id: 'g-1',
    name: 'Murree Trip',
    created_by: 'u-manan',
    join_code: 'ABCDEFGH23',
    join_enabled: true,
    status: 'active',
    created_at: '2026-12-28T00:00:00Z',
    members,
    everyone: members,
  };
}

const SAMPLE_BILL: Expense = {
  id: 'e-1',
  group_id: 'g-1',
  title: 'Dinner',
  expense_date: '2026-12-28',
  created_at: '2026-12-28T00:00:00Z',
  created_by: 'u-manan',
  split: 'equal',
  subtotal: 1000,
  tax_amount: 0,
  service_charge: 0,
  tip_amount: 0,
  total_amount: 1000,
  status: 'open',
  category_id: null,
  category: null,
  payers: [{ user_id: 'u-manan', amount_paid: 1000, position: 1 }],
  shares: [
    {
      user_id: 'u-manan',
      share_amount: 500,
      position: 1,
      custom_amount: null,
      exact_numerator: 500,
      exact_denominator: 1,
    },
    {
      user_id: 'u-ali',
      share_amount: 500,
      position: 2,
      custom_amount: null,
      exact_numerator: 500,
      exact_denominator: 1,
    },
  ],
  debts: [{ debtor_id: 'u-ali', creditor_id: 'u-manan', amount: 500 }],
};

function renderBanner(group: Group) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/groups/g-1']}>
        <Routes>
          <Route path="/" element={<p>Home screen</p>} />
          <Route path="/groups/:id" element={<AddedBanner group={group} me="u-ali" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockExpenses.mockReturnValue([]);
  mockFetchPendingChangeExpenseIds.mockResolvedValue([]);
  mockBalancesQuery.mockReturnValue({
    data: [],
    isSuccess: true,
    isPending: false,
    isError: false,
  });
  mockPaymentsQuery.mockReturnValue({
    data: [],
    isSuccess: true,
    isPending: false,
    isError: false,
  });
  mockSettlementsQuery.mockReturnValue({
    data: [],
    isSuccess: true,
    isPending: false,
    isError: false,
  });
});

describe('AddedBanner', () => {
  it('hides itself when added_by is null or add_answered_at is already set', () => {
    const { container: c1 } = renderBanner(makeGroup({ added_by: null }));
    expect(c1.textContent).toBe('');

    const { container: c2 } = renderBanner(makeGroup({ add_answered_at: '2026-12-28T01:00:00Z' }));
    expect(c2.textContent).toBe('');
  });

  it('calls answerGroupAdd(true) on Stay and leaves to Home on I’m not part of this with no bills', async () => {
    mockAnswerGroupAdd.mockResolvedValue(undefined);
    renderBanner(makeGroup());

    expect(screen.getByText('Manan added you to this group.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Stay' }));
    await waitFor(() => expect(mockAnswerGroupAdd).toHaveBeenCalledWith('g-1', true));

    fireEvent.click(screen.getByRole('button', { name: "I'm not part of this" }));
    await waitFor(() => expect(mockAnswerGroupAdd).toHaveBeenCalledWith('g-1', false));
    expect(await screen.findByText('Home screen')).toBeInTheDocument();
  });

  it('opens the bills sheet when server returns hint on_bills', async () => {
    mockAnswerGroupAdd.mockRejectedValue(
      new ApiError('You are on bills in this group.', { code: 'on_bills' }),
    );
    renderBanner(makeGroup());

    fireEvent.click(screen.getByRole('button', { name: "I'm not part of this" }));
    expect(await screen.findByText("You're on bills in this group")).toBeInTheDocument();
  });

  it('shows the bills list, supports requesting all bills, and shows Leave group when balance is zero', async () => {
    mockExpenses.mockReturnValue([SAMPLE_BILL]);
    mockRequestGroupBillReviews.mockResolvedValue([{ expense_id: 'e-1', status: 'requested' }]);
    renderBanner(makeGroup());

    fireEvent.click(screen.getByRole('button', { name: "I'm not part of this" }));
    expect(await screen.findByText('Dinner')).toBeInTheDocument();
    expect(screen.getByText('Your share: Rs 500')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ask to take me off all bills' }));
    await waitFor(() => expect(mockRequestGroupBillReviews).toHaveBeenCalledWith('g-1', null));
    expect(await screen.findByText('Request sent')).toBeInTheDocument();

    // Balance is zero and nothing is waiting -> Leave group button is visible.
    expect(screen.getByRole('button', { name: 'Leave group' })).toBeInTheDocument();
  });

  it('hides Leave group while balances, payments or settlements are still loading or failed', async () => {
    mockExpenses.mockReturnValue([SAMPLE_BILL]);
    mockBalancesQuery.mockReturnValue({
      data: undefined,
      isSuccess: false,
      isPending: true,
      isError: false,
    });
    const { unmount } = renderBanner(makeGroup());
    fireEvent.click(screen.getByRole('button', { name: "I'm not part of this" }));
    expect(await screen.findByText('Dinner')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leave group' })).not.toBeInTheDocument();
    unmount();

    mockBalancesQuery.mockReturnValue({
      data: [],
      isSuccess: true,
      isPending: false,
      isError: false,
    });
    mockSettlementsQuery.mockReturnValue({
      data: undefined,
      isSuccess: false,
      isPending: false,
      isError: true,
    });
    renderBanner(makeGroup());
    fireEvent.click(screen.getByRole('button', { name: "I'm not part of this" }));
    expect(await screen.findByText('Dinner')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leave group' })).not.toBeInTheDocument();
  });

  it('shows Waiting for already_waiting and persists pending state from expense_change_requests', async () => {
    mockExpenses.mockReturnValue([SAMPLE_BILL]);
    mockRequestGroupBillReviews.mockResolvedValue([
      { expense_id: 'e-1', status: 'already_waiting' },
    ]);
    mockFetchPendingChangeExpenseIds.mockResolvedValue(['e-1']);
    renderBanner(makeGroup());

    fireEvent.click(screen.getByRole('button', { name: "I'm not part of this" }));
    expect(await screen.findByText('Waiting')).toBeInTheDocument();
    expect(screen.queryByText('Needs action')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ask to take me off' })).not.toBeInTheDocument();

    // Close and reopen the sheet -> still shows Waiting from expense_change_requests.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: "I'm not part of this" }));
    expect(await screen.findByText('Waiting')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ask to take me off' })).not.toBeInTheDocument();
  });
});
