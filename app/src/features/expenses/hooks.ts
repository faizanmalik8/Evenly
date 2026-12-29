import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { groupKeys } from '@/features/groups/hooks';
import {
  addCategory,
  cancelChange,
  changeExpense,
  createExpense,
  decideChange,
  fetchExpense,
  fetchExpenseHistory,
  fetchGroupExpenses,
  fetchMyCategories,
  fetchPendingChange,
  previewBillReview,
  requestBillReview,
} from './api';
import type { ExpenseSnapshot, ReviewType } from './types';

export const expenseKeys = {
  all: ['expenses'] as const,
  group: (groupId: string) => ['expenses', 'group', groupId] as const,
  one: (id: string) => ['expenses', 'one', id] as const,
  pending: (id: string) => ['expenses', 'pending', id] as const,
  history: (id: string) => ['expenses', 'history', id] as const,
  categories: (userId: string) => ['categories', userId] as const,
};

export function useGroupExpenses(groupId: string) {
  return useQuery({
    queryKey: expenseKeys.group(groupId),
    queryFn: () => fetchGroupExpenses(groupId),
  });
}

export function useExpense(id: string) {
  return useQuery({ queryKey: expenseKeys.one(id), queryFn: () => fetchExpense(id) });
}

export function useMyCategories(userId: string | undefined) {
  return useQuery({
    queryKey: expenseKeys.categories(userId ?? ''),
    queryFn: () => fetchMyCategories(userId ?? ''),
    enabled: !!userId,
    staleTime: 10 * 60_000,
  });
}

export function useAddCategory(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: addCategory,
    onSuccess: () => qc.invalidateQueries({ queryKey: expenseKeys.categories(userId ?? '') }),
  });
}

export function useCreateExpense(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createExpense,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: expenseKeys.group(groupId) }),
        qc.invalidateQueries({ queryKey: groupKeys.all }),
        qc.invalidateQueries({ queryKey: ['payments'] }),
        qc.invalidateQueries({ queryKey: ['people'] }),
      ]),
  });
}

export function usePendingChange(expenseId: string) {
  return useQuery({
    queryKey: expenseKeys.pending(expenseId),
    queryFn: () => fetchPendingChange(expenseId),
  });
}

export function useExpenseHistory(expenseId: string) {
  return useQuery({
    queryKey: expenseKeys.history(expenseId),
    queryFn: () => fetchExpenseHistory(expenseId),
  });
}

/** Everything about bills (lists, detail, requests, history) is under ['expenses']. */
function useRefreshExpenses() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: expenseKeys.all }),
      qc.invalidateQueries({ queryKey: groupKeys.all }),
      qc.invalidateQueries({ queryKey: ['people'] }),
      qc.invalidateQueries({ queryKey: ['payments'] }),
      qc.invalidateQueries({ queryKey: ['notifications'] }),
    ]);
}

export function useChangeExpense(expenseId: string) {
  const refresh = useRefreshExpenses();
  return useMutation({
    mutationFn: ({ kind, proposed }: { kind: 'edit' | 'delete'; proposed?: ExpenseSnapshot }) =>
      changeExpense(expenseId, kind, proposed),
    onSuccess: refresh,
  });
}

export function useDecideChange() {
  const refresh = useRefreshExpenses();
  return useMutation({
    mutationFn: ({
      requestId,
      approve,
      reason,
    }: {
      requestId: string;
      approve: boolean;
      reason?: string;
    }) => decideChange(requestId, approve, reason),
    onSuccess: refresh,
  });
}

export function useCancelChange() {
  const refresh = useRefreshExpenses();
  return useMutation({ mutationFn: cancelChange, onSuccess: refresh });
}

export function usePreviewBillReview(expenseId: string) {
  return useMutation({
    mutationFn: ({ type, amount }: { type: ReviewType; amount?: number | null }) =>
      previewBillReview(expenseId, type, amount),
  });
}

export function useRequestBillReview(expenseId: string) {
  const refresh = useRefreshExpenses();
  return useMutation({
    mutationFn: ({
      type,
      amount,
      reason,
    }: {
      type: ReviewType;
      amount?: number | null;
      reason?: string | null;
    }) => requestBillReview(expenseId, type, amount, reason),
    onSuccess: refresh,
  });
}
