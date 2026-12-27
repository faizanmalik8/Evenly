// Evenly send-push (Phase 6 part B, Feature List F1, docs/FCM-Setup.md).
//
// Called only by the database (public.notifications_request_push) with
//   POST { "notification_id": "<uuid>" } and header x-push-secret.
// Reads the notification and the user's device tokens with the service role, sends one
// Firebase Cloud Messaging (HTTP v1) message per device, sets pushed_at, and deletes tokens
// FCM says are gone. Each notification is pushed at most once.
//
// Secrets (Supabase dashboard -> Edge Functions -> Secrets):
//   FCM_SERVICE_ACCOUNT   the whole Firebase service account JSON (private key; never in the app)
//   PUSH_WEBHOOK_SECRET   the same password as the Vault secret push_webhook_secret
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
// "Verify JWT" is off for this function: the database call carries the password instead.

import { createClient } from 'jsr:@supabase/supabase-js@2';

type ServiceAccount = { project_id: string; client_email: string; private_key: string };
type Notification = {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  pushed_at: string | null;
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** Compares two strings in constant time, so the password cannot be guessed byte by byte. */
function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const b64url = (bytes: Uint8Array | string) => {
  const raw = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  let s = '';
  for (const b of raw) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

let cachedToken: { value: Promise<string>; expires: number } | null = null;

/**
 * OAuth access token for FCM from the service account (a signed JWT, RS256). Cached until a
 * minute before it expires; devices sending at the same moment share one request.
 */
function accessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expires > now + 60) return cachedToken.value;
  const value = fetchAccessToken(sa, now);
  cachedToken = { value, expires: now + 3300 };
  value.catch(() => {
    cachedToken = null;
  });
  return value;
}

async function fetchAccessToken(sa: ServiceAccount, now: number): Promise<string> {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    'pkcs8',
    der,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`)),
  );
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${b64url(signature)}`,
    }),
  });
  if (!res.ok) throw new Error(`Google token request failed (${res.status})`);
  const body = (await res.json()) as { access_token: string };
  return body.access_token;
}

const PEOPLE_URL = /^\/people\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only in-app group links and exact /people/<uuid> links are passed on (the service worker opens them on this site). */
function safeUrl(url: unknown): string {
  if (typeof url !== 'string') return '/inbox';
  if (/^\/groups\/[A-Za-z0-9/?=&_-]*$/.test(url) || PEOPLE_URL.test(url)) return url;
  return '/inbox';
}

/**
 * One device. Data-only message: the app's service worker shows it (title, body) and opens url
 * on tap, the same on Android Chrome and iPhone Home Screen apps.
 * Returns 'sent', 'gone' (token no longer valid) or 'failed'.
 */
async function sendOne(
  sa: ServiceAccount,
  token: string,
  n: Notification,
): Promise<'sent' | 'gone' | 'failed'> {
  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await accessToken(sa)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token,
          data: {
            notification_id: n.id,
            type: n.type,
            title: n.title,
            body: n.body,
            url: safeUrl(n.data?.url),
          },
          webpush: { headers: { Urgency: 'high', TTL: '86400' } },
          android: { priority: 'high' },
        },
      }),
    },
  );
  if (res.ok) return 'sent';
  const text = await res.text();
  if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(text)) {
    return 'gone';
  }
  if (res.status === 400 && /INVALID_ARGUMENT/.test(text) && /token/i.test(text)) return 'gone';
  console.error('FCM send failed', res.status, text.slice(0, 300));
  return 'failed';
}

export async function handle(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  const secret = Deno.env.get('PUSH_WEBHOOK_SECRET') ?? '';
  if (secret.length < 16 || !sameSecret(req.headers.get('x-push-secret') ?? '', secret)) {
    return json(401, { error: 'Not allowed' });
  }

  let notificationId: unknown;
  try {
    notificationId = ((await req.json()) as { notification_id?: unknown }).notification_id;
  } catch {
    return json(400, { error: 'Bad body' });
  }
  if (typeof notificationId !== 'string' || !/^[0-9a-f-]{36}$/.test(notificationId)) {
    return json(400, { error: 'Bad notification_id' });
  }

  let sa: ServiceAccount;
  try {
    sa = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? '') as ServiceAccount;
    if (!sa.project_id || !sa.client_email || !sa.private_key) throw new Error('incomplete');
  } catch {
    console.error('FCM_SERVICE_ACCOUNT secret is missing or not the Firebase JSON file');
    return json(500, { error: 'Push is not set up' });
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const { data: n, error } = await db
    .from('notifications')
    .select('id, user_id, type, title, body, data, pushed_at')
    .eq('id', notificationId)
    .maybeSingle<Notification>();
  if (error) return json(500, { error: 'Could not read the notification' });
  if (!n) return json(404, { error: 'No such notification' });
  if (n.pushed_at) return json(200, { skipped: 'already pushed' });

  const { data: devices, error: tokErr } = await db
    .from('device_tokens')
    .select('token')
    .eq('user_id', n.user_id);
  if (tokErr) return json(500, { error: 'Could not read devices' });

  const results = await Promise.all(
    (devices ?? []).map(async (d: { token: string }) => ({
      token: d.token,
      result: await sendOne(sa, d.token, n).catch((e) => {
        console.error('FCM send error', String(e));
        return 'failed' as const;
      }),
    })),
  );

  const gone = results.filter((r) => r.result === 'gone').map((r) => r.token);
  if (gone.length > 0) await db.from('device_tokens').delete().in('token', gone);
  await db.from('notifications').update({ pushed_at: new Date().toISOString() }).eq('id', n.id);

  return json(200, {
    sent: results.filter((r) => r.result === 'sent').length,
    removed: gone.length,
    failed: results.filter((r) => r.result === 'failed').length,
  });
}

Deno.serve(handle);
