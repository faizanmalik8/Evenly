import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { groupKeys } from '@/features/groups/hooks';
import {
  addCategory,
  createExpense,
  fetchExpense,
  fetchGroupExpenses,
  fetchMyCategories,
} from './api';

export const expenseKeys = {
  all: ['expenses'] as const,
  group: (groupId: string) => ['expenses', 'group', groupId] as const,
  one: (id: string) => ['expenses', 'one', id] as const,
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
      ]),
  });
}
