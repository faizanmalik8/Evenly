import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Group } from '@/features/groups/types';
import type { PairBalance, Payment, Settlement } from '@/features/payments/types';
import type { Person } from '../types';
import PeoplePage from './PeoplePage';

vi.mock('@/features/profile/hooks', () => ({
  useUserId: () => 'u-me',
}));

const mockRefetchGroups = vi.fn();
const mockRefetchBalances = vi.fn();
const mockRefetchWaiting = vi.fn();
const mockRefetchSettlements = vi.fn();

const okQuery = <T,>(data: T, refetch = vi.fn()) => ({
  status: 'success' as const,
  data,
  isSuccess: true,
  isPending: false,
  isError: false,
  refetch,
});

const mockGroupsQuery = vi.fn();
const mockOverviewQuery = vi.fn();

vi.mock('@/features/groups/hooks', () => ({
  useMyGroups: () => mockGroupsQuery(),
}));

vi.mock('@/features/payments/hooks', () => ({
  useMyOverview: () => mockOverviewQuery(),
}));

const fetchMyPeopleMock = vi.fn<() => Promise<Person[]>>();
const setPersonFavoriteMock = vi.fn<(personId: string, on: boolean) => Promise<void>>();

vi.mock('../api', () => ({
  fetchMyPeople: () => fetchMyPeopleMock(),
  setPersonFavorite: (personId: string, on: boolean) => setPersonFavoriteMock(personId, on),
  setPersonNickname: vi.fn(),
}));

const makePerson = (
  overrides: Partial<Person> & { person_id: string; full_name: string },
): Person => ({
  phone: null,
  is_favorite: false,
  nickname: null,
  last_together_at: null,
  shares_group: true,
  ...overrides,
});

