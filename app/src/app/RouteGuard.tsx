import { useEffect } from 'react';
import { Navigate, Outlet, useLocation, useMatches } from 'react-router-dom';
import { ErrorState, LoadingState } from '@/components/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useMyProfile } from '@/features/profile/hooks';
import { prefetchHome } from './prefetch';
import { describeError } from '@/lib/queryClient';
import { useAuth } from './authContext';

/**
 * Each route declares who may see it with `handle: { access }`:
 * - 'public'    only when signed out (welcome, log in, sign up). Signed-in users go home.
 * - 'setup'     signed in, phone number not saved yet (first-time setup). Others go home.
 * - 'protected' signed in AND set up. Signed-out users go to Welcome; no phone yet -> setup.
 * - 'any'       everyone (the screen handles each state itself, e.g. the reset-password link).
 * This is the ONLY component that redirects based on auth. Screens must not redirect on their own.
 */
export type RouteAccess = 'public' | 'setup' | 'protected' | 'any';
export type RouteHandle = { access?: RouteAccess };

export const SIGNED_OUT_HOME = '/welcome';
export const SIGNED_IN_HOME = '/';
export const SETUP_PATH = '/setup';

/**
 * Where to go after signing in, e.g. a group join link opened while signed out.
 * Kept per browser tab; cleared once the user reaches it.
 */
const RETURN_KEY = 'evenly.returnTo';

function readReturnTo(): string | null {
  try {
    const v = sessionStorage.getItem(RETURN_KEY);
    return v && v.startsWith('/') && !v.startsWith('//') ? v : null;
  } catch {
    return null;
  }
}

export function RouteGuard() {
  const auth = useAuth();
  const location = useLocation();
  const matches = useMatches();
  const access: RouteAccess =
    [...matches]
      .reverse()
      .map((m) => (m.handle as RouteHandle | undefined)?.access)
      .find(Boolean) ?? 'protected';

  const needsProfile = auth.status === 'signedIn' && (access === 'protected' || access === 'setup');
  const profile = useMyProfile(
    needsProfile && auth.status === 'signedIn' ? auth.session.user.id : undefined,
  );

  const qc = useQueryClient();
  const signedInId = auth.status === 'signedIn' ? auth.session.user.id : null;
  useEffect(() => {
    if (signedInId) prefetchHome(qc, signedInId);
  }, [qc, signedInId]);

  const path = location.pathname + location.search;
  const remember = auth.status === 'signedOut' && (access === 'protected' || access === 'setup');
  useEffect(() => {
    try {
      if (remember && location.pathname !== SIGNED_IN_HOME)
        sessionStorage.setItem(RETURN_KEY, path);
      else if (readReturnTo() === path && access === 'protected')
        sessionStorage.removeItem(RETURN_KEY);
    } catch {
      // storage blocked: the user simply lands on Home
    }
  }, [remember, path, access, location.pathname]);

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

  if (auth.status === 'signedOut') {
    if (access === 'public') return <Outlet />;
    return <Navigate to={SIGNED_OUT_HOME} replace state={{ from: location.pathname }} />;
  }

  // Signed in from here on.
  if (access === 'public') return <Navigate to={readReturnTo() ?? SIGNED_IN_HOME} replace />;

  if (profile.isPending) return <LoadingState label="Loading your profile…" />;
  if (profile.isError) {
    return (
      <ErrorState
        title="Couldn't load your profile"
        description={describeError(profile.error)}
        onRetry={() => void profile.refetch()}
        retrying={profile.isFetching}
      />
    );
  }

  const isSetUp = Boolean(profile.data.phone);
  if (access === 'protected' && !isSetUp) return <Navigate to={SETUP_PATH} replace />;
  if (access === 'setup' && isSetUp)
    return <Navigate to={readReturnTo() ?? SIGNED_IN_HOME} replace />;
  return <Outlet />;
}
