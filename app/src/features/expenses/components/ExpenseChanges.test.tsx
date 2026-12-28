import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Group } from '@/features/groups/types';
import type { ChangeRequest, Expense } from '../types';
import { ExpenseChangeSection } from './ExpenseChanges';

let pending: ChangeRequest | null = null;
const idle = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null };
vi.mock('../hooks', () => ({
  usePendingChange: () => ({ status: 'success', data: pending, isPending: false, isError: false }),
  useChangeExpense: () => idle,
  useDecideChange: () => idle,
  useCancelChange: () => idle,
  usePreviewBillReview: () => idle,
  useRequestBillReview: () => idle,
  useMyCategories: () => ({ data: [] }),
}));

vi.mock('@/features/people/hooks', () => ({
  useDisplayName: () => ({
    people: [],
    sameNames: new Set<string>(),
    format: (_personId: string, fallback: string) => ({
      main: fallback,
      secondary: null,
      realName: fallback,
    }),
  }),
}));

const member = (user_id: string, full_name: string) => ({
  user_id,
  role: 'member',
  status: 'active',
  joined_at: '2026-12-01T00:00:00Z',
  profile: { full_name, phone: null },
});
const group = {
  id: 'g1',
  status: 'active',
  members: [],
  everyone: [member('ali', 'Ali'), member('sara', 'Sara'), member('dua', 'Dua')],
} as unknown as Group;

const expense = {
  id: 'e1',
  group_id: 'g1',
  title: 'Dinner',
  category_id: null,
  category: null,
  expense_date: '2026-12-10',
  split: 'equal',
  subtotal: 900,
  tax_amount: 0,
  service_charge: 0,
  tip_amount: 0,
  total_amount: 900,
  status: 'open',
  payers: [{ user_id: 'ali', amount_paid: 900, position: 1 }],
  shares: [
    { user_id: 'ali', share_amount: 450, position: 1, custom_amount: null },
    { user_id: 'sara', share_amount: 450, position: 2, custom_amount: null },
  ],
  debts: [],
  items: [],
} as unknown as Expense;

const request: ChangeRequest = {
  id: 'r1',
  expense_id: 'e1',
  requested_by: 'sara',
  kind: 'delete',
  proposed: {},
  status: 'pending',
  created_at: '2026-12-10T16:00:00Z',
  approvals: [{ funder_id: 'ali', decision: 'pending', reason: null, decided_at: null }],
};

const renderAs = (me: string) =>
  render(
    <MemoryRouter>
      <ExpenseChangeSection group={group} expense={expense} me={me} />
    </MemoryRouter>,
  );

describe('change section', () => {
  beforeEach(() => {
    pending = null;
  });

  it('sole funder edits and deletes directly', () => {
    renderAs('ali');
    expect(screen.getByRole('link', { name: 'Edit expense' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('a participant asks for changes', () => {
    renderAs('sara');
    expect(screen.getByRole('button', { name: 'Something wrong?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request delete' })).toBeInTheDocument();
  });

  it('a member not on the bill cannot change it', () => {
    renderAs('dua');
    expect(screen.queryByRole('link', { name: /change|edit/i })).not.toBeInTheDocument();
    expect(
      screen.getByText('Only people on this bill can change or delete it.'),
    ).toBeInTheDocument();
  });

  it('the funder sees Approve and Reject on a waiting request, with the status in words', () => {
    pending = request;
    renderAs('ali');
    expect(
      screen.getByRole('heading', { name: 'Request to delete this bill' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Waiting')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
  });

  it('the requester can cancel and cannot ask again meanwhile', () => {
    pending = request;
    renderAs('sara');
    expect(screen.getByRole('button', { name: 'Cancel my request' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Request change' })).not.toBeInTheDocument();
    expect(screen.getByText(/once this one is decided/)).toBeInTheDocument();
  });
});
