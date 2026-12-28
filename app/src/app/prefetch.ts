import type { QueryClient } from '@tanstack/react-query';
import { fetchMyCategories, fetchGroupExpenses } from '@/features/expenses/api';
import { expenseKeys } from '@/features/expenses/hooks';
import { myGroupsQuery } from '@/features/groups/hooks';
import {
  fetchGroupBalances,
  fetchGroupSummary,
  fetchMyBalances,
  fetchMySettlements,
  fetchMyWaitingPayments,
} from '@/features/payments/api';
import { paymentKeys } from '@/features/payments/hooks';
import { fetchMyPeople } from '@/features/people/api';
import { peopleKeys } from '@/features/people/hooks';

/**
 * Speed (NOTES 2026-12-19): start loading what the next screen needs before it is opened.
 * Nothing is stored on the phone: this only fills the in-memory cache a few seconds early,
 * with the same freshness rules as loading on open (staleTime 30 s, refetch on return).
 */

/** Home's data, started together with the profile check instead of after it. */
export function prefetchHome(qc: QueryClient, me: string) {
  void qc.prefetchQuery(myGroupsQuery(qc));
  void qc.prefetchQuery({
    queryKey: paymentKeys.myBalances(me),
    queryFn: fetchMyBalances,
  });
  void qc.prefetchQuery({
    queryKey: paymentKeys.myWaiting(me),
    queryFn: () => fetchMyWaitingPayments(me),
  });
  void qc.prefetchQuery({
    queryKey: paymentKeys.mySettlements(me),
    queryFn: fetchMySettlements,
  });
  void qc.prefetchQuery({
    queryKey: peopleKeys.list(me),
    queryFn: fetchMyPeople,
  });
  void qc.prefetchQuery({
    queryKey: expenseKeys.categories(me),
    queryFn: () => fetchMyCategories(me),
    staleTime: 10 * 60_000,
  });
}

/** A group's bills and balances, so opening it from Home shows them at once. */
export function prefetchGroup(qc: QueryClient, groupId: string) {
  void qc.prefetchQuery({
    queryKey: expenseKeys.group(groupId),
    queryFn: () => fetchGroupExpenses(groupId),
  });
  void qc.prefetchQuery({
    queryKey: paymentKeys.balances(groupId),
    queryFn: () => fetchGroupBalances(groupId),
  });
  void qc.prefetchQuery({
    queryKey: paymentKeys.summary(groupId),
    queryFn: () => fetchGroupSummary(groupId),
  });
}
