import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useUserId } from '@/features/profile/hooks';
import { fetchMyPeople, setPersonFavorite, setPersonNickname } from './api';
import { cleanNickname, displayName, sameNameKeys } from './people';
import type { DisplayName, Person } from './types';

export const peopleKeys = {
  all: ['people'] as const,
  list: (me: string) => ['people', me] as const,
};

/** My private People list. Keyed by `me` so signing out or switching accounts never leaks data. */
export function useMyPeople() {
  const me = useUserId();
  return useQuery({
    queryKey: peopleKeys.list(me),
    queryFn: fetchMyPeople,
    enabled: !!me,
  });
}

/**
 * Display-name helper for screens outside `/people`.
 * If `my_people()` is still loading or fails, falls back gracefully to real names (never blank).
 */
export function useDisplayName() {
  const me = useUserId();
  const query = useMyPeople();
  const people = useMemo(() => query.data ?? [], [query.data]);
  const sameNames = useMemo(() => sameNameKeys(people), [people]);

  const format = useMemo(
    () =>
      (personId: string, fallbackRealName: string): DisplayName =>
        displayName(personId, fallbackRealName, people, me, sameNames),
    [people, me, sameNames],
  );

  return { format, people, sameNames };
}

/**
 * Optimistic star toggle. If several stars are tapped quickly and one fails,
 * only that person's star rolls back; the other taps stay intact.
 */
export function useToggleFavorite() {
  const me = useUserId();
  const qc = useQueryClient();
  const key = peopleKeys.list(me);

  return useMutation({
    mutationKey: ['people', 'favorite'],
    mutationFn: ({ personId, on }: { personId: string; on: boolean }) =>
      setPersonFavorite(personId, on),
    onMutate: async ({ personId, on }) => {
      await qc.cancelQueries({ queryKey: key });
      const current = qc.getQueryData<Person[]>(key);
      const prev = current?.find((p) => p.person_id === personId)?.is_favorite;
      qc.setQueryData<Person[]>(key, (list) =>
        list?.map((p) => (p.person_id === personId ? { ...p, is_favorite: on } : p)),
      );
      return { personId, previousFavorite: prev };
    },
    onError: (_err, _vars, ctx) => {
      if (!ctx || ctx.previousFavorite === undefined) return;
      const prev = ctx.previousFavorite;
      qc.setQueryData<Person[]>(key, (list) =>
        list?.map((p) => (p.person_id === ctx.personId ? { ...p, is_favorite: prev } : p)),
      );
    },
    onSettled: () => {
      // Only refetch once the last concurrent star tap finishes so earlier settles don't stomp later taps.
      if (qc.isMutating({ mutationKey: ['people', 'favorite'] }) <= 1) {
        void qc.invalidateQueries({ queryKey: peopleKeys.all });
      }
    },
  });
}

export function useSetNickname() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ personId, nickname }: { personId: string; nickname: string }) =>
      setPersonNickname(personId, cleanNickname(nickname)),
    onSuccess: () => qc.invalidateQueries({ queryKey: peopleKeys.all }),
  });
}
