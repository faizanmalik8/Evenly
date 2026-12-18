import { describe, expect, it } from 'vitest';
import { isSafeToReload, shouldApplyUpdateNow } from './updatePolicy';

describe('when to switch to a new version', () => {
  it('only on screens where nobody is typing', () => {
    for (const p of [
      '/',
      '/spending',
      '/inbox',
      '/profile',
      '/groups/g1',
      '/groups/g1/expenses/e1',
    ])
      expect(isSafeToReload(p)).toBe(true);
    for (const p of [
      '/groups/new',
      '/groups/g1/expenses/new',
      '/groups/g1/expenses/e1/edit',
      '/groups/g1/pay/u2',
      '/spending/new',
      '/spending/p1/edit',
      '/join',
      '/join/ABC',
      '/login',
      '/signup',
      '/setup',
      '/profile/settings/password',
    ])
      expect(isSafeToReload(p)).toBe(false);
  });

  it('right away in the background or just after opening, else it waits', () => {
    expect(shouldApplyUpdateNow({ pathname: '/', hidden: true, visibleForMs: 60_000 })).toBe(true);
    expect(shouldApplyUpdateNow({ pathname: '/', hidden: false, visibleForMs: 2_000 })).toBe(true);
    expect(shouldApplyUpdateNow({ pathname: '/', hidden: false, visibleForMs: 60_000 })).toBe(
      false,
    );
    expect(
      shouldApplyUpdateNow({ pathname: '/groups/g1/expenses/new', hidden: true, visibleForMs: 0 }),
    ).toBe(false);
  });
});
