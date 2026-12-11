import { QueryClient } from '@tanstack/react-query';
import { RequestTimeoutError } from './fetchWithTimeout';

/** Status codes that will not get better by retrying. */
function isPermanentError(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return (
    typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429
  );
}

export const MAX_RETRIES = 2;

export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isPermanentError(error)) return false;
  return failureCount < MAX_RETRIES;
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: shouldRetry,
        retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 4000),
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        // 'always' means queries run (and fail with a clear error) even when the browser says
        // it is offline. The default 'online' mode pauses them, which shows as an endless spinner.
        networkMode: 'always',
      },
      mutations: {
        retry: false,
        networkMode: 'always',
      },
    },
  });
}

export function describeError(error: unknown): string {
  if (error instanceof RequestTimeoutError)
    return 'The server took too long to answer. Please try again.';
  if (typeof navigator !== 'undefined' && !navigator.onLine)
    return "You're offline. Check your internet connection.";
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong. Please try again.';
}
