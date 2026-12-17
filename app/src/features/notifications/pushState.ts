/**
 * Can this device get pushes, and what should the Inbox card say? Pure, so it is testable.
 *   unconfigured  Firebase values not set yet (developer setup): no card
 *   unsupported   this browser cannot do web push: no card
 *   ios-install   iPhone/iPad in a Safari tab: add to Home Screen first (iOS 16.4+)
 *   default       not asked yet: show "Turn on"
 *   denied        blocked in the browser: explain how to allow
 *   granted       allowed: no card (the device is registered on app start)
 */
export type PushState =
  'unconfigured' | 'unsupported' | 'ios-install' | 'default' | 'denied' | 'granted';

export type PushEnvironment = {
  configured: boolean;
  hasNotification: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  isIOS: boolean;
  standalone: boolean;
  permission: 'default' | 'denied' | 'granted' | null;
};

export function pushState(e: PushEnvironment): PushState {
  if (!e.configured) return 'unconfigured';
  if (e.isIOS && !e.standalone) return 'ios-install';
  if (!e.hasNotification || !e.hasServiceWorker || !e.hasPushManager || !e.permission) {
    return 'unsupported';
  }
  return e.permission;
}

/** iPhone, iPod, or iPad (iPadOS reports itself as a Mac with touch). */
export function isIOSDevice(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}
