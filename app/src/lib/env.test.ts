import { describe, expect, it } from 'vitest';
import { looksLikeServiceKey, parseEnv } from './env';

const anon = 'sb_publishable_abcdefghijklmnopqrstuvwxyz';
const jwt = (role: string) => `xx.${btoa(JSON.stringify({ role })).replace(/=+$/, '')}.yy`;

describe('parseEnv', () => {
  it('accepts a valid config and trims the trailing slash', () => {
    const r = parseEnv({
      VITE_SUPABASE_URL: 'https://abc.supabase.co/',
      VITE_SUPABASE_ANON_KEY: anon,
    });
    expect(r).toEqual({
      ok: true,
      env: {
        supabaseUrl: 'https://abc.supabase.co',
        supabaseAnonKey: anon,
        requestTimeoutMs: 15000,
        firebase: null,
      },
    });
  });

  it('turns push on only when all five Firebase values are set', () => {
    const base = { VITE_SUPABASE_URL: 'https://abc.supabase.co', VITE_SUPABASE_ANON_KEY: anon };
    const fb = {
      VITE_FIREBASE_API_KEY: 'k',
      VITE_FIREBASE_PROJECT_ID: 'evenly',
      VITE_FIREBASE_MESSAGING_SENDER_ID: '123',
      VITE_FIREBASE_APP_ID: '1:123:web:abc',
      VITE_FIREBASE_VAPID_KEY: 'BVapid',
    };
    const all = parseEnv({ ...base, ...fb });
    expect(all.ok && all.env.firebase?.projectId).toBe('evenly');
    const some = parseEnv({ ...base, ...fb, VITE_FIREBASE_VAPID_KEY: '' });
    expect(some.ok && some.env.firebase).toBe(null);
  });

  it('reports every missing variable by name', () => {
    const r = parseEnv({ VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: undefined });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.problems.join('\n')).toMatch(/VITE_SUPABASE_URL/);
      expect(r.problems.join('\n')).toMatch(/VITE_SUPABASE_ANON_KEY/);
    }
  });

  it('rejects a URL that is not a URL', () => {
    const r = parseEnv({ VITE_SUPABASE_URL: 'abc.supabase', VITE_SUPABASE_ANON_KEY: anon });
    expect(r.ok).toBe(false);
  });

  it.each([
    'https://abc.supabase.co/rest/v1/',
    'https://abc.supabase.co/rest/v1',
    'https://abc.supabase.co/auth/v1',
    'https://abc.supabase.co?x=1',
  ])('rejects a URL with an extra path or query: %s', (url) => {
    const r = parseEnv({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anon });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems[0]).toMatch(/VITE_SUPABASE_URL .*\/rest\/v1/);
  });

  it('refuses a service role key', () => {
    const r = parseEnv({
      VITE_SUPABASE_URL: 'https://abc.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'sb_secret_abcdefghijklmnopqrstuvwxyz',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems[0]).toMatch(/service_role|secret/);
  });

  it('reads a custom timeout', () => {
    const r = parseEnv({
      VITE_SUPABASE_URL: 'https://a.supabase.co',
      VITE_SUPABASE_ANON_KEY: anon,
      VITE_REQUEST_TIMEOUT_MS: '5000',
    });
    expect(r.ok && r.env.requestTimeoutMs).toBe(5000);
  });
});

describe('looksLikeServiceKey', () => {
  it('detects legacy service_role JWTs and new secret keys', () => {
    expect(looksLikeServiceKey(jwt('service_role'))).toBe(true);
    expect(looksLikeServiceKey('sb_secret_123')).toBe(true);
  });
  it('allows anon JWTs and publishable keys', () => {
    expect(looksLikeServiceKey(jwt('anon'))).toBe(false);
    expect(looksLikeServiceKey(anon)).toBe(false);
  });
});
