import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PairBalance, Payment, Settlement } from '@/features/payments/types';
import { displayName, sameNameKeys } from '@/features/people/people';
import type { Person } from '@/features/people/types';
import type { Group, GroupMember } from '../types';
import HomePage from './HomePage';

const ok = <T,>(data: T) => ({ status: 'success', data, isPending: false, isError: false });
const member = (user_id: string, hidden_at: string | null = null): GroupMember => ({
  user_id,
  role: 'member',
  status: 'active',
  joined_at: '2026-12-01T00:00:00Z',
  hidden_at,
  profile: { full_name: user_id === 'me' ? 'Ali Khan' : 'Sara', phone: null },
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
  useMyOverview: () => ({
    balances: ok(pairs),
    waiting: ok(waiting),
    settlements: ok(settlements),
  }),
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
    prefetched.length = 0;
    pairs = [];
    waiting = [];
    settlements = [];
    myPeople = [];
    myGroups = [
      group('g1', 'Office lunch', false, 'active'),
      group('g2', 'Murree Trip', true, 'archived'),
    ];
  });

  it('leaves out groups I hid, and shows them on request', async () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
    expect(screen.getByText('Office lunch')).toBeInTheDocument();
    // With no totals yet, Home still shows a People link when I have group members
    expect(screen.getByRole('link', { name: 'People' })).toHaveAttribute('href', '/people');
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

    // Total with each person lists Sara with Waiting and has a See all link to /people
    const peopleSection = screen.getByRole('region', { name: 'Total with each person' });
    expect(within(peopleSection).getByRole('link', { name: 'See all' })).toHaveAttribute(
      'href',
      '/people',
    );
    expect(within(peopleSection).getByRole('link', { name: /Sara/ })).toHaveAttribute(
      'href',
      '/people/sara',
    );
    expect(within(peopleSection).getByText('Waiting')).toBeInTheDocument();

    // Both group cards show Waiting because the pending settlement includes them
    const groupsSection = screen.getByRole('region', { name: 'Your groups' });
    expect(within(groupsSection).getAllByText('Waiting')).toHaveLength(2);
  });
});
