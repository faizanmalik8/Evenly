import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Group } from '@/features/groups/types';
import { displayName, sameNameKeys } from '@/features/people/people';
import type { Person } from '@/features/people/types';
import type { Expense, NewExpense } from '../types';
import AddExpensePage from './AddExpensePage';
import EditExpensePage from './EditExpensePage';

const member = (user_id: string, full_name: string) => ({
  user_id,
  role: 'member' as const,
  status: 'active' as const,
  joined_at: '2026-12-01T00:00:00Z',
  hidden_at: null,
  profile: { full_name, phone: null },
});

let group: Group;
let myPeople: Person[] = [];
let editingExpense: Expense | null = null;

const createMutate = vi.fn();
const changeMutate = vi.fn();
const createExpenseApi = vi.fn();

vi.mock('@/features/groups/hooks', () => ({
  groupKeys: { all: ['groups'] },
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
vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    createExpense: (...args: unknown[]) => createExpenseApi(...args),
  };
});
vi.mock('../hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks')>();
  return {
    ...actual,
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
    useCreateExpense: () => ({
      mutate: createMutate,
      reset: vi.fn(),
      isPending: false,
      isError: false,
    }),
    useExpense: () => ({
      status: 'success',
      data: editingExpense,
      isPending: false,
      isError: false,
    }),
    useChangeExpense: () => ({
      mutate: changeMutate,
      reset: vi.fn(),
      isPending: false,
      isError: false,
    }),
  };
});

function GroupLanding() {
  const loc = useLocation();
  const st = loc.state as { billAdded?: boolean } | null;
  return (
    <div>
      <p>Group page</p>
      {st?.billAdded && <p>Bill added flag</p>}
    </div>
  );
}

function renderWizard(
  initialEntries: (string | { pathname: string; state?: unknown })[] = [
    '/groups/g1',
    '/groups/g1/expenses/new',
  ],
) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Home page</p> },
      { path: '/groups/:id', element: <GroupLanding /> },
      { path: '/groups/:id/expenses/new', element: <AddExpensePage /> },
      { path: '/groups/:id/expenses/:expenseId', element: <p>Expense detail</p> },
      { path: '/groups/:id/expenses/:expenseId/edit', element: <EditExpensePage /> },
    ],
    { initialEntries, initialIndex: initialEntries.length - 1 },
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, router };
}

beforeEach(() => {
  vi.clearAllMocks();
  myPeople = [];
  editingExpense = null;
  const members = [member('ali', 'Ali'), member('sara', 'Sara'), member('omar', 'Omar')];
  group = {
    id: 'g1',
    name: 'Murree Trip',
    created_by: 'ali',
    join_code: 'ABC1234567',
    join_enabled: true,
    status: 'active',
    created_at: '2026-12-01T00:00:00Z',
    members,
    everyone: members,
  };
});

