/**
 * fetch with a hard timeout. Every Supabase request goes through this (see lib/supabase.ts),
 * so no request can hang forever. Caller-provided abort signals are still respected.
 */
export class RequestTimeoutError extends Error {
  constructor(public readonly timeoutMs: number) {
    super(`The request took longer than ${Math.round(timeoutMs / 1000)} seconds.`);
    this.name = 'RequestTimeoutError';
  }
}

export function createFetchWithTimeout(timeoutMs: number, baseFetch: typeof fetch = fetch) {
  return async function fetchWithTimeout(
    input: RequestInfo | URL,
    init: RequestInit = {},
  ): Promise<Response> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const outer = init.signal;
    const onOuterAbort = () => controller.abort(outer?.reason);
    if (outer) {
      if (outer.aborted) controller.abort(outer.reason);
      else outer.addEventListener('abort', onOuterAbort, { once: true });
    }

    try {
      return await baseFetch(input, { ...init, signal: controller.signal });
    } catch (error) {
      if (timedOut) throw new RequestTimeoutError(timeoutMs);
      throw error;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onOuterAbort);
    }
  };
}
