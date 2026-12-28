import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Person } from '@/features/people/types';
import type { Group } from '../types';
import CreateGroupPage from './CreateGroupPage';
import GroupReadyPage from './GroupReadyPage';
import { PeoplePicker } from './PeoplePicker';

const mockCreateGroup = vi.fn();
const mockCreateGroupWithPeople = vi.fn();
const mockFetchPeopleICanAdd = vi.fn();
const mockFetchGroup = vi.fn();
const mockFetchMyPeople = vi.fn();

vi.mock('@/features/profile/hooks', () => ({
  useUserId: () => 'u-me',
  useMyProfile: () => ({
    data: {
      id: 'u-me',
      full_name: 'Manan',
      phone: '+923001111111',
      phone_verified: false,
      allow_direct_add: true,
      created_at: '2026-12-01T00:00:00Z',
    },
    isPending: false,
    isError: false,
  }),
  useUpdateProfile: () => ({
    mutate: vi.fn(),
    isPending: false,
    isError: false,
    isSuccess: false,
  }),
}));

vi.mock('@/features/people/hooks', () => ({
  useMyPeople: () => ({
    data: mockFetchMyPeople(),
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useDisplayName: () => ({
    format: (id: string, fallback: string) => {
      const p = (mockFetchMyPeople() as Person[]).find((x) => x.person_id === id);
      if (p?.nickname) return { main: p.nickname, secondary: p.full_name, realName: p.full_name };
      return { main: fallback, secondary: null, realName: fallback };
    },
  }),
}));

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    createGroup: (...args: unknown[]) => mockCreateGroup(...args),
    createGroupWithPeople: (...args: unknown[]) => mockCreateGroupWithPeople(...args),
    fetchPeopleICanAdd: (...args: unknown[]) => mockFetchPeopleICanAdd(...args),
    fetchGroup: (...args: unknown[]) => mockFetchGroup(...args),
  };
});

const PEOPLE: Person[] = [
  {
    person_id: 'u-ali',
    full_name: 'Ali Khan',
    phone: '+923002222222',
    is_favorite: true,
    nickname: 'Ali Office',
    last_together_at: '2026-12-20T00:00:00Z',
    shares_group: true,
  },
  {
    person_id: 'u-sara',
    full_name: 'Sara Ahmed',
    phone: '+923003333333',
    is_favorite: false,
    nickname: null,
    last_together_at: '2026-12-25T00:00:00Z',
    shares_group: true,
  },
  {
    person_id: 'u-omar',
    full_name: 'Omar Tariq',
    phone: null,
    is_favorite: false,
    nickname: null,
    last_together_at: null,
    shares_group: false,
  },
];

const BASE_GROUP: Group = {
  id: 'g-1',
  name: 'Murree Trip',
  created_by: 'u-me',
  join_code: 'ABCDEFGH23',
  join_enabled: true,
  status: 'active',
  created_at: '2026-12-28T00:00:00Z',
  members: [
    {
      user_id: 'u-me',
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
      added_by: 'u-me',
      added_at: '2026-12-28T00:00:00Z',
      add_answered_at: null,
      removed_by: null,
      profile: { full_name: 'Ali Khan', phone: '+923002222222' },
    },
  ],
  everyone: [],
};
BASE_GROUP.everyone = BASE_GROUP.members;

function renderWithQuery(
  ui: React.ReactElement,
  initialEntries: (string | { pathname: string; state?: unknown })[] = ['/'],
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockFetchMyPeople.mockReturnValue(PEOPLE);
  mockFetchPeopleICanAdd.mockResolvedValue([
    { person_id: 'u-ali', status: 'ok' },
    { person_id: 'u-sara', status: 'setting_off' },
    { person_id: 'u-omar', status: 'no_shared_group' },
  ]);
  mockFetchGroup.mockResolvedValue(BASE_GROUP);
});

