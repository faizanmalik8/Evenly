import { z } from 'zod';

/**
 * Environment variables, validated once at startup.
 * A missing or malformed value shows a full-screen error (see EnvErrorScreen)
 * instead of a blank page or a request that hangs.
 */
const envSchema = z.object({
  VITE_SUPABASE_URL: z
    .string({ error: 'is missing' })
    .trim()
    .min(1, 'is missing')
    .pipe(z.url({ error: 'must be a full URL, e.g. https://abcd.supabase.co' }))
    .refine(hasNoPath, {
      message:
        'must be only the project URL, e.g. https://abcd.supabase.co. Remove anything after the domain, such as /rest/v1/.',
    }),
  VITE_SUPABASE_ANON_KEY: z
    .string({ error: 'is missing' })
    .trim()
    .min(20, 'is missing or too short')
    .refine((k) => !looksLikeServiceKey(k), {
      message:
        'looks like a service_role / secret key. Use the anon (public) key; the secret key must never be in the app.',
    }),
  VITE_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
  // Push (Phase 6, docs/FCM-Setup.md). Optional: when any is missing the app works without push.
  VITE_FIREBASE_API_KEY: z.string().trim().optional(),
  VITE_FIREBASE_PROJECT_ID: z.string().trim().optional(),
  VITE_FIREBASE_MESSAGING_SENDER_ID: z.string().trim().optional(),
  VITE_FIREBASE_APP_ID: z.string().trim().optional(),
  VITE_FIREBASE_VAPID_KEY: z.string().trim().optional(),
});

/** Firebase web config. Not secret: it only identifies the app (the private key is server-only). */
export type FirebaseConfig = {
  apiKey: string;
  projectId: string;
  messagingSenderId: string;
  appId: string;
  vapidKey: string;
};

export type Env = {
  supabaseUrl: string;
  supabaseAnonKey: string;
  requestTimeoutMs: number;
  /** Null until all five VITE_FIREBASE_* values are set; push is then hidden. */
  firebase: FirebaseConfig | null;
};

export type EnvResult = { ok: true; env: Env } | { ok: false; problems: string[] };

/** True when the URL is only an origin (a trailing "/" is allowed): no path, query or hash. */
function hasNoPath(url: string): boolean {
  if (!URL.canParse(url)) return true; // not a URL at all: the z.url() check above reports it
  const u = new URL(url);
  return (u.pathname === '/' || u.pathname === '') && !u.search && !u.hash;
}

/** Detects a Supabase secret key: new-style `sb_secret_...` or a legacy JWT with role service_role. */
export function looksLikeServiceKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3 || !parts[1]) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))) as {
      role?: unknown;
    };
    return payload.role === 'service_role';
  } catch {
    return false;
  }
}

function firebaseFrom(d: {
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  VITE_FIREBASE_APP_ID?: string;
  VITE_FIREBASE_VAPID_KEY?: string;
}): FirebaseConfig | null {
  const c = {
    apiKey: d.VITE_FIREBASE_API_KEY ?? '',
    projectId: d.VITE_FIREBASE_PROJECT_ID ?? '',
    messagingSenderId: d.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
    appId: d.VITE_FIREBASE_APP_ID ?? '',
    vapidKey: d.VITE_FIREBASE_VAPID_KEY ?? '',
  };
  return Object.values(c).every((v) => v.length > 0) ? c : null;
}

export function parseEnv(raw: Record<string, unknown>): EnvResult {
  const cleaned = Object.fromEntries(
    Object.entries(raw).map(([k, v]) => [k, v === '' ? undefined : v]),
  );
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    return {
      ok: false,
      problems: result.error.issues.map((i) => `${String(i.path[0])} ${i.message}`),
    };
  }
  return {
    ok: true,
    env: {
      supabaseUrl: result.data.VITE_SUPABASE_URL.replace(/\/+$/, ''),
      supabaseAnonKey: result.data.VITE_SUPABASE_ANON_KEY,
      requestTimeoutMs: result.data.VITE_REQUEST_TIMEOUT_MS,
      firebase: firebaseFrom(result.data),
    },
  };
}

export const envResult: EnvResult = parseEnv(import.meta.env as Record<string, unknown>);

/** Use only inside the part of the app that renders after the env check passed. */
export function getEnv(): Env {
  if (!envResult.ok) throw new Error('Environment is invalid: ' + envResult.problems.join('; '));
  return envResult.env;
}
