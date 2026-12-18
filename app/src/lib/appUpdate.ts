import { registerSW } from 'virtual:pwa-register';
import { shouldApplyUpdateNow } from './updatePolicy';

/**
 * Keeps installed apps (home screen, iPhone included) up to date without reinstalling.
 * The service worker of a new version waits until we tell it to take over (sw.ts), so the
 * running page never loses its files. We check for a new version when the app opens, each
 * time it comes back to the screen, and hourly; then switch at a safe moment (updatePolicy).
 */
const CHECK_EVERY_MS = 60 * 60_000;

let ready = false;
let apply: ((reload?: boolean) => Promise<void>) | null = null;
let visibleSince = Date.now();
const listeners = new Set<() => void>();

export const appUpdate = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  isReady: () => ready,
  /** Switch to the new version now (reloads the page). */
  applyNow() {
    // Reload as soon as the new version takes over. (registerSW also reloads, but only when
    // the page already had a service worker when it loaded.)
    navigator.serviceWorker?.addEventListener('controllerchange', () => window.location.reload(), {
      once: true,
    });
    void apply?.(true);
  },
};

function tryApply() {
  if (
    ready &&
    shouldApplyUpdateNow({
      pathname: window.location.pathname,
      hidden: document.visibilityState === 'hidden',
      visibleForMs: Date.now() - visibleSince,
    })
  )
    appUpdate.applyNow();
}

export function startAppUpdates() {
  if (!('serviceWorker' in navigator)) return;
  apply = registerSW({
    immediate: true,
    onNeedRefresh() {
      ready = true;
      listeners.forEach((fn) => fn());
      tryApply();
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => {
        if (navigator.onLine) void registration.update().catch(() => undefined);
      };
      setInterval(check, CHECK_EVERY_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          visibleSince = Date.now();
          check();
        } else tryApply();
      });
    },
  });
}
