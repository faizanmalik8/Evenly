import { useQuery } from '@tanstack/react-query';
import { fetchMySpending } from './api';
import { dateRange } from './spending';
import type { MonthKey } from './types';

/**
 * Kept under ['expenses', ...] so every bill change (add, edit, delete, live updates) that
 * already refreshes expenses also refreshes spending.
 */
export const spendingKeys = {
  range: (first: MonthKey, last: MonthKey) => ['expenses', 'spending', first, last] as const,
};

export function useMySpending(first: MonthKey, last: MonthKey) {
  const { from, to } = dateRange(first, last);
  return useQuery({
    queryKey: spendingKeys.range(first, last),
    queryFn: () => fetchMySpending(from, to),
  });
}
