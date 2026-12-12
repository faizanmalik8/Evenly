/**
 * Group join codes (NOTES.md 2026-12-12): 10 characters from an alphabet without look-alikes
 * (no 0/O/1/I/L). Stored as ABCDE23456, shown as ABCDE-23456. People may type it in any case,
 * with spaces or dashes, or scan a QR that holds a link like https://site/join/ABCDE23456.
 */

export const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/;

/** ABCDE23456 -> ABCDE-23456 */
export function formatJoinCode(code: string): string {
  return code.length === 10 ? `${code.slice(0, 5)}-${code.slice(5)}` : code;
}

/** Uppercases and drops anything that is not a letter or digit. */
export function cleanJoinCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidJoinCode(code: string): boolean {
  return CODE_RE.test(code);
}

/**
 * Gets the code out of whatever was typed, pasted or scanned: a bare code, a formatted code,
 * or a join link from any site (localhost, Vercel, a custom domain). Null if there is none.
 */
export function extractJoinCode(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  const fromLink = /\/join\/([A-Za-z0-9-]+)/.exec(text);
  const candidate = cleanJoinCode(fromLink?.[1] ?? text);
  return isValidJoinCode(candidate) ? candidate : null;
}

/** The link a group QR holds: drawn from the current site, so it works on localhost and Vercel. */
export function joinLink(code: string, origin: string = window.location.origin): string {
  return `${origin}/join/${code}`;
}
