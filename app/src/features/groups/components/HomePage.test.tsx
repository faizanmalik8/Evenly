import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PairBalance, Payment, Settlement } from '@/features/payments/types';
import { displayName, sameNameKeys } from '@/features/people/people';
import type { Person } from '@/features/people/types';
import type { Group, GroupMember } from '../types';
import HomePage from './HomePage';

const refetchBalances = vi.fn();
const refetchWaiting = vi.fn();
const refetchSettlements = vi.fn();
const ok = <T,>(data: T, refetch = vi.fn()) => ({
  status: 'success' as const,
  data,
  isSuccess: true,
  isPending: false,
  isError: false,
  refetch,
});
const member = (
  user_id: string,
  hidden_at: string | null = null,
  full_name?: string,
): GroupMember => ({
  user_id,
  role: 'member',
  status: 'active',
  joined_at: '2026-12-01T00:00:00Z',
  hidden_at,
  profile: { full_name: full_name ?? (user_id === 'me' ? 'Ali Khan' : 'Sara'), phone: null },
});
const group = (id: string, name: string, hidden: boolean, status: Group['status']): Group => {
  const members = [member('me', hidden ? '2026-12-18T00:00:00Z' : null), member('sara')];
  return {
    id,
    name,
    created_by: 'me',
    join_code: 'ABC123',
    join_enabled: true,
    status,
    created_at: '2026-12-01T00:00:00Z',
    members,
    everyone: members,
  };
};

let pairs: PairBalance[] = [];
let waiting: Payment[] = [];
let settlements: Settlement[] = [];
let myGroups: Group[] = [];
let myPeople: Person[] = [];
let overviewOverride: {
  balances: unknown;
  waiting: unknown;
  settlements: unknown;
} | null = null;

vi.mock('@/features/profile/hooks', () => ({
  useUserId: () => 'me',
  useMyProfile: () => ok({ full_name: 'Ali Khan' }),
}));
vi.mock('@/features/people/hooks', () => ({
  useDisplayName: () => {
    const sameNames = sameNameKeys(myPeople);
    return {
      people: myPeople,
      sameNames,
      format: (personId: string, fallback: string) =>
        displayName(personId, fallback, myPeople, 'me', sameNames),
    };
  },
}));
vi.mock('@/features/payments/hooks', () => ({
  useMyOverview: () =>
    overviewOverride ?? {
      balances: ok(pairs, refetchBalances),
      waiting: ok(waiting, refetchWaiting),
      settlements: ok(settlements, refetchSettlements),
    },
}));
const prefetched: string[] = [];
vi.mock('@/app/prefetch', () => ({
  prefetchGroup: (_qc: unknown, id: string) => prefetched.push(id),
}));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }));
vi.mock('../hooks', () => ({
  useMyGroups: () => ok(myGroups),
}));

