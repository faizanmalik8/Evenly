import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabase } from '@/lib/supabase';
import { forgetThisDevice } from '@/features/notifications/push';

/**
 * Auth actions. None of them navigate: when the session changes, AuthProvider updates and
 * the route guard sends the user to the right screen (CLAUDE.md: redirects live only there).
 */

function throwIf(error: unknown) {
  if (error) throw error;
}

export type SignUpResult = { needsEmailConfirmation: boolean };

export function useSignUp() {
  return useMutation({
    mutationFn: async (v: { fullName: string; email: string; password: string }) => {
      const { data, error } = await getSupabase().auth.signUp({
        email: v.email,
        password: v.password,
        options: { data: { full_name: v.fullName } },
      });
      throwIf(error);
      // With "Confirm email" off (NOTES.md) Supabase signs the user in at once.
      // If it is ever turned on, there is no session yet and we say so.
      return { needsEmailConfirmation: !data.session } satisfies SignUpResult;
    },
  });
}

export function useLogIn() {
  return useMutation({
    mutationFn: async (v: { email: string; password: string }) => {
      const { error } = await getSupabase().auth.signInWithPassword(v);
      throwIf(error);
    },
  });
}

export function useLogOut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      // While still signed in: stop pushes to this device (best effort, capped at 5 seconds).
      await forgetThisDevice();
      const { error } = await getSupabase().auth.signOut();
      throwIf(error);
    },
    // Drop everything cached for this user so the next account starts clean.
    onSuccess: () => qc.clear(),
  });
}

export function useSendPasswordReset() {
  return useMutation({
    mutationFn: async (email: string) => {
      const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      throwIf(error);
    },
  });
}

/** Sets a new password for the signed-in user (reset link, or Account settings). */
export function useSetPassword() {
  return useMutation({
    mutationFn: async (password: string) => {
      const { error } = await getSupabase().auth.updateUser({ password });
      throwIf(error);
    },
  });
}

/** Checks the current password before changing it (Account settings). */
export function useChangePassword() {
  return useMutation({
    mutationFn: async (v: { email: string; currentPassword: string; newPassword: string }) => {
      const supabase = getSupabase();
      const check = await supabase.auth.signInWithPassword({
        email: v.email,
        password: v.currentPassword,
      });
      if (check.error) {
        throw Object.assign(new Error('Your current password is wrong.'), {
          code: 'current_password_wrong',
        });
      }
      const { error } = await supabase.auth.updateUser({ password: v.newPassword });
      throwIf(error);
    },
  });
}
