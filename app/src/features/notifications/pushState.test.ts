import { describe, expect, it } from 'vitest';
import { isIOSDevice, pushState, type PushEnvironment } from './pushState';

const chrome: PushEnvironment = {
  configured: true,
  hasNotification: true,
  hasServiceWorker: true,
  hasPushManager: true,
  isIOS: false,
  standalone: false,
  permission: 'default',
};

describe('pushState', () => {
  it('follows the browser permission when push is possible', () => {
    expect(pushState(chrome)).toBe('default');
    expect(pushState({ ...chrome, permission: 'granted' })).toBe('granted');
    expect(pushState({ ...chrome, permission: 'denied' })).toBe('denied');
  });
  it('hides push until Firebase is set up', () => {
    expect(pushState({ ...chrome, configured: false })).toBe('unconfigured');
  });
  it('asks iPhone users in Safari to add to Home Screen first', () => {
    const safariTab = {
      ...chrome,
      isIOS: true,
      hasPushManager: false,
      hasNotification: false,
      permission: null,
    };
    expect(pushState(safariTab)).toBe('ios-install');
    expect(pushState({ ...chrome, isIOS: true, standalone: true })).toBe('default');
  });
  it('says unsupported when the browser lacks push', () => {
    expect(pushState({ ...chrome, hasPushManager: false })).toBe('unsupported');
  });
});

describe('isIOSDevice', () => {
  it('spots iPhone and iPad (also iPadOS posing as a Mac)', () => {
    expect(isIOSDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 5)).toBe(true);
    expect(isIOSDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
    expect(isIOSDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
    expect(isIOSDevice('Mozilla/5.0 (Linux; Android 14)', 5)).toBe(false);
  });
});
