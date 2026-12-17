import { describe, expect, it } from 'vitest';
import { readPush, safePushUrl } from './pushMessage';

describe('readPush', () => {
  it('reads an FCM data message', () => {
    expect(
      readPush({
        from: '123',
        data: {
          title: 'Ali added Dinner, Rs 1,200',
          body: 'Your share is Rs 600 · Trip',
          url: '/groups/abc/expenses/def',
          notification_id: 'n1',
        },
      }),
    ).toEqual({
      title: 'Ali added Dinner, Rs 1,200',
      body: 'Your share is Rs 600 · Trip',
      url: '/groups/abc/expenses/def',
      tag: 'n1',
    });
  });

  it('falls back safely on anything odd', () => {
    expect(readPush(null)).toEqual({
      title: 'Evenly',
      body: 'You have a new notification',
      url: '/inbox',
      tag: 'evenly',
    });
    expect(readPush({ data: { url: 'https://evil.example', title: 7 } }).url).toBe('/inbox');
  });

  it('opens only group screens', () => {
    expect(safePushUrl('/groups/g?tab=balances')).toBe('/groups/g?tab=balances');
    for (const u of ['//evil.example', '/profile', 'javascript:x', '/groups/../x', undefined]) {
      expect(safePushUrl(u)).toBe('/inbox');
    }
  });
});
