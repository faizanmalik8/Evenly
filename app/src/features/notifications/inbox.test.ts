import { describe, expect, it } from 'vitest';
import { notificationLink, notificationLook, timeAgo } from './inbox';

const G = '11111111-2222-3333-4444-555555555555';
const E = '66666666-7777-8888-9999-000000000000';

describe('notificationLink', () => {
  it('follows links to group screens', () => {
    expect(notificationLink({ data: { url: `/groups/${G}?tab=balances` } })).toBe(
      `/groups/${G}?tab=balances`,
    );
    expect(notificationLink({ data: { url: `/groups/${G}/expenses/${E}` } })).toBe(
      `/groups/${G}/expenses/${E}`,
    );
    // overdue reminders open the Pay screen for that funder
    expect(notificationLink({ data: { url: `/groups/${G}/pay/${E}` } })).toBe(
      `/groups/${G}/pay/${E}`,
    );
    // total settlement notifications open the other person's Total view
    expect(notificationLink({ data: { url: `/people/${E}` } })).toBe(`/people/${E}`);
    // removed-member notification opens Home directly (even when group_id is present)
    expect(notificationLink({ data: { url: '/', group_id: G } })).toBe('/');
  });

  it('never follows other links', () => {
    for (const url of [
      '/people/abc',
      `/people/${E}/x`,
      '/people/../profile',
      'https://evil.example',
      '//evil.example',
      '/profile',
      `/groups/${G}/../x`,
      'javascript:alert(1)',
    ]) {
      expect(notificationLink({ data: { url, group_id: G } })).toBe(`/groups/${G}`);
    }
    expect(notificationLink({ data: { url: 'https://evil.example' } })).toBe('/');
    expect(notificationLink({ data: {} })).toBe('/');
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-12-14T12:00:00Z');
  const ago = (ms: number) => timeAgo(new Date(now.getTime() - ms).toISOString(), now);
  it('reads like the Figma inbox', () => {
    expect(ago(20_000)).toBe('Just now');
    expect(ago(60_000)).toBe('1 min ago');
    expect(ago(10 * 60_000)).toBe('10 mins ago');
    expect(ago(60 * 60_000)).toBe('1 hour ago');
    expect(ago(5 * 3_600_000)).toBe('5 hours ago');
    expect(ago(30 * 3_600_000)).toBe('Yesterday');
    expect(ago(3 * 86_400_000)).toBe('3 days ago');
    expect(ago(10 * 86_400_000)).toBe('4 Dec');
    expect(timeAgo('not a date', now)).toBe('');
  });
});

describe('notificationLook', () => {
  it('has a look for every type and a fallback', () => {
    expect(notificationLook('payment_sent').icon).toBe('wallet');
    expect(notificationLook('member_added').icon).toBe('group');
    expect(notificationLook('member_removed').tone).toBe('rejected');
    expect(notificationLook('share_changed').icon).toBe('factCheck');
    expect(notificationLook('something_new').icon).toBe('inbox');
  });
});
