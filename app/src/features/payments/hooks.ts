import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { expenseKeys } from '@/features/expenses/hooks';
import { groupKeys } from '@/features/groups/hooks';
import { useUserId } from '@/features/profile/hooks';
import {
  archiveGroup,
  cancelPayment,
  fetchGroupBalances,
  fetchGroupPayments,
  fetchGroupSummary,
  fetchMyBalances,
  fetchMyWaitingPayments,
  recordPayment,
  respondPayment,
} from './api';

export const paymentKeys = {
  all: ['payments'] as const,
  balances: (groupId: string) => ['payments', 'balances', groupId] as const,
  list: (groupId: string) => ['payments', 'list', groupId] as const,
  summary: (groupId: string) => ['payments', 'summary', groupId] as const,
  myBalances: (me: string) => ['payments', 'my-balances', me] as const,
  myWaiting: (me: string) => ['payments', 'my-waiting', me] as const,
};

export function useGroupBalances(groupId: string) {
  return useQuery({
    queryKey: paymentKeys.balances(groupId),
    queryFn: () => fetchGroupBalances(groupId),
  });
}

/** Group total pending, payment counts and my Simplify steps (NOTES 2026-12-19). */
export function useGroupSummary(groupId: string) {
  return useQuery({
    queryKey: paymentKeys.summary(groupId),
    queryFn: () => fetchGroupSummary(groupId),
  });
}

export function useGroupPayments(groupId: string) {
  return useQuery({
    queryKey: paymentKeys.list(groupId),
    queryFn: () => fetchGroupPayments(groupId),
  });
}

/** Balances and waiting payments across all my groups, for the Home chips. */
export function useMyOverview() {
  const me = useUserId();
  const balances = useQuery({
    queryKey: paymentKeys.myBalances(me),
    queryFn: fetchMyBalances,
    enabled: !!me,
  });
  const waiting = useQuery({
    queryKey: paymentKeys.myWaiting(me),
    queryFn: () => fetchMyWaitingPayments(me),
    enabled: !!me,
  });
  return { balances, waiting };
}

/** Payments change balances and lock bills, so refresh both, and groups for archive. */
function useRefresh() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: paymentKeys.all }),
      qc.invalidateQueries({ queryKey: expenseKeys.all }),
      qc.invalidateQueries({ queryKey: groupKeys.all }),
    ]);
}

export function useRecordPayment() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: recordPayment, onSuccess: refresh });
}

export function useCancelPayment() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: cancelPayment, onSuccess: refresh });
}

export function useRespondPayment() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({
      paymentId,
      confirm,
      reason,
    }: {
      paymentId: string;
      confirm: boolean;
      reason?: string;
    }) => respondPayment(paymentId, confirm, reason),
    onSuccess: refresh,
  });
}

export function useArchiveGroup(groupId: string) {
  const refresh = useRefresh();
  return useMutation({ mutationFn: () => archiveGroup(groupId), onSuccess: refresh });
}
