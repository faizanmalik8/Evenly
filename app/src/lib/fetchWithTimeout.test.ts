import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFetchWithTimeout, RequestTimeoutError } from './fetchWithTimeout';

/** A fetch that never answers until aborted. */
const hangingFetch: typeof fetch = (_input, init) =>
  new Promise((_, reject) => {
    init?.signal?.addEventListener('abort', () =>
      reject(new DOMException('Aborted', 'AbortError')),
    );
  });

afterEach(() => vi.useRealTimers());

describe('createFetchWithTimeout', () => {
  it('fails with RequestTimeoutError when the server never answers', async () => {
    vi.useFakeTimers();
    const f = createFetchWithTimeout(1000, hangingFetch);
    const pending = f('https://example.test');
    vi.advanceTimersByTime(1000);
    await expect(pending).rejects.toBeInstanceOf(RequestTimeoutError);
  });

  it('returns the response when it arrives in time', async () => {
    const ok = new Response('ok');
    const f = createFetchWithTimeout(1000, () => Promise.resolve(ok));
    await expect(f('https://example.test')).resolves.toBe(ok);
  });

  it('passes through a caller abort as an abort, not a timeout', async () => {
    const f = createFetchWithTimeout(10_000, hangingFetch);
    const controller = new AbortController();
    const pending = f('https://example.test', { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
