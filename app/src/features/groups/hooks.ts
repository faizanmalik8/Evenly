import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { getSupabase } from '@/lib/supabase';
import {
  addGroupMembers,
  answerGroupAdd,
  createGroup,
  createGroupWithPeople,
  deleteGroup,
  fetchGroup,
  fetchMyGroups,
  fetchPeopleICanAdd,
  joinGroup,
  leaveGroup,
  regenerateJoinCode,
  removeGroupMember,
  requestGroupBillReviews,
  setGroupHidden,
  setJoinEnabled,
} from './api';

export const groupKeys = {
  all: ['groups'] as const,
  mine: () => ['groups', 'mine'] as const,
  one: (id: string) => ['groups', 'one', id] as const,
  canAdd: (id: string | null) => ['groups', 'can-add', id ?? 'new'] as const,
};

/** My groups. The list has every column a group's page needs, so it fills those entries too. */
export function myGroupsQuery(qc: QueryClient) {
  return {
    queryKey: groupKeys.mine(),
    queryFn: async () => {
      const list = await fetchMyGroups();
      for (const g of list) qc.setQueryData(groupKeys.one(g.id), g);
      return list;
    },
  };
}

export function useMyGroups() {
  const qc = useQueryClient();
  return useQuery(myGroupsQuery(qc));
}

export function useGroup(id: string) {
  return useQuery({ queryKey: groupKeys.one(id), queryFn: () => fetchGroup(id) });
}

function useInvalidateGroups() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: groupKeys.all }),
      qc.invalidateQueries({ queryKey: ['people'] }),
    ]);
}

/** Deleting hides the group, its bills and payments, so refresh all of them. */
export function useDeleteGroup(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deleteGroup(groupId),
    onSuccess: () => {
      qc.removeQueries({ queryKey: groupKeys.one(groupId) });
      return Promise.all([
        qc.invalidateQueries({ queryKey: groupKeys.all }),
        qc.invalidateQueries({ queryKey: ['payments'] }),
        qc.invalidateQueries({ queryKey: ['expenses'] }),
        qc.invalidateQueries({ queryKey: ['people'] }),
      ]);
    },
  });
}

export function useSetGroupHidden(groupId: string) {
  const invalidate = useInvalidateGroups();
  return useMutation({
    mutationFn: (hidden: boolean) => setGroupHidden(groupId, hidden),
    onSuccess: invalidate,
  });
}

export function useCreateGroup() {
  const invalidate = useInvalidateGroups();
  return useMutation({ mutationFn: (name: string) => createGroup(name), onSuccess: invalidate });
}

export function usePeopleICanAdd(groupId?: string | null, enabled = true) {
  return useQuery({
    queryKey: groupKeys.canAdd(groupId ?? null),
    queryFn: () => fetchPeopleICanAdd(groupId ?? null),
    enabled,
  });
}

export function useCreateGroupWithPeople() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ name, people }: { name: string; people: string[] }) =>
      createGroupWithPeople(name, people),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: groupKeys.all }),
        qc.invalidateQueries({ queryKey: ['people'] }),
        qc.invalidateQueries({ queryKey: ['notifications'] }),
      ]),
  });
}

export function useAddGroupMembers(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (people: string[]) => addGroupMembers(groupId, people),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: groupKeys.all }),
        qc.invalidateQueries({ queryKey: ['people'] }),
        qc.invalidateQueries({ queryKey: ['expenses'] }),
        qc.invalidateQueries({ queryKey: ['payments'] }),
        qc.invalidateQueries({ queryKey: ['notifications'] }),
      ]),
  });
}

export function useRemoveGroupMember(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (personId: string) => removeGroupMember(groupId, personId),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: groupKeys.all }),
        qc.invalidateQueries({ queryKey: ['people'] }),
        qc.invalidateQueries({ queryKey: ['expenses'] }),
        qc.invalidateQueries({ queryKey: ['payments'] }),
        qc.invalidateQueries({ queryKey: ['notifications'] }),
      ]),
  });
}

