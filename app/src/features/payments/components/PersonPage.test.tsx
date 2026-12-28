import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Group, GroupMember } from '@/features/groups/types';
import { displayName, sameNameKeys } from '@/features/people/people';
import type { Person } from '@/features/people/types';
import type { PairBalance, Payment, Settlement } from '../types';
import PersonPage from './PersonPage';

const ME = '11111111-1111-4111-8111-111111111111';
const BILAL = '22222222-2222-4222-8222-222222222222';
const STRANGER = '99999999-9999-4999-8999-999999999999';

const ok = <T,>(data: T) => ({ status: 'success', data, isPending: false, isError: false });

let groups: Group[] = [];
let pairs: PairBalance[] = [];
let waiting: Payment[] = [];
let settlements: Settlement[] = [];
let peopleList: Person[] = [];
let peoplePending = false;
let peopleError = false;
const bilalMethod = {
  id: 'm-bilal',
  user_id: BILAL,
  type: 'bank' as const,
  title: 'HBL',
  account_holder: 'Bilal Ahmed',
  account_number: 'PK00HBL1234',
  is_default: true,
  created_at: '2026-12-01T00:00:00Z',
};
let theirMethods = [bilalMethod];

const invalidateQueries = vi.fn();
const requestMutate = vi.fn();
const cancelMutate = vi.fn();
const respondMutate = vi.fn();
const respondMutateAsync = vi.fn();

const requestState = {
  mutate: requestMutate,
  reset: vi.fn(),
  isPending: false,
  isError: false,
  error: null as unknown,
};
const cancelState = {
  mutate: cancelMutate,
  reset: vi.fn(),
  isPending: false,
  isError: false,
  error: null as unknown,
};
const respondState = {
  mutate: respondMutate,
  mutateAsync: respondMutateAsync,
  reset: vi.fn(),
  isPending: false,
  isError: false,
  error: null as unknown,
  variables: undefined as { confirm?: boolean } | undefined,
};

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries }),
  useQuery: () => ok(theirMethods),
}));

vi.mock('@/features/profile/hooks', () => ({
  useUserId: () => ME,
  usePaymentMethods: () =>
    ok([
      {
        id: 'm-me',
        user_id: ME,
        type: 'jazzcash',
        title: 'My JazzCash',
        account_holder: 'Manan',
        account_number: '03001234567',
        is_default: true,
        created_at: '2026-12-01T00:00:00Z',
      },
    ]),
}));

vi.mock('@/features/groups/hooks', () => ({
  groupKeys: { all: ['groups'] },
  useMyGroups: () => ok(groups),
}));

vi.mock('@/features/expenses/hooks', () => ({
  expenseKeys: { all: ['expenses'] },
}));

vi.mock('@/features/people/hooks', () => ({
  peopleKeys: { all: ['people'], list: (me: string) => ['people', me] },
  useMyPeople: () => ({
    status: peoplePending ? 'pending' : peopleError ? 'error' : 'success',
    data: peoplePending || peopleError ? undefined : peopleList,
    isPending: peoplePending,
    isError: peopleError,
  }),
  useDisplayName: () => {
    const list = peoplePending || peopleError ? [] : peopleList;
    const sameNames = sameNameKeys(list);
    return {
      people: list,
      sameNames,
      format: (personId: string, fallback: string) =>
        displayName(personId, fallback, list, ME, sameNames),
    };
  },
  useToggleFavorite: () => ({ mutate: vi.fn(), isPending: false }),
  useSetNickname: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
}));

vi.mock('../hooks', () => ({
  paymentKeys: { all: ['payments'] },
  useMyOverview: () => ({
    balances: ok(pairs),
    waiting: ok(waiting),
    settlements: ok(settlements),
  }),
  usePersonLiveUpdates: vi.fn(),
  useRequestSettlement: () => requestState,
  useCancelSettlement: () => cancelState,
  useRespondSettlement: () => respondState,
}));

const member = (user_id: string, full_name: string, phone: string | null = null): GroupMember => ({
  user_id,
  role: 'member',
  status: 'active',
  joined_at: '2026-12-01T00:00:00Z',
  hidden_at: null,
  profile: { full_name, phone },
});

const makeGroup = (id: string, name: string, status: Group['status'] = 'active'): Group => {
  const members = [member(ME, 'Manan'), member(BILAL, 'Bilal', '+923009876543')];
  return {
    id,
    name,
    created_by: ME,
    join_code: 'ABC1234567',
    join_enabled: true,
    status,
    created_at: '2026-12-01T00:00:00Z',
    members,
    everyone: members,
  };
};

const makeSettlement = (overrides: Partial<Settlement> = {}): Settlement => ({
  id: 's-1',
  payer_id: BILAL,
  receiver_id: ME,
  payer_name: 'Bilal',
  receiver_name: 'Manan',
  amount: 300,
  from_method: 'Bilal JazzCash · 0300',
  to_method: 'My JazzCash · 03001234567',
  note: 'sent',
  status: 'pending',
  reject_reason: null,
  created_at: '2026-12-28T10:00:00Z',
  responded_at: null,
  lines: [
    {
      group_id: 'g-dinner',
      group_name: 'Dinner',
      debtor_id: BILAL,
      creditor_id: ME,
      amount: 500,
    },
    {
      group_id: 'g-murree',
      group_name: 'Murree',
      debtor_id: ME,
      creditor_id: BILAL,
      amount: 200,
    },
  ],
  ...overrides,
});

