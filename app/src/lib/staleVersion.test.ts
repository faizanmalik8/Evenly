import { describe, expect, it } from 'vitest';
import { isStaleVersionError, reloadForNewVersion } from './staleVersion';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

describe('stale version after a deploy', () => {
  it('spots the browsers\' "screen file is gone" errors', () => {
    expect(
      isStaleVersionError(
        new TypeError(
          'Failed to fetch dynamically imported module: https://x.vercel.app/assets/ExpenseDetailPage-CGg8uT1I.js',
        ),
      ),
    ).toBe(true);
    expect(isStaleVersionError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isStaleVersionError(new Error('error loading dynamically imported module'))).toBe(true);
    expect(isStaleVersionError(new Error('Network request failed'))).toBe(false);
    expect(isStaleVersionError(null)).toBe(false);
  });

  it('reloads once, then not again within a minute', () => {
    const s = memory();
    let reloads = 0;
    const reload = () => void (reloads += 1);
    expect(reloadForNewVersion(s, 1_000_000, reload)).toBe(true);
    expect(reloadForNewVersion(s, 1_030_000, reload)).toBe(false);
    expect(reloadForNewVersion(s, 1_061_000, reload)).toBe(true);
    expect(reloads).toBe(2);
  });
});
