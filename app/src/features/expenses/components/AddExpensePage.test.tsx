import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { displayName, sameNameKeys } from '@/features/people/people';
import type { Person } from '@/features/people/types';
import type { NewExpense } from '../types';
import AddExpensePage from './AddExpensePage';

const member = (user_id: string, full_name: string) => ({
  user_id,
  role: 'member',
  status: 'active',
  joined_at: '2026-12-01T00:00:00Z',
  profile: { full_name, phone: null },
});
let group = {
  id: 'g1',
  name: 'Murree Trip',
  status: 'active',
  members: [member('ali', 'Ali'), member('sara', 'Sara'), member('omar', 'Omar')],
  everyone: [],
};
let myPeople: Person[] = [];

const mutate = vi.fn();
vi.mock('@/features/groups/hooks', () => ({
  useGroup: () => ({ status: 'success', data: group, isPending: false, isError: false }),
}));
vi.mock('@/features/profile/hooks', () => ({ useUserId: () => 'ali' }));
vi.mock('@/features/people/hooks', () => ({
  useDisplayName: () => {
    const sameNames = sameNameKeys(myPeople);
    return {
      people: myPeople,
      sameNames,
      format: (personId: string, fallback: string) =>
        displayName(personId, fallback, myPeople, 'ali', sameNames),
    };
  },
}));
vi.mock('../hooks', () => ({
  useMyCategories: () => ({
    status: 'success',
    isPending: false,
    isError: false,
    data: [
      { id: 'c-food', name: 'Food', icon: 'food', owner_id: null },
      { id: 'c-fuel', name: 'Fuel', icon: 'fuel', owner_id: null },
    ],
  }),
  useAddCategory: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false }),
  useCreateExpense: () => ({ mutate, reset: vi.fn(), isPending: false, isError: false }),
}));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/groups/g1/expenses/new']}>
      <Routes>
        <Route path="/groups/:id/expenses/new" element={<AddExpensePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Add expense', () => {
  beforeEach(() => {
    mutate.mockReset();
    myPeople = [];
    group = {
      id: 'g1',
      name: 'Murree Trip',
      status: 'active',
      members: [member('ali', 'Ali'), member('sara', 'Sara'), member('omar', 'Omar')],
      everyone: [],
    };
  });

  it('walks through all six steps and saves the NOTES rounding example', async () => {
    const user = userEvent.setup();
    renderPage();
    const next = (name: RegExp) => user.click(screen.getByRole('button', { name }));

    // 1. details: blocked until filled
    await next(/Next: Who paid/);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the total amount.');
    await user.type(screen.getByLabelText('Total amount'), '1,000');
    await user.type(screen.getByLabelText('Title'), 'Dinner');
    await user.click(screen.getByRole('radio', { name: 'Food' }));
    await next(/Next: Who paid/);

    // 2. who paid: me by default, the whole bill
    expect(screen.getByRole('heading', { name: 'Who paid?' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Ali \(You\)/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await next(/Next: Who shared/);

    // 3. who shared: everyone by default
    expect(screen.getByText('3 selected')).toBeInTheDocument();
    await next(/Next: Extras/);

    // 4. extras: none
    await next(/Next: Split mode/);

    // 5. split mode: equal preview with round-up
    const preview = screen.getByRole('region', { name: /Each person's share/ });
    expect(within(preview).getAllByText('Rs 334')).toHaveLength(2);
    expect(within(preview).getByText('Rs 332')).toBeInTheDocument();
    await next(/Next: Review/);

    // 6. review: rounding explained in words
    expect(screen.getAllByText('Rounded up from Rs 333.33')).toHaveLength(2);
    expect(screen.getByText('Rounded down from Rs 333.33')).toBeInTheDocument();
    await next(/Save expense/);

    expect(mutate).toHaveBeenCalledTimes(1);
    const sent = mutate.mock.calls[0]?.[0] as NewExpense;
    expect(sent).toMatchObject({
      group_id: 'g1',
      title: 'Dinner',
      category_id: 'c-food',
      split: 'equal',
      subtotal: 1000,
      participants: ['ali', 'sara', 'omar'],
      payers: [{ user_id: 'ali', amount: 1000 }],
    });
  });

  it('needs several funders to add up to the total', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText('Total amount'), '900');
    await user.type(screen.getByLabelText('Title'), 'Fuel');
    await user.click(screen.getByRole('radio', { name: 'Fuel' }));
    await user.click(screen.getByRole('button', { name: /Next: Who paid/ }));

    await user.click(screen.getByRole('checkbox', { name: 'Sara' }));
    const ali = screen.getByLabelText('Amount Ali paid');
    await user.clear(ali);
    await user.type(ali, '500');
    expect(screen.getByRole('status')).toHaveTextContent('Rs 400 still to assign.');
    await user.type(screen.getByLabelText('Amount Sara paid'), '400');
    expect(screen.getByRole('status')).toHaveTextContent('The amounts add up to the total.');
    await user.click(screen.getByRole('button', { name: /Next: Who shared/ }));
    expect(screen.getByRole('heading', { name: 'Who shared?' })).toBeInTheDocument();
  });

  it('by item: food for everyone, cold drinks only for the people picked', async () => {
    const user = userEvent.setup();
    renderPage();
    const next = (name: RegExp) => user.click(screen.getByRole('button', { name }));
    await user.type(screen.getByLabelText('Total amount'), '1,500');
    await user.type(screen.getByLabelText('Title'), 'Dinner');
    await user.click(screen.getByRole('radio', { name: 'Food' }));
    await next(/Next: Who paid/);
    await next(/Next: Who shared/);
    await next(/Next: Extras/);
    await next(/Next: Split mode/);
    await user.click(screen.getByRole('radio', { name: 'By item' }));

    await user.type(screen.getByLabelText('Item 1'), 'Food');
    await user.type(screen.getByLabelText('Price of item 1'), '1200');
    expect(screen.getByRole('radio', { name: 'Everyone' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('Split among all 3 people on this bill.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await user.type(screen.getByLabelText('Item 2'), 'Cold drinks');
    await user.type(screen.getByLabelText('Price of item 2'), '300');
    const drinks = screen.getByRole('radiogroup', { name: 'Who shared Cold drinks' });
    await user.click(within(drinks).getByRole('radio', { name: 'Only some' }));
    const people = screen.getByRole('group', { name: 'People who shared Cold drinks' });
    // nobody is ticked yet, and the step says so
    expect(within(people).getAllByRole('button', { pressed: false })).toHaveLength(3);
    await next(/Next: Review/);
    expect(screen.getByRole('alert')).toHaveTextContent('Pick who shared Cold drinks.');

    await user.click(within(people).getByRole('button', { name: 'Omar' }));
    await user.click(within(people).getByRole('button', { name: /Ali/ }));
    expect(screen.getByText('Split among 2 people.')).toBeInTheDocument();
    await next(/Next: Review/);
    await next(/Save expense/);

    const sent = mutate.mock.calls[0]?.[0] as NewExpense;
    expect(sent.items).toEqual([
      { name: 'Food', price: 1200, sharers: ['ali', 'sara', 'omar'] },
      { name: 'Cold drinks', price: 300, sharers: ['ali', 'omar'] },
    ]);
  });

  it('tells two people with the same real name apart by nickname or ••567', async () => {
    const user = userEvent.setup();
    group = {
      id: 'g1',
      name: 'Murree Trip',
      status: 'active',
      members: [member('ali', 'Ali'), member('u1', 'Bilal Khan'), member('u2', 'Bilal Khan')],
      everyone: [],
    };
    myPeople = [
      {
        person_id: 'u1',
        full_name: 'Bilal Khan',
        phone: '+923001234567',
        is_favorite: false,
        nickname: 'Bilal Office',
        last_together_at: null,
        shares_group: true,
      },
      {
        person_id: 'u2',
        full_name: 'Bilal Khan',
        phone: '+923009876890',
        is_favorite: false,
        nickname: null,
        last_together_at: null,
        shares_group: true,
      },
    ];

    renderPage();
    await user.type(screen.getByLabelText('Total amount'), '600');
    await user.type(screen.getByLabelText('Title'), 'Tea');
    await user.click(screen.getByRole('radio', { name: 'Food' }));
    await user.click(screen.getByRole('button', { name: /Next: Who paid/ }));

    expect(screen.getByText('Bilal Office')).toBeInTheDocument();
    expect(screen.getByText('Bilal Khan ••890')).toBeInTheDocument();
  });
});