function renderAt(userId: string) {
  return render(
    <MemoryRouter initialEntries={[`/people/${userId}`]}>
      <Routes>
        <Route path="/people/:userId" element={<PersonPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('PersonPage (/people/:userId)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    groups = [makeGroup('g-dinner', 'Dinner'), makeGroup('g-murree', 'Murree')];
    pairs = [];
    waiting = [];
    settlements = [];
    peopleList = [];
    peoplePending = false;
    peopleError = false;
    theirMethods = [bilalMethod];
    requestState.isPending = false;
    requestState.isError = false;
    requestState.error = null;
    cancelState.isPending = false;
    respondState.isPending = false;
    respondState.isError = false;
    respondState.error = null;
    respondState.variables = undefined;
  });

  it('shows Person not found for my own id, invalid id, or a stranger', () => {
    const { unmount } = renderAt(ME);
    expect(screen.getByText('Person not found')).toBeInTheDocument();
    unmount();

    const r2 = renderAt('not-a-valid-id');
    expect(screen.getByText('Person not found')).toBeInTheDocument();
    r2.unmount();

    renderAt(STRANGER);
    expect(screen.getByText('Person not found')).toBeInTheDocument();
  });

  it('shows I paid button with fixed amount when I owe, and refreshes on total changed error', async () => {
    // ME < BILAL: a_owes_b > 0 means ME owes BILAL
    pairs = [
      { group_id: 'g-dinner', user_a: ME, user_b: BILAL, a_owes_b: 500 },
      { group_id: 'g-murree', user_a: ME, user_b: BILAL, a_owes_b: -200 },
    ];
    requestMutate.mockImplementation((_arg, opts) => {
      opts?.onError?.(new Error('The total has changed. Check it and try again.'));
    });

    renderAt(BILAL);
    expect(screen.getByText('You owe Bilal Rs 300')).toBeInTheDocument();
    expect(screen.getByText('HBL')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'I paid Rs 300' }));

    const dialog = screen.getByRole('dialog', { name: 'I paid Bilal' });
    expect(within(dialog).getByText('Full total amount (fixed)')).toBeInTheDocument();
    expect(within(dialog).getByText('Rs 300')).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Send for confirmation' }));
    expect(requestMutate).toHaveBeenCalledTimes(1);
    expect(invalidateQueries).toHaveBeenCalled();
    expect(screen.getByText('The total has changed. Check it and try again.')).toBeInTheDocument();
  });

  it('shows Remind on WhatsApp when they owe me (no I paid button)', () => {
    pairs = [
      { group_id: 'g-dinner', user_a: ME, user_b: BILAL, a_owes_b: -500 },
      { group_id: 'g-murree', user_a: ME, user_b: BILAL, a_owes_b: 200 },
    ];
    renderAt(BILAL);
    expect(screen.getByText('Bilal owes you Rs 300')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /I paid/ })).not.toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Remind on WhatsApp' });
    const href = link.getAttribute('href') ?? '';
    expect(href).toMatch(/^https:\/\/wa\.me\/923009876543\?text=/);
    const decoded = decodeURIComponent(href.split('?text=')[1] ?? '');
    expect(decoded).toContain('you owe me Rs 300');
    expect(decoded).toContain('Dinner');
    expect(decoded).toContain('Murree');
  });

  it('shows Settle up when groups cancel out to Rs 0', async () => {
    pairs = [
      { group_id: 'g-dinner', user_a: ME, user_b: BILAL, a_owes_b: 400 },
      { group_id: 'g-murree', user_a: ME, user_b: BILAL, a_owes_b: -400 },
    ];
    renderAt(BILAL);
    expect(screen.getByText("You're even")).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Settle up' }));
    expect(requestMutate).toHaveBeenCalledWith(
      expect.objectContaining({ otherId: BILAL, expectedAmount: 0 }),
      expect.anything(),
    );
  });

  it('shows SAVED breakdown on waiting card, warns about new bills, and handles outdated response', async () => {
    // Live balance changed: a new Rs 100 bill was added in Dinner (so live Dinner is 600, saved was 500)
    pairs = [
      { group_id: 'g-dinner', user_a: ME, user_b: BILAL, a_owes_b: -600 },
      { group_id: 'g-murree', user_a: ME, user_b: BILAL, a_owes_b: 200 },
    ];
    settlements = [makeSettlement()];
    respondMutateAsync.mockResolvedValue('outdated');

    renderAt(BILAL);
    // Live total shown at top is Rs 400
    expect(screen.getByText('Bilal owes you Rs 400')).toBeInTheDocument();
    expect(screen.getByText('New bills since this request are not included.')).toBeInTheDocument();

    // Waiting card shows SAVED amounts (Rs 500, Rs 200, payment Rs 300) and lock warning
    const waitingCard = screen.getByLabelText('Waiting settlement');
    expect(within(waitingCard).getByText('Bilal says they paid you Rs 300')).toBeInTheDocument();
    expect(within(waitingCard).getByText('Rs 500')).toBeInTheDocument();
    expect(
      within(waitingCard).getByText("These bills will be locked and can't be edited."),
    ).toBeInTheDocument();

    await userEvent.click(within(waitingCard).getByRole('button', { name: 'Received' }));
    expect(
      screen.getByText('A bill changed, so this request was cancelled. Check the new total.'),
    ).toBeInTheDocument();
  });

  it('disables Received, Not received and Cancel buttons while request is running', () => {
    pairs = [{ group_id: 'g-dinner', user_a: ME, user_b: BILAL, a_owes_b: -500 }];
    settlements = [makeSettlement()];
    respondState.isPending = true;
    respondState.variables = { confirm: true };

    const { unmount } = renderAt(BILAL);
    const card = screen.getByLabelText('Waiting settlement');
    expect(within(card).getByRole('button', { name: 'Received' })).toBeDisabled();
    expect(within(card).getByRole('button', { name: 'Not received' })).toBeDisabled();
    unmount();

    settlements = [makeSettlement({ payer_id: ME, receiver_id: BILAL })];
    cancelState.isPending = true;
    renderAt(BILAL);
    expect(screen.getByRole('button', { name: 'Cancel request' })).toBeDisabled();
  });

  it('shows saved person and group names in history even after all groups are deleted', () => {
    groups = []; // all shared groups were deleted
    pairs = [];
    settlements = [
      makeSettlement({ status: 'confirmed' }),
      makeSettlement({
        id: 's-2',
        status: 'rejected',
        reject_reason: 'Did not arrive',
        created_at: '2026-12-27T10:00:00Z',
      }),
      makeSettlement({
        id: 's-3',
        status: 'outdated',
        created_at: '2026-12-26T10:00:00Z',
      }),
    ];

    renderAt(BILAL);
    expect(screen.getByText('All settled')).toBeInTheDocument();
    expect(screen.getAllByText('Settled with Bilal').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Dinner (Bilal owed you)').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Murree (you owed Bilal)').length).toBeGreaterThan(0);
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByText('Rejected')).toBeInTheDocument();
    expect(screen.getByText('Reason: Did not arrive')).toBeInTheDocument();
    expect(screen.getByText('Outdated')).toBeInTheDocument();
  });

  it('shows nickname AND real name on heading and I paid sheet, and uses real name in WhatsApp', async () => {
    peopleList = [
      {
        person_id: BILAL,
        full_name: 'Bilal',
        phone: '+923009876543',
        is_favorite: true,
        nickname: 'Bilal Office',
        last_together_at: '2026-12-28T10:00:00Z',
        shares_group: true,
      },
    ];
    // Case 1: I owe Bilal -> heading and I paid sheet both show real name too
    pairs = [{ group_id: 'g-dinner', user_a: ME, user_b: BILAL, a_owes_b: 500 }];
    const { unmount } = renderAt(BILAL);
    expect(screen.getByText('You owe Bilal Office Rs 500')).toBeInTheDocument();
    expect(screen.getByText('Bilal')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'I paid Rs 500' }));
    const dialog = screen.getByRole('dialog', { name: 'I paid Bilal Office' });
    expect(within(dialog).getByText(/Bilal will be asked to confirm/)).toBeInTheDocument();
    unmount();

    // Case 2: Bilal owes me -> WhatsApp reminder uses real name "Bilal", never "Bilal Office"
    pairs = [{ group_id: 'g-dinner', user_a: ME, user_b: BILAL, a_owes_b: -500 }];
    renderAt(BILAL);
    const link = screen.getByRole('link', { name: 'Remind on WhatsApp' });
    const decoded = decodeURIComponent((link.getAttribute('href') ?? '').split('?text=')[1] ?? '');
    expect(decoded).toContain('Hi Bilal,');
    expect(decoded).not.toContain('Bilal Office');
  });

  it('shows saved-only person with "You don\'t share a group right now." and waits while my_people loads', () => {
    groups = [];
    pairs = [];
    settlements = [];

    // While my_people is still pending, do not flash "Person not found"
    peoplePending = true;
    const { unmount } = renderAt(STRANGER);
    expect(screen.queryByText('Person not found')).not.toBeInTheDocument();
    unmount();

    // Saved person without shared group -> show name, star, nickname and notice
    peoplePending = false;
    peopleList = [
      {
        person_id: STRANGER,
        full_name: 'Old Friend',
        phone: null,
        is_favorite: true,
        nickname: 'Uni Friend',
        last_together_at: null,
        shares_group: false,
      },
    ];
    renderAt(STRANGER);
    expect(screen.queryByText('Person not found')).not.toBeInTheDocument();
    expect(screen.getByText("You don't share a group right now.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit nickname' })).toBeInTheDocument();
  });
});
