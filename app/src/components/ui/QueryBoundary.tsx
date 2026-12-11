import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { describeError } from '@/lib/queryClient';
import { ErrorState } from './ErrorState';
import { LoadingState } from './Spinner';

type QueryBoundaryProps<T> = {
  query: UseQueryResult<T>;
  /** Return true when the data counts as empty (e.g. an empty list). */
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  loadingLabel?: string;
  errorTitle?: string;
  children: (data: T) => ReactNode;
};

/**
 * The standard way a data screen renders a TanStack query:
 * loading -> LoadingState, error -> ErrorState with Retry, empty -> `empty`, else children.
 * Requests have a timeout and limited retries, so the loading state always ends.
 */
export function QueryBoundary<T>({
  query,
  isEmpty,
  empty,
  loadingLabel,
  errorTitle,
  children,
}: QueryBoundaryProps<T>) {
  if (query.isPending) return <LoadingState label={loadingLabel} />;
  if (query.isError) {
    return (
      <ErrorState
        title={errorTitle ?? "Couldn't load this"}
        description={describeError(query.error)}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  if (isEmpty?.(query.data) && empty) return <>{empty}</>;
  return <>{children(query.data)}</>;
}
