import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersonalExpense } from '../types';
import PersonalExpensePage from './PersonalExpensePage';

const ok = <T,>(data: T) => ({ status: 'success', data, isPending: false, isError: false });
let saved: unknown[] = [];
let deleted = 0;
const existing: PersonalExpense = {
  id: 'p1',
  title: 'Groceries',
  amount: 2500,
  category_id: 'food',
  expense_date: '2026-12-12',
  note: 'weekly',
};

vi.mock('@/features/profile/hooks', () => ({ useUserId: () => 'me' }));
vi.mock('@/features/expenses/hooks', () => ({
  useMyCategories: () =>
    ok([
      { id: 'food', name: 'Food', icon: 'food' },
      { id: 'fuel', name: 'Fuel', icon: 'fuel' },
    ]),
  useAddCategory: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false }),
}));
vi.mock('../hooks', () => ({
  usePersonalExpense: (id: string | undefined) => ok(id === 'p1' ? existing : null),
  useSavePersonalExpense: () => ({
    mutate: (v: unknown, o: { onSuccess: () => void }) => {
      saved.push(v);
      o.onSuccess();
    },
    isPending: false,
    isError: false,
  }),
  useDeletePersonalExpense: () => ({
    mutate: (_: unknown, o: { onSuccess: () => void }) => {
      deleted += 1;
      o.onSuccess();
    },
    reset: vi.fn(),
    isPending: false,
    isError: false,
  }),
}));

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={['/spending', url]} initialIndex={1}>
      <Routes>
        <Route path="/spending" element={<p>Spending screen</p>} />
        <Route path="/spending/new" element={<PersonalExpensePage />} />
        <Route path="/spending/:id/edit" element={<PersonalExpensePage />} />
      </Routes>
    </MemoryRouter>,
  );

describe('Personal expense', () => {
  beforeEach(() => {
    saved = [];
    deleted = 0;
  });

  it('adds one with name, amount, category, date and description', async () => {
    renderAt('/spending/new');
    await userEvent.type(screen.getByLabelText('Amount'), '1,200');
    await userEvent.type(screen.getByLabelText('Name'), 'Petrol');
    await userEvent.click(screen.getByRole('radio', { name: 'Fuel' }));
    const date = screen.getByLabelText('Date');
    await userEvent.clear(date);
    await userEvent.type(date, '2026-12-05');
    await userEvent.type(screen.getByLabelText('Description (optional)'), 'Full tank');
    await userEvent.click(screen.getByRole('button', { name: 'Save expense' }));
    expect(saved).toEqual([
      {
        title: 'Petrol',
        amount: 1200,
        category_id: 'fuel',
        expense_date: '2026-12-05',
        note: 'Full tank',
      },
    ]);
    expect(screen.getByText('Spending screen')).toBeInTheDocument();
  });

  it('refuses a bad amount and a missing name', async () => {
    renderAt('/spending/new');
    await userEvent.type(screen.getByLabelText('Amount'), '12.5');
    await userEvent.click(screen.getByRole('button', { name: 'Save expense' }));
    expect(
      await screen.findByText('Enter an amount in whole rupees, like 1,200'),
    ).toBeInTheDocument();
    expect(screen.getByText('Enter a name for the expense')).toBeInTheDocument();
    expect(saved).toEqual([]);
  });

  it('edits and deletes an existing one', async () => {
    renderAt('/spending/p1/edit');
    expect(screen.getByLabelText('Amount')).toHaveValue('2500');
    expect(screen.getByLabelText('Name')).toHaveValue('Groceries');
    await userEvent.click(screen.getByRole('button', { name: 'Delete expense' }));
    const buttons = screen.getAllByRole('button', { name: 'Delete expense' });
    await userEvent.click(buttons[buttons.length - 1] as HTMLElement);
    expect(deleted).toBe(1);
    expect(screen.getByText('Spending screen')).toBeInTheDocument();
  });
});
