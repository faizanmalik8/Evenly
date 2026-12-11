import { describe, expect, it } from 'vitest';
import { MAX_RETRIES, shouldRetry } from './queryClient';

describe('shouldRetry', () => {
  it('retries network-style failures a limited number of times', () => {
    const err = new Error('network');
    expect(shouldRetry(0, err)).toBe(true);
    expect(shouldRetry(MAX_RETRIES, err)).toBe(false);
  });
  it('does not retry permission or validation errors', () => {
    expect(shouldRetry(0, { status: 401 })).toBe(false);
    expect(shouldRetry(0, { status: 403 })).toBe(false);
    expect(shouldRetry(0, { status: 422 })).toBe(false);
  });
  it('retries timeouts and rate limits', () => {
    expect(shouldRetry(0, { status: 408 })).toBe(true);
    expect(shouldRetry(0, { status: 429 })).toBe(true);
    expect(shouldRetry(0, { status: 503 })).toBe(true);
  });
});
