import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deletePersonalExpense,
  fetchMySpending,
  fetchPersonalExpense,
  savePersonalExpense,
} from './api';
import { dateRange } from './spending';
import type { MonthKey, PersonalExpenseInput } from './types';

/**
 * Kept under ['expenses', ...] so every bill change (add, edit, delete, live updates) that
 * already refreshes expenses also refreshes spending.
 */
export const spendingKeys = {
  all: ['expenses', 'spending'] as const,
  range: (first: MonthKey, last: MonthKey) => ['expenses', 'spending', first, last] as const,
  personal: (id: string) => ['expenses', 'spending', 'personal', id] as const,
};

export function useMySpending(first: MonthKey, last: MonthKey) {
  const { from, to } = dateRange(first, last);
  return useQuery({
    queryKey: spendingKeys.range(first, last),
    queryFn: () => fetchMySpending(from, to),
  });
}

export function usePersonalExpense(id: string | undefined) {
  return useQuery({
    queryKey: spendingKeys.personal(id ?? ''),
    queryFn: () => fetchPersonalExpense(id ?? ''),
    enabled: !!id,
  });
}

export function useSavePersonalExpense(id: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: PersonalExpenseInput) => savePersonalExpense(id, values),
    onSuccess: () => qc.invalidateQueries({ queryKey: spendingKeys.all }),
  });
}

export function useDeletePersonalExpense(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deletePersonalExpense(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: spendingKeys.all }),
  });
}
