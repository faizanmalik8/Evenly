/**
 * Reads a push from send-push (supabase/functions/send-push). FCM delivers our data-only
 * message as JSON with a `data` object: { title, body, url, notification_id, type }.
 * Used by the service worker (src/sw.ts); kept free of DOM and worker types so it is testable.
 */
export type PushView = { title: string; body: string; url: string; tag: string };

const PEOPLE_URL = /^\/people\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only in-app group screens, exact /people/<uuid> links, exact '/', or the inbox are opened from a push. */
export function safePushUrl(url: unknown): string {
  if (typeof url !== 'string') return '/inbox';
  if (url === '/' || /^\/groups\/[A-Za-z0-9/?=&_-]*$/.test(url) || PEOPLE_URL.test(url)) return url;
  return '/inbox';
}

export function readPush(raw: unknown): PushView {
  const outer = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const data = (outer.data && typeof outer.data === 'object' ? outer.data : outer) as Record<
    string,
    unknown
  >;
  const text = (v: unknown, fallback: string, max: number) =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback;
  return {
    title: text(data.title, 'Evenly', 200),
    body: text(data.body, 'You have a new notification', 400),
    url: safePushUrl(data.url),
    tag: text(data.notification_id, 'evenly', 64),
  };
}