describe('PeoplePicker', () => {
  it('shares selection state across sections, supports search, and disables ineligible people with reasons', () => {
    const toggled: string[] = [];
    const selected = new Set<string>(['u-ali']);
    const statuses = new Map<string, string>([
      ['u-ali', 'ok'],
      ['u-sara', 'setting_off'],
      ['u-omar', 'no_shared_group'],
    ]);

    render(
      <PeoplePicker
        people={PEOPLE}
        statuses={statuses}
        selected={selected}
        onToggle={(id) => toggled.push(id)}
      />,
    );

    // Ali appears in Favourites AND All people — both checkboxes reflect the same selected state.
    const aliBoxes = screen.getAllByLabelText('Ali Office') as HTMLInputElement[];
    expect(aliBoxes.length).toBe(2);
    expect(aliBoxes.every((b) => b.checked)).toBe(true);

    // Real name is shown below nickname.
    expect(screen.getAllByText('Ali Khan').length).toBeGreaterThan(0);

    // Ineligible people show exact plain-word reasons and are disabled.
    expect(
      screen.getAllByText("Doesn't allow direct adding. Share the QR or ID instead.").length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText("You don't share a group with this person any more."),
    ).toBeInTheDocument();

    // Tapping remove chip calls onToggle('u-ali').
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ali Office' }));
    expect(toggled).toEqual(['u-ali']);

    // Search filters to a flat list without duplicates.
    fireEvent.change(screen.getByLabelText('Search people'), { target: { value: 'Ali' } });
    expect(screen.getAllByLabelText('Ali Office')).toHaveLength(1);
  });
});

describe('CreateGroupPage & GroupReadyPage', () => {
  it('calls createGroup (legacy RPC) when nobody is selected', async () => {
    mockCreateGroup.mockResolvedValue('g-1');
    renderWithQuery(
      <Routes>
        <Route path="/groups/new" element={<CreateGroupPage />} />
        <Route path="/groups/:id/ready" element={<GroupReadyPage />} />
      </Routes>,
      ['/groups/new'],
    );

    fireEvent.change(screen.getByLabelText(/Group name/i), { target: { value: 'Murree Trip' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }));

    await waitFor(() => expect(mockCreateGroup).toHaveBeenCalledWith('Murree Trip'));
    expect(mockCreateGroupWithPeople).not.toHaveBeenCalled();
  });

  it('calls createGroupWithPeople with UUIDs only (never nicknames) and shows both Added and Couldn’t add on Ready screen', async () => {
    mockCreateGroupWithPeople.mockResolvedValue({
      group_id: 'g-1',
      results: [
        { person_id: 'u-ali', status: 'ok' },
        { person_id: 'u-sara', status: 'limit_reached' },
      ],
    });
    renderWithQuery(
      <Routes>
        <Route path="/groups/new" element={<CreateGroupPage />} />
        <Route path="/groups/:id/ready" element={<GroupReadyPage />} />
      </Routes>,
      ['/groups/new'],
    );

    const aliBoxes = await screen.findAllByLabelText('Ali Office');
    fireEvent.change(screen.getByLabelText(/Group name/i), { target: { value: 'Murree Trip' } });
    const firstAli = aliBoxes[0];
    expect(firstAli).toBeDefined();
    if (firstAli) fireEvent.click(firstAli);
    fireEvent.click(screen.getByRole('button', { name: 'Create group & add 1' }));

    await waitFor(() =>
      expect(mockCreateGroupWithPeople).toHaveBeenCalledWith('Murree Trip', ['u-ali']),
    );
    // Verify nickname is never sent to server.
    const serialized = JSON.stringify(mockCreateGroupWithPeople.mock.calls);
    expect(serialized).not.toContain('Ali Office');

    // Ready screen shows BOTH added and not-added (with limit_reached message).
    expect(await screen.findByText('Added (1)')).toBeInTheDocument();
    expect(screen.getByText("Couldn't add (1)")).toBeInTheDocument();
    expect(
      screen.getByText("You've reached 100 adds for today. Try again later."),
    ).toBeInTheDocument();
  });

  it('does not submit on Enter in Search people, but still submits on Enter in Group name', async () => {
    const user = userEvent.setup();
    mockCreateGroup.mockResolvedValue('g-1');
    renderWithQuery(
      <Routes>
        <Route path="/groups/new" element={<CreateGroupPage />} />
        <Route path="/groups/:id/ready" element={<GroupReadyPage />} />
      </Routes>,
      ['/groups/new'],
    );

    const nameInput = screen.getByLabelText(/Group name/i);
    await user.type(nameInput, 'Murree Trip');

    const searchInput = await screen.findByLabelText('Search people');
    await user.type(searchInput, 'Ali{Enter}');
    expect(mockCreateGroup).not.toHaveBeenCalled();
    expect(mockCreateGroupWithPeople).not.toHaveBeenCalled();

    await user.type(nameInput, '{Enter}');
    await waitFor(() => expect(mockCreateGroup).toHaveBeenCalledWith('Murree Trip'));
  });
});
