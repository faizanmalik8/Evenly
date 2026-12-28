import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Group } from '@/features/groups/types';
import type { ChangeRequest, Expense, ExpenseSnapshot } from '../types';
import { ExpenseChangeSection } from './ExpenseChanges';

const mockPending = vi.fn<() => Promise<ChangeRequest | null>>();
const mockPreview = vi.fn<() => Promise<ExpenseSnapshot>>();
const mockRequestReview = vi.fn();
const mockDecide = vi.fn();

vi.mock('@/features/people/hooks', () => ({
  useDisplayName: () => ({
    format: (id: string, fallback: string) =>
      id === 'u-ali'
        ? { main: 'Ali Office', secondary: 'Ali Khan', realName: 'Ali Khan' }
        : { main: fallback, secondary: null, realName: fallback },
  }),
}));

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    fetchPendingChange: () => mockPending(),
    fetchMyCategories: () => Promise.resolve([]),
    previewBillReview: (...args: unknown[]) => mockPreview(...(args as [])),
    requestBillReview: (...args: unknown[]) => mockRequestReview(...args),
    decideChange: (...args: unknown[]) => mockDecide(...args),
  };
});

const GROUP: Group = {
  id: 'g-1',
  name: 'Murree Trip',
  created_by: 'u-manan',
  join_code: 'ABCDEFGH23',
  join_enabled: true,
  status: 'active',
  created_at: '2026-12-28T00:00:00Z',
  members: [
    {
      user_id: 'u-manan',
      role: 'creator',
      status: 'active',
      joined_at: '2026-12-28T00:00:00Z',
      hidden_at: null,
      profile: { full_name: 'Manan', phone: '+923001111111' },
    },
    {
      user_id: 'u-ali',
      role: 'member',
      status: 'active',
      joined_at: '2026-12-28T00:00:00Z',
      hidden_at: null,
      profile: { full_name: 'Ali Khan', phone: '+923002222222' },
    },
  ],
  everyone: [],
};
GROUP.everyone = GROUP.members;

function makeExpense(overrides?: Partial<Expense>): Expense {
  return {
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
        user_id: 'u-ali',
        share_amount: 500,
        position: 1,
        custom_amount: null,
        exact_numerator: 500,
        exact_denominator: 1,
      },
      {
        user_id: 'u-manan',
        share_amount: 500,
        position: 2,
        custom_amount: null,
        exact_numerator: 500,
        exact_denominator: 1,
      },
    ],
    debts: [{ debtor_id: 'u-ali', creditor_id: 'u-manan', amount: 500 }],
    ...overrides,
  };
}

function renderSection(expense: Expense, me: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ExpenseChangeSection group={GROUP} expense={expense} me={me} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPending.mockResolvedValue(null);
});

describe('BillReviewSheet & ExpenseChangeSection', () => {
  it('shows "Something wrong?" to a non-funder participant and hides it from a funder', async () => {
    const { unmount } = renderSection(makeExpense(), 'u-ali');
    expect(await screen.findByRole('button', { name: 'Something wrong?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request delete' })).toBeInTheDocument();
    unmount();

    renderSection(makeExpense(), 'u-manan');
    expect(await screen.findByRole('link', { name: 'Edit expense' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Something wrong?' })).not.toBeInTheDocument();
  });

  it('hides "My share is wrong" for by-item bills', async () => {
    renderSection(makeExpense({ split: 'by_item' }), 'u-ali');
    fireEvent.click(await screen.findByRole('button', { name: 'Something wrong?' }));
    expect(screen.getByRole('button', { name: "I'm not part of this bill" })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'My share is wrong' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit the full bill' })).toBeInTheDocument();
  });

  it('previews from preview_bill_review, shows old -> new shares, and sends without nicknames', async () => {
    mockPreview.mockResolvedValue({
      title: 'Dinner',
      category_id: null,
      expense_date: '2026-12-28',
      split: 'custom',
      subtotal: 1000,
      tax_amount: 100,
      service_charge: 0,
      tip_amount: 0,
      participants: ['u-ali', 'u-manan'],
      payers: [{ user_id: 'u-manan', amount: 1100 }],
      custom: { 'u-ali': 200, 'u-manan': 800 },
    });
    mockRequestReview.mockResolvedValue('req-1');

    renderSection(makeExpense({ tax_amount: 100, total_amount: 1100 }), 'u-ali');
    fireEvent.click(await screen.findByRole('button', { name: 'Something wrong?' }));
    fireEvent.click(screen.getByRole('button', { name: 'My share is wrong' }));

    const amountField = screen.getByLabelText('My amount before tax, service charge and tip');
    fireEvent.change(amountField, { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview new shares' }));

    expect(await screen.findByText(/Your final share will be Rs 250/)).toBeInTheDocument();
    expect(screen.getByText('Rs 850')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Reason (optional)'), {
      target: { value: 'Only had tea' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    await waitFor(() =>
      expect(mockRequestReview).toHaveBeenCalledWith('e-1', 'wrong_share', 200, 'Only had tea'),
    );
    expect(JSON.stringify(mockRequestReview.mock.calls)).not.toContain('Ali Office');
  });

  it('shows old -> new table on PendingChangeCard and requires a reason to reject review requests', async () => {
    mockPending.mockResolvedValue({
      id: 'req-1',
      expense_id: 'e-1',
      requested_by: 'u-ali',
      kind: 'edit',
      review_type: 'wrong_share',
      reason: 'Only had water',
      proposed: {
        title: 'Dinner',
        category_id: null,
        expense_date: '2026-12-28',
        split: 'custom',
        subtotal: 1000,
        tax_amount: 0,
        service_charge: 0,
        tip_amount: 0,
        participants: ['u-ali', 'u-manan'],
        payers: [{ user_id: 'u-manan', amount: 1000 }],
        custom: { 'u-ali': 100, 'u-manan': 900 },
      },
      status: 'pending',
      created_at: '2026-12-28T00:00:00Z',
      approvals: [{ funder_id: 'u-manan', decision: 'pending', reason: null, decided_at: null }],
    });
    mockDecide.mockResolvedValue('rejected');

    renderSection(makeExpense(), 'u-manan');
    expect(
      await screen.findByText('Ali Office says their share should be Rs 100'),
    ).toBeInTheDocument();
    expect(screen.getByText('Reason: Only had water')).toBeInTheDocument();
    expect(screen.getByText('Rs 900')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const rejectBtn = screen.getByRole('button', { name: 'Reject request' });
    expect(rejectBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Reason (required)'), {
      target: { value: 'You shared the pizza' },
    });
    expect(rejectBtn).not.toBeDisabled();
    fireEvent.click(rejectBtn);

    await waitFor(() =>
      expect(mockDecide).toHaveBeenCalledWith('req-1', false, 'You shared the pizza'),
    );
  });
});
