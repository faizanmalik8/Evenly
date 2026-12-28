import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { expenseKeys } from '@/features/expenses/hooks';
import { groupKeys } from '@/features/groups/hooks';
import { useUserId } from '@/features/profile/hooks';
import { getSupabase } from '@/lib/supabase';
import {
  archiveGroup,
  cancelPayment,
  cancelSettlement,
  fetchGroupBalances,
  fetchGroupPayments,
  fetchGroupSummary,
  fetchMyBalances,
  fetchMySettlements,
  fetchMyWaitingPayments,
  recordPayment,
  requestSettlement,
  respondPayment,
  respondSettlement,
} from './api';

export const paymentKeys = {
  all: ['payments'] as const,
  balances: (groupId: string) => ['payments', 'balances', groupId] as const,
  list: (groupId: string) => ['payments', 'list', groupId] as const,
  summary: (groupId: string) => ['payments', 'summary', groupId] as const,
  myBalances: (me: string) => ['payments', 'my-balances', me] as const,
  myWaiting: (me: string) => ['payments', 'my-waiting', me] as const,
  mySettlements: (me: string) => ['payments', 'settlements', me] as const,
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

export function useMySettlements() {
  const me = useUserId();
  return useQuery({
    queryKey: paymentKeys.mySettlements(me),
    queryFn: fetchMySettlements,
    enabled: !!me,
  });
}

/** Balances, waiting group payments and total settlements across all my groups, for Home. */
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
  const settlements = useQuery({
    queryKey: paymentKeys.mySettlements(me),
    queryFn: fetchMySettlements,
    enabled: !!me,
  });
  return { balances, waiting, settlements };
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

export function useRequestSettlement() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: requestSettlement, onSuccess: refresh });
}

export function useCancelSettlement() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: cancelSettlement, onSuccess: refresh });
}

export function useRespondSettlement() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({
      settlementId,
      confirm,
      reason,
    }: {
      settlementId: string;
      confirm: boolean;
      reason?: string;
    }) => respondSettlement(settlementId, confirm, reason),
    onSuccess: refresh,
  });
}

/**
 * Live updates for the person Total view (/people/:userId): refreshes whenever a settlement,
 * payment or bill changes, and unsubscribes when the screen closes.
 */
export function usePersonLiveUpdates(me: string, otherId: string) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!me || !otherId || me === otherId) return;
    const supabase = getSupabase();
    const refresh = () => {
      void qc.invalidateQueries({ queryKey: paymentKeys.all });
      void qc.invalidateQueries({ queryKey: expenseKeys.all });
      void qc.invalidateQueries({ queryKey: groupKeys.all });
    };
    const channel = supabase
      .channel(`person-${me}-${otherId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settlements' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, refresh)
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [me, otherId, qc]);
}
