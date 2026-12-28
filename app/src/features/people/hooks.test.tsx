import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useLogOut } from '@/features/auth/hooks';
import { peopleKeys, useDisplayName, useMyPeople, useToggleFavorite } from './hooks';
import type { Person } from './types';

let currentUserId = 'u-manan';

vi.mock('@/features/profile/hooks', () => ({
  useUserId: () => currentUserId,
}));

vi.mock('@/features/notifications/push', () => ({
  forgetThisDevice: vi.fn(async () => {}),
}));

vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    auth: { signOut: vi.fn(async () => ({ error: null })) },
  }),
}));

const fetchMyPeopleMock = vi.fn<() => Promise<Person[]>>();
const setPersonFavoriteMock = vi.fn<(personId: string, on: boolean) => Promise<void>>();
const setPersonNicknameMock = vi.fn<(personId: string, nickname: string | null) => Promise<void>>();

vi.mock('./api', () => ({
  fetchMyPeople: () => fetchMyPeopleMock(),
  setPersonFavorite: (personId: string, on: boolean) => setPersonFavoriteMock(personId, on),
  setPersonNickname: (personId: string, nickname: string | null) =>
    setPersonNicknameMock(personId, nickname),
}));

const makePerson = (id: string, name: string, is_favorite = false): Person => ({
  person_id: id,
  full_name: name,
  phone: null,
  is_favorite,
  nickname: null,
  last_together_at: null,
  shares_group: true,
});

function wrapper(qc: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };
}

describe('people hooks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentUserId = 'u-manan';
  });

  it('rolls back only the failed star when two stars are tapped quickly', async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const list = [makePerson('p1', 'Ali', false), makePerson('p2', 'Bilal', false)];
    fetchMyPeopleMock.mockResolvedValue([
      makePerson('p1', 'Ali', true),
      makePerson('p2', 'Bilal', false),
    ]);
    qc.setQueryData(peopleKeys.list(currentUserId), list);

    let resolveP1!: () => void;
    let rejectP2!: (e: Error) => void;
    setPersonFavoriteMock.mockImplementation((id) => {
      if (id === 'p1')
        return new Promise<void>((res) => {
          resolveP1 = res;
        });
      return new Promise<void>((_res, rej) => {
        rejectP2 = rej;
      });
    });

    const { result } = renderHook(() => useToggleFavorite(), { wrapper: wrapper(qc) });

    act(() => {
      result.current.mutate({ personId: 'p1', on: true });
      result.current.mutate({ personId: 'p2', on: true });
    });

    await waitFor(() => {
      const data = qc.getQueryData<Person[]>(peopleKeys.list(currentUserId));
      expect(data?.find((p) => p.person_id === 'p1')?.is_favorite).toBe(true);
      expect(data?.find((p) => p.person_id === 'p2')?.is_favorite).toBe(true);
    });

    // p2 fails (e.g. 50 limit); p2 rolls back while p1 stays starred
    act(() => {
      rejectP2(new Error('You can have up to 50 favourites. Remove one first.'));
    });
    await waitFor(() => {
      const data = qc.getQueryData<Person[]>(peopleKeys.list(currentUserId));
      expect(data?.find((p) => p.person_id === 'p1')?.is_favorite).toBe(true);
      expect(data?.find((p) => p.person_id === 'p2')?.is_favorite).toBe(false);
    });

    act(() => {
      resolveP1();
    });
  });

  it('falls back to real names when my_people() fails', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    fetchMyPeopleMock.mockRejectedValue(new Error('Database error'));

    const { result } = renderHook(() => useDisplayName(), { wrapper: wrapper(qc) });
    await waitFor(() => expect(fetchMyPeopleMock).toHaveBeenCalled());
    expect(result.current.format('p1', 'Ali Khan')).toEqual({
      main: 'Ali Khan',
      secondary: null,
      realName: 'Ali Khan',
    });
  });

  it('sign out clears the People list cache so the next user never sees it', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    fetchMyPeopleMock.mockResolvedValue([
      { ...makePerson('p1', 'Ali Khan', true), nickname: 'Secret Nick' },
    ]);

    const { result: peopleHook, rerender } = renderHook(() => useMyPeople(), {
      wrapper: wrapper(qc),
    });
    await waitFor(() => expect(peopleHook.current.data?.[0]?.nickname).toBe('Secret Nick'));

    const { result: logoutHook } = renderHook(() => useLogOut(), { wrapper: wrapper(qc) });
    await act(async () => {
      await logoutHook.current.mutateAsync();
    });

    // Cache for u-manan is cleared
    expect(qc.getQueryData(peopleKeys.list('u-manan'))).toBeUndefined();

    // Next user signs in -> separate query key, never sees u-manan's list
    currentUserId = 'u-other';
    fetchMyPeopleMock.mockResolvedValue([]);
    rerender();
    await waitFor(() => expect(peopleHook.current.data).toEqual([]));
  });
});
