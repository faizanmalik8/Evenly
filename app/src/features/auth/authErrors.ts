import { RequestTimeoutError } from '@/lib/fetchWithTimeout';

/** Supabase Auth error codes we explain in plain words. Anything else falls back to its message. */
const messages = {
  invalid_credentials: 'Email or password is wrong.',
  user_already_exists: 'An account with this email already exists. Log in instead.',
  email_exists: 'An account with this email already exists. Log in instead.',
  weak_password: 'Choose a stronger password: at least 8 characters.',
  same_password: 'Your new password must be different from the old one.',
  email_not_confirmed: 'This email is not confirmed yet. Check your inbox for the link.',
  email_address_invalid: 'This email address is not valid.',
  over_email_send_rate_limit: 'Too many emails sent. Please wait a few minutes and try again.',
  over_request_rate_limit: 'Too many attempts. Please wait a minute and try again.',
  signup_disabled: 'New sign-ups are turned off right now.',
  session_not_found: 'Your session has ended. Please log in again.',
  reauthentication_needed: 'Please log in again before changing your password.',
} as const satisfies Record<string, string>;

function messageFor(code: string): string | undefined {
  return (messages as Record<string, string>)[code];
}

export function describeAuthError(error: unknown): string {
  if (error instanceof RequestTimeoutError)
    return 'The server took too long to answer. Please try again.';
  if (typeof navigator !== 'undefined' && !navigator.onLine)
    return "You're offline. Check your internet connection.";
  const code = (error as { code?: unknown } | null)?.code;
  const known = typeof code === 'string' ? messageFor(code) : undefined;
  if (known) return known;
  if (error instanceof Error && error.message) {
    if (/invalid login credentials/i.test(error.message)) return messages.invalid_credentials;
    if (/already registered/i.test(error.message)) return messages.user_already_exists;
    if (/failed to fetch|network/i.test(error.message))
      return "Couldn't reach the server. Check your internet connection.";
    return error.message;
  }
  return 'Something went wrong. Please try again.';
}
