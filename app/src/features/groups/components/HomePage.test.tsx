import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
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

vi.mock('@/features/profile/hooks', () => ({
  useUserId: () => 'me',
  useMyProfile: () => ok({ full_name: 'Ali Khan' }),
}));
vi.mock('@/features/payments/hooks', () => ({
  useMyOverview: () => ({ balances: ok([]), waiting: ok([]) }),
}));
const prefetched: string[] = [];
vi.mock('@/app/prefetch', () => ({
  prefetchGroup: (_qc: unknown, id: string) => prefetched.push(id),
}));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }));
vi.mock('../hooks', () => ({
  useMyGroups: () =>
    ok([
      group('g1', 'Office lunch', false, 'active'),
      group('g2', 'Murree Trip', true, 'archived'),
    ]),
}));

describe('Home: hidden groups', () => {
  it('leaves out groups I hid, and shows them on request', async () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
    expect(screen.getByText('Office lunch')).toBeInTheDocument();
    expect(screen.queryByText('Murree Trip')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show hidden groups (1)' }));
    expect(screen.getByText('Murree Trip')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Hide hidden groups' }));
    expect(screen.queryByText('Murree Trip')).not.toBeInTheDocument();
    // the visible group's bills and balances are loaded ahead; the hidden one is not
    expect([...new Set(prefetched)]).toEqual(['g1']);
  });
});
