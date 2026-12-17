import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpendingRow } from '../types';
import SpendingPage from './SpendingPage';

let rows: SpendingRow[] = [];
let asked: string[] = [];
vi.mock('../hooks', () => ({
  useMySpending: (first: string, last: string) => {
    asked = [first, last];
    return { status: 'success', data: rows, isPending: false, isError: false };
  },
}));

const row = (change: Partial<SpendingRow>): SpendingRow => ({
  expense_id: 'e1',
  group_id: 'g1',
  group_name: 'Murree Trip',
  title: 'Dinner at Savour',
  expense_date: '2026-11-10',
  category_id: 'food',
  category_name: 'Food',
  category_icon: 'food',
  share_amount: 1600,
  can_open: true,
  kind: 'group',
  note: null,
  group_deleted: false,
  ...change,
});

function Where() {
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname + loc.search}</p>;
}
const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route
          path="/spending"
          element={
            <>
              <SpendingPage />
              <Where />
            </>
          }
        />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

describe('My Spending', () => {
  beforeEach(() => {
    rows = [
      row({}),
      row({
        expense_id: 'e2',
        title: 'Pine View Cottage',
        category_id: 'hotel',
        category_name: 'Hotel',
        category_icon: 'hotel',
        share_amount: 2400,
      }),
      row({
        expense_id: 'e3',
        title: 'Old fuel',
        expense_date: '2026-10-02',
        category_id: 'fuel',
        category_name: 'Fuel',
        share_amount: 5000,
        can_open: false,
        group_name: 'Office',
      }),
    ];
  });

  it('shows the month total, the comparison in words, and asks for 6 months', () => {
    renderAt('/spending?month=2026-11');
    expect(asked).toEqual(['2026-06', '2026-11']);
    expect(screen.getByText('Total spent in November')).toBeInTheDocument();
    expect(screen.getAllByText('Rs 4,000')).toHaveLength(2); // the total and the chosen bar's label
    expect(screen.getByText('20% less than last month')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'October 2026: Rs 5,000' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'November 2026: Rs 4,000' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('lists categories biggest first and filters the bills by one', async () => {
    renderAt('/spending?month=2026-11');
    const card = within(screen.getByRole('region', { name: 'By category' }));
    const cats = card.getAllByRole('button');
    expect(cats.map((b) => b.textContent)).toEqual([
      expect.stringContaining('HotelRs 2,400'),
      expect.stringContaining('FoodRs 1,600'),
    ]);
    await userEvent.click(card.getByRole('button', { name: /^Food/ }));
    expect(screen.getByRole('heading', { name: 'Food in November' })).toBeInTheDocument();
    expect(screen.queryByText('Pine View Cottage')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Dinner at Savour/ })).toHaveAttribute(
      'href',
      '/groups/g1/expenses/e1',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(screen.getByText('Pine View Cottage')).toBeInTheDocument();
  });

  it('taps a month bar to see that month; bills from a left group are not links', async () => {
    renderAt('/spending?month=2026-11');
    await userEvent.click(screen.getByRole('button', { name: 'October 2026: Rs 5,000' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/spending?month=2026-10');
    expect(screen.getByText('Total spent in October')).toBeInTheDocument();
    expect(screen.getByText(/you left this group/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Old fuel/ })).not.toBeInTheDocument();
  });

  it('cannot go past this month, and a bad month in the address falls back to now', async () => {
    renderAt('/spending?month=2999-01');
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByRole('button', { name: 'Next month' })).toBeEnabled();
  });

  it('counts personal expenses and bills from deleted groups', () => {
    rows = [
      row({}),
      row({
        kind: 'personal',
        expense_id: 'p1',
        title: 'Groceries',
        group_id: null,
        group_name: null,
        share_amount: 900,
        category_id: null,
        category_name: null,
        category_icon: null,
        can_open: false,
      }),
      row({ expense_id: 'e9', title: 'Boat ride', group_deleted: true, can_open: false }),
    ];
    renderAt('/spending?month=2026-11');
    expect(screen.getAllByText('Rs 4,100')).toHaveLength(2); // the total and the chosen bar
    expect(screen.getByRole('button', { name: /No category/ })).toHaveTextContent('Rs 900');
    expect(screen.getByRole('link', { name: /Groceries/ })).toHaveAttribute(
      'href',
      '/spending/p1/edit',
    );
    expect(screen.getByRole('link', { name: /Groceries/ })).toHaveTextContent('Personal');
    expect(screen.getByText(/group deleted/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Boat ride/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add personal expense' })).toHaveAttribute(
      'href',
      '/spending/new',
    );
  });

  it('says when nothing was spent', () => {
    rows = [];
    renderAt('/spending?month=2026-11');
    expect(screen.getAllByText('Rs 0')).toHaveLength(2); // the total and the chosen bar's label
    expect(screen.getByText('Nothing spent in November')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'By category' })).not.toBeInTheDocument();
  });
});