describe('Home: hidden groups and Total view', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prefetched.length = 0;
    pairs = [];
    waiting = [];
    settlements = [];
    myPeople = [];
    overviewOverride = null;
    myGroups = [
      group('g1', 'Office lunch', false, 'active'),
      group('g2', 'Murree Trip', true, 'archived'),
    ];
  });

  it('leaves out groups I hid, hides Total with each person when nobody is open, and removes the old People card', async () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
    expect(screen.getByText('Office lunch')).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Total with each person' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'People' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'See all' })).not.toBeInTheDocument();
    expect(screen.queryByText('Murree Trip')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show hidden groups (1)' }));
    expect(screen.getByText('Murree Trip')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Hide hidden groups' }));
    expect(screen.queryByText('Murree Trip')).not.toBeInTheDocument();
    // the visible group's bills and balances are loaded ahead; the hidden one is not
    expect([...new Set(prefetched)]).toEqual(['g1']);
  });

  it('shows per-person totals, updates summary cards, and marks group card Waiting for pending settlement', () => {
    myGroups = [group('g1', 'Dinner', false, 'active'), group('g2', 'Murree', false, 'active')];
    // me < sara: -500 means sara owes me 500 in g1; +200 means me owes sara 200 in g2 -> net sara owes me 300
    pairs = [
      { group_id: 'g1', user_a: 'me', user_b: 'sara', a_owes_b: -500 },
      { group_id: 'g2', user_a: 'me', user_b: 'sara', a_owes_b: 200 },
    ];
    settlements = [
      {
        id: 's1',
        payer_id: 'sara',
        receiver_id: 'me',
        payer_name: 'Sara',
        receiver_name: 'Ali Khan',
        amount: 300,
        from_method: null,
        to_method: null,
        note: null,
        status: 'pending',
        reject_reason: null,
        created_at: '2026-12-28T10:00:00Z',
        responded_at: null,
        lines: [
          {
            group_id: 'g1',
            group_name: 'Dinner',
            debtor_id: 'sara',
            creditor_id: 'me',
            amount: 500,
          },
          {
            group_id: 'g2',
            group_name: 'Murree',
            debtor_id: 'me',
            creditor_id: 'sara',
            amount: 200,
          },
        ],
      },
    ];

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    // Summary cards use per-person net totals: You owe Rs 0, You are owed Rs 300
    expect(screen.getByText('Rs 0')).toBeInTheDocument();
    expect(screen.getByText('Rs 300')).toBeInTheDocument();

    // Waiting confirmation banner links to /people/sara
    expect(
      screen.getByRole('link', { name: '1 payment is waiting for you to confirm' }),
    ).toHaveAttribute('href', '/people/sara');

    // Total with each person lists Sara with Waiting, with no See all or View all link (<= 3 people)
    const peopleSection = screen.getByRole('region', { name: 'Total with each person' });
    expect(within(peopleSection).queryByRole('link', { name: 'See all' })).not.toBeInTheDocument();
    expect(within(peopleSection).queryByRole('link', { name: /View all/ })).not.toBeInTheDocument();
    expect(within(peopleSection).getByRole('link', { name: /Sara/ })).toHaveAttribute(
      'href',
      '/people/sara',
    );
    expect(within(peopleSection).getByText('Waiting')).toBeInTheDocument();

    // Both group cards show Waiting because the pending settlement includes them
    const groupsSection = screen.getByRole('region', { name: 'Your groups' });
    expect(within(groupsSection).getAllByText('Waiting')).toHaveLength(2);
  });

  it('caps Home open balances at 3, shows View all N balances, and keeps summary totals counting everyone', () => {
    const members = [
      member('me', null, 'Ali Khan'),
      member('u1', null, 'Bilal'),
      member('u2', null, 'Danish'),
      member('u3', null, 'Farhan'),
      member('u4', null, 'Hamza'),
      member('u5', null, 'Zain'),
    ];
    myGroups = [
      {
        id: 'g1',
        name: 'Trip',
        created_by: 'me',
        join_code: 'ABC123',
        join_enabled: true,
        status: 'active',
        created_at: '2026-12-01T00:00:00Z',
        members,
        everyone: members,
      },
    ];
    // me owes u1 (500) and u2 (400) -> You owe Rs 900
    // u3 (300), u4 (200), u5 (100) owe me -> You are owed Rs 600
    pairs = [
      { group_id: 'g1', user_a: 'me', user_b: 'u1', a_owes_b: 500 },
      { group_id: 'g1', user_a: 'me', user_b: 'u2', a_owes_b: 400 },
      { group_id: 'g1', user_a: 'me', user_b: 'u3', a_owes_b: -300 },
      { group_id: 'g1', user_a: 'me', user_b: 'u4', a_owes_b: -200 },
      { group_id: 'g1', user_a: 'me', user_b: 'u5', a_owes_b: -100 },
    ];

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    // Summary cards still count all 5 people (not just the 3 shown)
    expect(screen.getByText('Rs 900')).toBeInTheDocument();
    expect(screen.getByText('Rs 600')).toBeInTheDocument();

    const peopleSection = screen.getByRole('region', { name: 'Total with each person' });
    expect(within(peopleSection).getAllByRole('listitem')).toHaveLength(3);
    expect(
      within(peopleSection).getByRole('link', { name: 'View all 5 balances' }),
    ).toHaveAttribute('href', '/people');
    expect(
      within(peopleSection).queryByRole('button', { name: /Show settled people/ }),
    ).not.toBeInTheDocument();
  });

  it('shows placeholders while balances load, "—" with Try again on failure, and real Rs 0 once loaded', async () => {
    // Loading with no data -> placeholders, NOT Rs 0
    overviewOverride = {
      balances: {
        status: 'pending',
        data: undefined,
        isSuccess: false,
        isPending: true,
        isError: false,
        refetch: refetchBalances,
      },
      waiting: ok([], refetchWaiting),
      settlements: ok([], refetchSettlements),
    };
    const { unmount: unmountLoading } = render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
    expect(screen.getAllByLabelText('Loading balance')).toHaveLength(2);
    expect(screen.queryByText('Rs 0')).not.toBeInTheDocument();
    unmountLoading();

    // Error with no data -> "—", "Couldn't load balances", and Try again calls refetch
    overviewOverride = {
      balances: {
        status: 'error',
        data: undefined,
        isSuccess: false,
        isPending: false,
        isError: true,
        refetch: refetchBalances,
      },
      waiting: ok([], refetchWaiting),
      settlements: ok([], refetchSettlements),
    };
    const { unmount: unmountError } = render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
    expect(screen.getAllByText('—')).toHaveLength(2);
    expect(screen.queryByText('Rs 0')).not.toBeInTheDocument();
    expect(screen.getByText("Couldn't load balances")).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refetchBalances).toHaveBeenCalledOnce();
    unmountError();

    // Real zero once loaded
    overviewOverride = null;
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
    expect(screen.getAllByText('Rs 0')).toHaveLength(2);
  });
});
