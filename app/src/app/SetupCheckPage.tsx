import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AppHeader, Card, Chip, QueryBoundary } from '@/components/ui';
import { getEnv } from '@/lib/env';
import { createFetchWithTimeout } from '@/lib/fetchWithTimeout';

/**
 * Phase 0 placeholder for "/". Proves the app can reach Supabase, using the same
 * loading / error / retry path every real screen will use. Replaced by Home in Phase 3.
 */
async function checkSupabase(): Promise<{ name: string; version: string }> {
  const env = getEnv();
  const res = await createFetchWithTimeout(env.requestTimeoutMs)(
    `${env.supabaseUrl}/auth/v1/health`,
    {
      headers: { apikey: env.supabaseAnonKey },
    },
  );
  if (!res.ok) {
    const err = new Error(
      `Supabase answered ${res.status}. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.`,
    );
    Object.assign(err, { status: res.status });
    throw err;
  }
  const body = (await res.json()) as { name?: string; version?: string };
  return { name: body.name ?? 'GoTrue', version: body.version ?? 'unknown' };
}

export function SetupCheckPage() {
  const query = useQuery({ queryKey: ['setup-check'], queryFn: checkSupabase });
  return (
    <>
      <AppHeader eyebrow="Phase 0" title="Evenly setup" />
      <main className="flex flex-col gap-4 px-4 pb-8">
        <QueryBoundary
          query={query}
          loadingLabel="Contacting Supabase…"
          errorTitle="Can't reach Supabase"
        >
          {(data) => (
            <Card className="flex items-center justify-between gap-3">
              <div>
                <p className="text-heading font-semibold">Supabase connected</p>
                <p className="text-small text-muted">
                  Auth service {data.name} {data.version}
                </p>
              </div>
              <Chip status="confirmed" label="Connected" />
            </Card>
          )}
        </QueryBoundary>
        {import.meta.env.DEV && (
          <Link
            to="/dev/design"
            className="text-body font-semibold text-primary underline-offset-4 hover:underline"
          >
            Open the design system page
          </Link>
        )}
      </main>
    </>
  );
}
