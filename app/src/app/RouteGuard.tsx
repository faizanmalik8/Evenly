import { Navigate, Outlet, useLocation, useMatches } from 'react-router-dom';
import { ErrorState, LoadingState } from '@/components/ui';
import { useAuth } from './authContext';

/**
 * Each route declares who may see it with `handle: { access }`:
 * - 'public'    only when signed out (welcome, log in, sign up). Signed-in users go home.
 * - 'protected' only when signed in. Signed-out users go to the sign-in entry.
 * - 'any'       everyone.
 * This is the ONLY component that redirects based on auth. Screens must not redirect on their own.
 */
export type RouteAccess = 'public' | 'protected' | 'any';
export type RouteHandle = { access?: RouteAccess };

/** Where signed-out users land. Becomes '/welcome' in Phase 1. */
export const SIGNED_OUT_HOME = '/welcome';
export const SIGNED_IN_HOME = '/';

export function RouteGuard() {
  const auth = useAuth();
  const location = useLocation();
  const matches = useMatches();
  const access: RouteAccess =
    [...matches]
      .reverse()
      .map((m) => (m.handle as RouteHandle | undefined)?.access)
      .find(Boolean) ?? 'protected';

  if (access === 'any') return <Outlet />;

  if (auth.status === 'loading') return <LoadingState label="Checking your sign-in…" />;
  if (auth.status === 'error') {
    return (
      <ErrorState
        title="Couldn't check your sign-in"
        description={auth.message}
        onRetry={auth.retry}
      />
    );
  }

  if (access === 'protected' && auth.status === 'signedOut') {
    return <Navigate to={SIGNED_OUT_HOME} replace state={{ from: location.pathname }} />;
  }
  if (access === 'public' && auth.status === 'signedIn') {
    return <Navigate to={SIGNED_IN_HOME} replace />;
  }
  return <Outlet />;
}