function renderPeople() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/people']}>
        <Routes>
          <Route path="/people" element={<PeoplePage />} />
          <Route path="/people/:userId" element={<div>Person screen opened</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PeoplePage (/people)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGroupsQuery.mockReturnValue(okQuery<Group[]>([], mockRefetchGroups));
    mockOverviewQuery.mockReturnValue({
      balances: okQuery<PairBalance[]>([], mockRefetchBalances),
      waiting: okQuery<Payment[]>([], mockRefetchWaiting),
      settlements: okQuery<Settlement[]>([], mockRefetchSettlements),
    });
  });

  it('shows empty state with Create group and Join group links when list is empty', async () => {
    fetchMyPeopleMock.mockResolvedValue([]);
    renderPeople();
    expect(
      await screen.findByText(
        'No people yet. Create or join a group, and its members will appear here.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create group' })).toHaveAttribute(
      'href',
      '/groups/new',
    );
    expect(screen.getByRole('link', { name: 'Join group' })).toHaveAttribute('href', '/join');
  });

  it('shows Favourites and Recent sections, searches flat, and clears search', async () => {
    fetchMyPeopleMock.mockResolvedValue([
      makePerson({
        person_id: 'p1',
        full_name: 'Ali Khan',
        nickname: 'Office Ali',
        phone: '+923001234567',
        is_favorite: true,
        last_together_at: '2026-12-28T10:00:00Z',
      }),
      makePerson({
        person_id: 'p2',
        full_name: 'Sara Ahmed',
        phone: '+923219876543',
        last_together_at: '2026-12-27T10:00:00Z',
      }),
    ]);

    renderPeople();
    const favs = await screen.findByRole('region', { name: 'Favourites' });
    expect(within(favs).getByText('Office Ali')).toBeInTheDocument();
    expect(within(favs).getByText('Ali Khan')).toBeInTheDocument();

    const recent = screen.getByRole('region', { name: 'Recent' });
    expect(within(recent).getByText('Sara Ahmed')).toBeInTheDocument();
    // Everyone is already in Favourites or Recent, so All people is hidden
    expect(screen.queryByRole('region', { name: 'All people' })).not.toBeInTheDocument();

    // Search by phone
    const search = screen.getByLabelText('Search people');
    await userEvent.type(search, '9876');
    expect(screen.queryByRole('region', { name: 'Favourites' })).not.toBeInTheDocument();
    expect(screen.getByText('Sara Ahmed')).toBeInTheDocument();
    expect(screen.queryByText('Office Ali')).not.toBeInTheDocument();

    // No match + clear search
    await userEvent.clear(search);
    await userEvent.type(search, 'nobody-here');
    expect(screen.getByText('No one found')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByRole('region', { name: 'Favourites' })).toBeInTheDocument();
  });

  it('tapping the star does not open the person page, flips optimistically, and rolls back on 50-limit error', async () => {
    fetchMyPeopleMock.mockResolvedValue([
      makePerson({
        person_id: 'p1',
        full_name: 'Sara Ahmed',
        last_together_at: '2026-12-27T10:00:00Z',
      }),
    ]);
    let rejectSave!: (err: Error) => void;
    setPersonFavoriteMock.mockImplementation(
      () =>
        new Promise<void>((_res, rej) => {
          rejectSave = rej;
        }),
    );

    renderPeople();
    const starBtn = await screen.findByRole('button', { name: 'Add Sara Ahmed to favourites' });
    await userEvent.click(starBtn);

    // Did NOT navigate to /people/p1
    expect(screen.queryByText('Person screen opened')).not.toBeInTheDocument();
    // Flipped immediately to pressed
    expect(
      screen.getByRole('button', { name: 'Remove Sara Ahmed from favourites' }),
    ).toHaveAttribute('aria-pressed', 'true');

    // Server refuses with 50 limit -> rolls back and shows error
    rejectSave(new Error('You can have up to 50 favourites. Remove one first.'));
    expect(
      await screen.findByText('You can have up to 50 favourites. Remove one first.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Sara Ahmed to favourites' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('asks before removing the last saved marker from someone I no longer share a group with', async () => {
    fetchMyPeopleMock.mockResolvedValue([
      makePerson({
        person_id: 'p-old',
        full_name: 'Ali Khan',
        is_favorite: true,
        nickname: null,
        shares_group: false,
      }),
    ]);
    setPersonFavoriteMock.mockResolvedValue();

    renderPeople();
    const starBtn = await screen.findByRole('button', { name: 'Remove Ali Khan from favourites' });
    await userEvent.click(starBtn);

    expect(
      screen.getByText(
        "You don't share a group with Ali Khan anymore. If you remove them, you can't add them back until you share a group again.",
      ),
    ).toBeInTheDocument();
    expect(setPersonFavoriteMock).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(setPersonFavoriteMock).toHaveBeenCalledWith('p-old', false);
  });

  it('has no back button and shows each person’s balance in sections and search results', async () => {
    const g1: Group = {
      id: 'g1',
      name: 'Dinner',
      created_by: 'u-me',
      join_code: 'ABC123',
      join_enabled: true,
      status: 'active',
      created_at: '2026-12-01T00:00:00Z',
      members: [],
      everyone: [],
    };
    const g2: Group = { ...g1, id: 'g2', name: 'Murree' };
    mockGroupsQuery.mockReturnValue(okQuery([g1, g2]));
    mockOverviewQuery.mockReturnValue({
      balances: okQuery<PairBalance[]>([
        // p1 < u-me: a_owes_b = -400 means u-me owes p1 Rs 400
        { group_id: 'g1', user_a: 'p1', user_b: 'u-me', a_owes_b: -400 },
        // p2 < u-me: a_owes_b = 300 means p2 owes u-me Rs 300
        { group_id: 'g1', user_a: 'p2', user_b: 'u-me', a_owes_b: 300 },
        // p3: +200 in g1 and -200 in g2 -> Even, settle up
        { group_id: 'g1', user_a: 'p3', user_b: 'u-me', a_owes_b: 200 },
        { group_id: 'g2', user_a: 'p3', user_b: 'u-me', a_owes_b: -200 },
      ]),
      waiting: okQuery<Payment[]>([]),
      settlements: okQuery<Settlement[]>([]),
    });
    fetchMyPeopleMock.mockResolvedValue([
      makePerson({
        person_id: 'p1',
        full_name: 'Ali Khan',
        is_favorite: true,
        last_together_at: '2026-12-28T10:00:00Z',
      }),
      makePerson({
        person_id: 'p2',
        full_name: 'Sara Ahmed',
        last_together_at: '2026-12-27T10:00:00Z',
      }),
      makePerson({
        person_id: 'p3',
        full_name: 'Omar Tariq',
        last_together_at: '2026-12-26T10:00:00Z',
      }),
      makePerson({
        person_id: 'p4',
        full_name: 'Zain Malik',
        last_together_at: '2026-12-25T10:00:00Z',
      }),
    ]);

    renderPeople();
    const oweBadge = await screen.findByText('You owe Rs 400');
    expect(oweBadge).toBeInTheDocument();
    // Badge lives inside the text column directly under the name (not beside it)
    const aliName = screen.getByText('Ali Khan');
    expect(aliName.parentElement?.contains(oweBadge)).toBe(true);
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    expect(screen.getByText('Owes you Rs 300')).toBeInTheDocument();
    expect(screen.getByText('Even, settle up')).toBeInTheDocument();
    expect(screen.getByText('All settled')).toBeInTheDocument();

    // Balance also appears in search results
    await userEvent.type(screen.getByLabelText('Search people'), 'Sara');
    expect(screen.getByText('Owes you Rs 300')).toBeInTheDocument();
  });

  it('still shows people without any balance or "All settled" while balances are loading or failed', async () => {
    fetchMyPeopleMock.mockResolvedValue([
      makePerson({
        person_id: 'p1',
        full_name: 'Ali Khan',
        last_together_at: '2026-12-28T10:00:00Z',
      }),
    ]);

    // Loading state
    mockOverviewQuery.mockReturnValue({
      balances: {
        status: 'pending',
        data: undefined,
        isSuccess: false,
        isPending: true,
        isError: false,
        refetch: mockRefetchBalances,
      },
      waiting: okQuery<Payment[]>([], mockRefetchWaiting),
      settlements: okQuery<Settlement[]>([], mockRefetchSettlements),
    });
    const { unmount } = renderPeople();
    expect(await screen.findByText('Ali Khan')).toBeInTheDocument();
    expect(screen.queryByText('All settled')).not.toBeInTheDocument();
    expect(screen.queryByText("Couldn't load balances")).not.toBeInTheDocument();
    unmount();

    // Error state -> shows people, no "All settled", plus "Couldn't load balances" and Try again
    mockOverviewQuery.mockReturnValue({
      balances: {
        status: 'error',
        data: undefined,
        isSuccess: false,
        isPending: false,
        isError: true,
        refetch: mockRefetchBalances,
      },
      waiting: okQuery<Payment[]>([], mockRefetchWaiting),
      settlements: okQuery<Settlement[]>([], mockRefetchSettlements),
    });
    renderPeople();
    expect(await screen.findByText('Ali Khan')).toBeInTheDocument();
    expect(screen.queryByText('All settled')).not.toBeInTheDocument();
    expect(screen.getByText("Couldn't load balances")).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRefetchBalances).toHaveBeenCalledOnce();
  });
});
