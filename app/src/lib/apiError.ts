/**
 * Supabase returns errors instead of throwing them. `unwrap` turns them into thrown errors so
 * TanStack Query sees them, keeping the HTTP status (no retry on 4xx, see queryClient.ts)
 * and the Postgres / Auth error code for friendly messages.
 */
export class ApiError extends Error {
  readonly status?: number;
  readonly code?: string;

  constructor(message: string, opts: { status?: number; code?: string } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = opts.status;
    this.code = opts.code;
  }
}

type SupabaseLikeError = { message?: string; code?: string; status?: number } | null;

export function toApiError(error: NonNullable<SupabaseLikeError>, status?: number): ApiError {
  return new ApiError(error.message || 'Something went wrong. Please try again.', {
    status: error.status ?? status,
    code: error.code,
  });
}

export function unwrap<T>(result: { data: T; error: SupabaseLikeError; status?: number }): T {
  if (result.error) throw toApiError(result.error, result.status);
  return result.data;
}

/** Postgres unique violation, e.g. a phone number that another account already uses. */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof ApiError && error.code === '23505';
}
