import { getEnv } from '@/lib/env';
import { unwrap } from '@/lib/apiError';
import { getSupabase } from '@/lib/supabase';
import { isIOSDevice, pushState, type PushState } from './pushState';

/**
 * Web push for this device (F1, docs/FCM-Setup.md). The Firebase SDK is loaded only when push
 * is used, so it adds nothing to the first page load. The service worker (src/sw.ts) shows the
 * pushes; this file only asks permission and saves the device's token to device_tokens.
 */

const TOKEN_KEY = 'evenly.pushToken';

export function currentPushState(): PushState {
  const w = typeof window === 'undefined' ? undefined : window;
  return pushState({
    configured: getEnv().firebase !== null,
    hasNotification: !!w && 'Notification' in w,
    hasServiceWorker: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
    hasPushManager: !!w && 'PushManager' in w,
    isIOS:
      typeof navigator !== 'undefined' &&
      isIOSDevice(navigator.userAgent, navigator.maxTouchPoints),
    standalone:
      !!w &&
      (w.matchMedia?.('(display-mode: standalone)').matches === true ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true),
    permission: w && 'Notification' in w ? Notification.permission : null,
  });
}

async function messaging() {
  const config = getEnv().firebase;
  if (!config) throw new Error('Push is not set up');
  const [{ initializeApp, getApps }, m] = await Promise.all([
    import('firebase/app'),
    import('firebase/messaging'),
  ]);
  if (!(await m.isSupported())) throw new Error("This browser can't receive notifications");
  const app =
    getApps()[0] ??
    initializeApp({
      apiKey: config.apiKey,
      projectId: config.projectId,
      messagingSenderId: config.messagingSenderId,
      appId: config.appId,
    });
  return { m, messaging: m.getMessaging(app), vapidKey: config.vapidKey };
}

/** Gets this device's FCM token through our own service worker and saves it for me. */
async function registerThisDevice(): Promise<void> {
  const registration = await withTimeout(navigator.serviceWorker.ready, 10_000);
  const { m, messaging: msg, vapidKey } = await messaging();
  const token = await m.getToken(msg, { vapidKey, serviceWorkerRegistration: registration });
  if (!token) throw new Error("This device couldn't be registered for notifications");
  unwrap(
    await getSupabase().rpc('register_device_token', {
      p_token: token,
      p_platform: 'web',
    }),
  );
  localStorage.setItem(TOKEN_KEY, token);
}

/** "Turn on" button: asks permission (needs the user's tap), then registers. */
export async function enablePush(): Promise<PushState> {
  const answer = await Notification.requestPermission();
  if (answer !== 'granted') return answer === 'denied' ? 'denied' : 'default';
  await registerThisDevice();
  return 'granted';
}

/** On app start: if already allowed, refresh the token (tokens can change). Never throws. */
export async function refreshPush(): Promise<void> {
  if (currentPushState() !== 'granted') return;
  try {
    await registerThisDevice();
  } catch (e) {
    console.warn('Push registration failed', e);
  }
}

/** On log out: forget this device so the next account on it gets no pushes. Never throws. */
export async function forgetThisDevice(): Promise<void> {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  localStorage.removeItem(TOKEN_KEY);
  try {
    await withTimeout(
      Promise.all([
        getSupabase().rpc('remove_device_token', { p_token: token }),
        messaging().then(({ m, messaging: msg }) => m.deleteToken(msg)),
      ]),
      5_000,
    );
  } catch (e) {
    console.warn('Could not remove this device from push', e);
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Timed out')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}