export function useAnswerGroupAdd(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (stay: boolean) => answerGroupAdd(groupId, stay),
    onSuccess: (_data, stay) => {
      if (!stay) qc.removeQueries({ queryKey: groupKeys.one(groupId) });
      return Promise.all([
        qc.invalidateQueries({ queryKey: groupKeys.all }),
        qc.invalidateQueries({ queryKey: ['people'] }),
        qc.invalidateQueries({ queryKey: ['expenses'] }),
        qc.invalidateQueries({ queryKey: ['payments'] }),
        qc.invalidateQueries({ queryKey: ['notifications'] }),
      ]);
    },
  });
}

export function useRequestGroupBillReviews(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reason?: string | null) => requestGroupBillReviews(groupId, reason),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: groupKeys.all }),
        qc.invalidateQueries({ queryKey: ['expenses'] }),
        qc.invalidateQueries({ queryKey: ['payments'] }),
        qc.invalidateQueries({ queryKey: ['notifications'] }),
      ]),
  });
}

export function useJoinGroup() {
  const invalidate = useInvalidateGroups();
  return useMutation({ mutationFn: joinGroup, onSuccess: invalidate });
}

export function useSetJoinEnabled(groupId: string) {
  const invalidate = useInvalidateGroups();
  return useMutation({
    mutationFn: (enabled: boolean) => setJoinEnabled(groupId, enabled),
    onSuccess: invalidate,
  });
}

export function useRegenerateJoinCode(groupId: string) {
  const invalidate = useInvalidateGroups();
  return useMutation({ mutationFn: () => regenerateJoinCode(groupId), onSuccess: invalidate });
}

export function useLeaveGroup(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => leaveGroup(groupId),
    onSuccess: () => {
      qc.removeQueries({ queryKey: groupKeys.one(groupId) });
      return Promise.all([
        qc.invalidateQueries({ queryKey: groupKeys.mine() }),
        qc.invalidateQueries({ queryKey: ['people'] }),
      ]);
    },
  });
}

/**
 * Live updates (C5: "the group is notified whenever someone joins"): refetches the group when
 * its members, code or expenses change. Realtime applies RLS, so only members receive these events.
 * If Realtime is unavailable the screen still works; it just updates on the next refetch.
 */
export function useGroupLiveUpdates(groupId: string) {
  const qc = useQueryClient();
  useEffect(() => {
    const supabase = getSupabase();
    const refresh = () => void qc.invalidateQueries({ queryKey: groupKeys.one(groupId) });
    const channel = supabase
      .channel(`group-${groupId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'group_members', filter: `group_id=eq.${groupId}` },
        () => {
          refresh();
          void qc.invalidateQueries({ queryKey: ['people'] });
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'groups', filter: `id=eq.${groupId}` },
        refresh,
      )
      // New expenses (Phase 4). The expenses feature keys its queries under ['expenses'].
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expenses', filter: `group_id=eq.${groupId}` },
        () => {
          void qc.invalidateQueries({ queryKey: ['expenses'] });
          void qc.invalidateQueries({ queryKey: ['payments'] });
        },
      )
      // Change requests and approvals (Phase 4 part B). RLS limits these to my groups' bills.
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expense_change_requests' },
        () => void qc.invalidateQueries({ queryKey: ['expenses'] }),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expense_change_approvals' },
        () => void qc.invalidateQueries({ queryKey: ['expenses'] }),
      )
      // Payments and total settlements: balances, chips and bill locks change with them.
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'payments', filter: `group_id=eq.${groupId}` },
        () => {
          void qc.invalidateQueries({ queryKey: ['payments'] });
          void qc.invalidateQueries({ queryKey: ['expenses'] });
        },
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settlements' }, () => {
        void qc.invalidateQueries({ queryKey: ['payments'] });
        void qc.invalidateQueries({ queryKey: ['expenses'] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [groupId, qc]);
}
