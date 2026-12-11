import { createContext, useContext } from 'react';
import type { Session } from '@supabase/supabase-js';

/**
 * Auth state, read in ONE place (AuthProvider). Screens call useAuth() to get it;
 * redirects based on it live only in RouteGuard (app/RouteGuard.tsx).
 */
export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; session: Session }
  | { status: 'error'; message: string };

export type AuthContextValue = AuthState & { retry: () => void };

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