describe('Quick Add expense (2 screens)', () => {
  it('saves a simple bill with defaults, guards double-tap on Save, and Back from group page never reopens the form', async () => {
    const user = userEvent.setup();
    createMutate.mockImplementation((_e: NewExpense, opts?: { onSuccess?: () => void }) => {
      opts?.onSuccess?.();
    });
    const { router } = renderWizard();

    // Total amount is focused on open; no "Step x of 6"
    const total = screen.getByLabelText('Total amount');
    expect(total).toHaveFocus();
    expect(screen.queryByText(/Step \d+ of 6/)).not.toBeInTheDocument();

    // Typing incomplete amounts never crashes
    await user.type(total, '1000');
    expect(screen.getByText('Everyone (3) · about Rs 334 each')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Title'), 'Dinner');
    await user.click(screen.getByRole('radio', { name: 'Food' }));
    await user.click(screen.getByRole('button', { name: 'Review bill' }));

    // Review screen
    expect(screen.getByRole('heading', { name: 'Review bill' })).toBeInTheDocument();
    expect(screen.getByText('Rs 1,000')).toBeInTheDocument();

    // Double-tap Save -> only calls mutate once
    const saveBtn = screen.getByRole('button', { name: 'Save expense' });
    await user.dblClick(saveBtn);
    expect(createMutate).toHaveBeenCalledTimes(1);
    const saved = createMutate.mock.calls[0]?.[0] as NewExpense;
    expect(saved).toMatchObject({
      title: 'Dinner',
      subtotal: 1000,
      tax_amount: 0,
      service_charge: 0,
      tip_amount: 0,
      payers: [{ user_id: 'ali', amount: 1000 }],
      participants: ['ali', 'sara', 'omar'],
    });

    // Arrives on group page with billAdded flag and no discard prompt
    expect(await screen.findByText('Group page')).toBeInTheDocument();
    expect(screen.queryByText('Discard this bill?')).not.toBeInTheDocument();

    // Pressing Back from group page does NOT reopen the form or review screen
    await act(async () => {
      await router.navigate(-1);
    });
    expect(screen.queryByLabelText('Total amount')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Review bill' })).not.toBeInTheDocument();
  });

  it('supports Paid by single other payer, several payers, and cancelling changes in the sheet', async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.type(screen.getByLabelText('Total amount'), '1000');

    // Open Paid by sheet -> tap Sara -> closes immediately and shows "Sara"
    await user.click(screen.getByRole('button', { name: 'Paid by: You' }));
    const paidDialog = screen.getByRole('dialog', { name: 'Who paid?' });
    await user.click(within(paidDialog).getByRole('button', { name: /Sara/ }));
    expect(await screen.findByRole('button', { name: 'Paid by: Sara' })).toBeInTheDocument();

    // Open again -> Several people paid -> shows "You" (not "Ali (You)"), assign 600 and 400 -> Done
    await user.click(screen.getByRole('button', { name: 'Paid by: Sara' }));
    await user.click(screen.getByRole('button', { name: 'Several people paid' }));
    const multiDialog = screen.getByRole('dialog', { name: 'Who paid?' });
    expect(within(multiDialog).getByRole('checkbox', { name: 'You' })).toBeInTheDocument();
    expect(within(multiDialog).queryByText('Ali (You)')).not.toBeInTheDocument();
    const saraAmt = screen.getByLabelText('Amount Sara paid');
    await user.clear(saraAmt);
    await user.type(saraAmt, '600');
    await user.click(screen.getByRole('checkbox', { name: /Omar/ }));
    expect(screen.getByText('Rs 400 still to assign')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Amount Omar paid'), '400');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(
      await screen.findByRole('button', { name: 'Paid by: Sara and Omar' }),
    ).toBeInTheDocument();

    // Open again and cancel via Close (X) -> keeps "Sara and Omar"
    await user.click(screen.getByRole('button', { name: 'Paid by: Sara and Omar' }));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('button', { name: 'Paid by: Sara and Omar' })).toBeInTheDocument();
  });

  it('handles Shared by: remove 2 of 10, Clear all then pick 3, nobody error, and 11+ members sheet', async () => {
    const user = userEvent.setup();
    const ten = Array.from({ length: 10 }, (_, i) =>
      member(i === 0 ? 'ali' : `u${i}`, i === 0 ? 'Ali' : `Person ${i}`),
    );
    group = { ...group, members: ten, everyone: ten };
    const { unmount } = renderWizard();

    await user.type(screen.getByLabelText('Total amount'), '1200');
    expect(screen.getByText('Everyone (10) · Rs 120 each')).toBeInTheDocument();

    // Remove 2 of 10 -> 8 of 10 people · Rs 150 each
    await user.click(screen.getByRole('button', { name: 'Person 1' }));
    await user.click(screen.getByRole('button', { name: 'Person 2' }));
    expect(screen.getByText('8 of 10 people · Rs 150 each')).toBeInTheDocument();

    // Select all, then Clear all -> nobody selected -> error on Review bill
    await user.click(screen.getByRole('button', { name: 'Select all' }));
    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    await user.type(screen.getByLabelText('Title'), 'Lunch');
    await user.click(screen.getByRole('radio', { name: 'Food' }));
    await user.click(screen.getByRole('button', { name: 'Review bill' }));
    expect(screen.getByText('Choose at least one person')).toBeInTheDocument();

    // Pick 3 people -> 3 of 10 people · Rs 400 each
    await user.click(screen.getByRole('button', { name: 'Ali' }));
    await user.click(screen.getByRole('button', { name: 'Person 1' }));
    await user.click(screen.getByRole('button', { name: 'Person 2' }));
    expect(screen.getByText('3 of 10 people · Rs 400 each')).toBeInTheDocument();
    unmount();

    // 11 members -> 9 faces + "+2 more" opening SharedBySheet with search & Done
    const eleven = Array.from({ length: 11 }, (_, i) =>
      member(i === 0 ? 'ali' : `u${i}`, i === 0 ? 'Ali' : `Member ${i}`),
    );
    group = { ...group, members: eleven, everyone: eleven };
    renderWizard();
    await user.click(screen.getByRole('button', { name: /\+2 more/ }));
    const dialog = screen.getByRole('dialog', { name: 'Shared by' });
    await user.type(within(dialog).getByLabelText('Search members'), 'Member 10');
    await user.click(within(dialog).getByRole('checkbox', { name: /Member 10/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(await screen.findByText('10 of 11 people')).toBeInTheDocument();
  });

  it('asks before removing a person with a custom amount, and offers "Add Rs X as tax and service" on By item', async () => {
    const user = userEvent.setup();
    renderWizard();
    await user.type(screen.getByLabelText('Total amount'), '1000');

    // Custom split: enter amount for Sara, then try to remove Sara -> confirmation sheet
    await user.click(screen.getByRole('radio', { name: 'Custom' }));
    await user.type(screen.getByLabelText('Amount for Sara'), '400');
    await user.click(screen.getByRole('button', { name: 'Sara' }));
    expect(screen.getByRole('dialog', { name: 'Remove Sara?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.getByLabelText('Amount for Sara')).toHaveValue('400');

    // By item: no tax/service button before an item has a price
    await user.click(screen.getByRole('radio', { name: 'By item' }));
    expect(screen.queryByRole('button', { name: /as tax and service/ })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Item 1'), 'Pizza');
    await user.type(screen.getByLabelText('Price of item 1'), '520');
    expect(
      screen.getByText('Rs 480 left. Add another item, or add it as tax and service.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add Rs 480 as tax and service' }));
    expect(screen.getByLabelText('Item 2')).toHaveValue('Tax and service');
    expect(screen.getByLabelText('Price of item 2')).toHaveValue('480');
  });

  it('handles Back closing a sheet, second Back asking Discard, Back from Review, and Refresh on Review', async () => {
    const user = userEvent.setup();
    const { router, unmount } = renderWizard();

    await user.type(screen.getByLabelText('Total amount'), '900');
    await user.type(screen.getByLabelText('Title'), 'Tea');
    await user.click(screen.getByRole('radio', { name: 'Food' }));

    // Open Paid by sheet -> phone Back closes the sheet
    await user.click(screen.getByRole('button', { name: 'Paid by: You' }));
    expect(screen.getByRole('dialog', { name: 'Who paid?' })).toBeInTheDocument();
    await act(async () => {
      await router.navigate(-1);
    });
    expect(screen.queryByRole('dialog', { name: 'Who paid?' })).not.toBeInTheDocument();

    // Go to Review -> phone Back returns to Main with data kept
    await user.click(screen.getByRole('button', { name: 'Review bill' }));
    expect(screen.getByRole('heading', { name: 'Review bill' })).toBeInTheDocument();
    await act(async () => {
      await router.navigate(-1);
    });
    expect(screen.getByLabelText('Title')).toHaveValue('Tea');

    // Second Back on Main asks "Discard this bill?"
    await act(async () => {
      await router.navigate(-1);
    });
    expect(await screen.findByRole('dialog', { name: 'Discard this bill?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByLabelText('Title')).toHaveValue('Tea');
    unmount();

    // Refreshing directly on review history entry redirects to Main (not an empty review)
    renderWizard([{ pathname: '/groups/g1/expenses/new', state: { wizardStep: 'review' } }]);
    expect(await screen.findByLabelText('Total amount')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Review bill' })).not.toBeInTheDocument();
  });

  it('keeps saved tax when editing an old bill and saves unchanged amounts', async () => {
    const user = userEvent.setup();
    editingExpense = {
      id: 'e-old',
      group_id: 'g1',
      title: 'Old Dinner',
      expense_date: '2026-12-10',
      created_at: '2026-12-10T00:00:00Z',
      created_by: 'ali',
      split: 'equal',
      subtotal: 800,
      tax_amount: 150,
      service_charge: 50,
      tip_amount: 0,
      total_amount: 1000,
      status: 'open',
      category_id: 'c-food',
      category: { name: 'Food', icon: 'food' },
      payers: [{ user_id: 'ali', amount_paid: 1000, position: 1 }],
      shares: [
        {
          user_id: 'ali',
          share_amount: 500,
          position: 1,
          custom_amount: null,
          exact_numerator: 500,
          exact_denominator: 1,
        },
        {
          user_id: 'sara',
          share_amount: 500,
          position: 2,
          custom_amount: null,
          exact_numerator: 500,
          exact_denominator: 1,
        },
      ],
      debts: [],
    };
    changeMutate.mockImplementation((_arg: unknown, opts?: { onSuccess?: () => void }) => {
      opts?.onSuccess?.();
    });

    renderWizard(['/groups/g1/expenses/e-old', '/groups/g1/expenses/e-old/edit']);

    // Tax & Service charge fields are visible with saved values
    expect(screen.getByLabelText('Tax (GST)')).toHaveValue('150');
    expect(screen.getByLabelText('Service charge')).toHaveValue('50');

    await user.click(screen.getByRole('button', { name: 'Review bill' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(changeMutate).toHaveBeenCalledTimes(1));
    const arg = changeMutate.mock.calls[0]?.[0] as { proposed: Omit<NewExpense, 'group_id'> };
    expect(arg.proposed).toMatchObject({
      subtotal: 800,
      tax_amount: 150,
      service_charge: 50,
      tip_amount: 0,
    });
  });

  it('shows field-level errors on Review bill, focuses the first wrong field, and keeps typed data', async () => {
    const user = userEvent.setup();
    renderWizard();

    await user.type(screen.getByLabelText('Title'), 'Snacks');
    await user.click(screen.getByRole('button', { name: 'Review bill' }));

    expect(screen.getByText('Enter the total amount.')).toBeInTheDocument();
    expect(screen.getByText('Choose a category.')).toBeInTheDocument();
    expect(screen.getByLabelText('Total amount')).toHaveFocus();
    expect(screen.getByLabelText('Title')).toHaveValue('Snacks');
  });

  it('tells two people with the same real name apart by nickname or ••567', () => {
    const members = [member('ali', 'Ali'), member('u1', 'Bilal Khan'), member('u2', 'Bilal Khan')];
    group = { ...group, members, everyone: members };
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
        phone: '+923009876543',
        is_favorite: false,
        nickname: null,
        last_together_at: null,
        shares_group: true,
      },
    ];

    renderWizard();
    expect(screen.getByText('Bilal Office')).toBeInTheDocument();
    expect(screen.getByText('Bilal Khan ••543')).toBeInTheDocument();
  });
});

describe('useCreateExpense cache invalidation', () => {
  it('invalidates ["payments"] so Total pending refreshes after saving a bill', async () => {
    const { useCreateExpense } = await vi.importActual<typeof import('../hooks')>('../hooks');
    createExpenseApi.mockResolvedValue('e-new');
    const qc = new QueryClient();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    function Harness() {
      const create = useCreateExpense('g1');
      return (
        <button
          type="button"
          onClick={() =>
            create.mutate({
              group_id: 'g1',
              title: 'Tea',
              category_id: 'c-food',
              expense_date: '2026-12-29',
              split: 'equal',
              subtotal: 300,
              tax_amount: 0,
              service_charge: 0,
              tip_amount: 0,
              participants: ['ali', 'sara'],
              payers: [{ user_id: 'ali', amount: 300 }],
            })
          }
        >
          Trigger
        </button>
      );
    }

    render(
      <QueryClientProvider client={qc}>
        <Harness />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Trigger' }));
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['payments'] }));
  });
});
