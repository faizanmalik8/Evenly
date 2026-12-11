import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { getSupabase } from '@/lib/supabase';
import { AuthContext, type AuthState } from './authContext';

/** THE one place auth state is read. See authContext.ts and RouteGuard.tsx. */
/** Reading the session is local, but give it a hard limit so the app never waits forever. */
const SESSION_TIMEOUT_MS = 10_000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabase();

    const timeout = new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error('Checking your sign-in took too long.')),
        SESSION_TIMEOUT_MS,
      ),
    );

    Promise.race([supabase.auth.getSession(), timeout])
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setState({ status: 'error', message: error.message });
        else
          setState(
            data.session ? { status: 'signedIn', session: data.session } : { status: 'signedOut' },
          );
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setState({ status: 'error', message: err instanceof Error ? err.message : String(err) });
      });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (cancelled) return;
      setState(session ? { status: 'signedIn', session } : { status: 'signedOut' });
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((a) => a + 1);
  }, []);

  return <AuthContext.Provider value={{ ...state, retry }}>{children}</AuthContext.Provider>;
}
