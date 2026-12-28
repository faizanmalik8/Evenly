/**
 * Pakistani mobile numbers (NOTES.md, 2026-12-12, updated 2026-12-28).
 * Accepts local or international Pakistani mobile forms (3001234567, 03001234567, 0300 1234567,
 * 0300-1234567, 923001234567, +923001234567, 00923001234567).
 * Stored as E.164: +923001234567. Shown as 0300 1234567 (Figma Profile).
 */

/** The prefix shown in front of the field. */
export const PK_PREFIX = '+92';

const E164_RE = /^\+923\d{9}$/;

/** Removes spaces, dashes and brackets people type or paste. Keeps digits and a leading +. */
export function cleanPhoneInput(raw: string): string {
  return raw.replace(/[\s\-()]/g, '');
}

/**
 * Shared parser used by both phoneInputProblem() and toE164().
 * Extracts the 10-digit Pakistani mobile number starting with 3 (e.g. 3001234567),
 * or returns null when the input is not a valid Pakistani mobile number.
 */
export function extractLocalMobile(raw: string): string | null {
  const v = cleanPhoneInput(raw);
  const m = /^(?:\+92|0092|92|0)?(3\d{9})$/.exec(v);
  return m?.[1] ?? null;
}

/** Why the typed number is not valid, or null when it is. */
export function phoneInputProblem(raw: string): string | null {
  if (cleanPhoneInput(raw) === '') return 'Enter your mobile number';
  return extractLocalMobile(raw) ? null : 'Enter a mobile number like 0300 1234567';
}

/** Any accepted Pakistani mobile form -> E.164 (+923001234567). Throws if invalid: validate first. */
export function toE164(raw: string): string {
  const local = extractLocalMobile(raw);
  if (!local) throw new Error('Invalid Pakistani mobile number');
  return `${PK_PREFIX}${local}`;
}

/** E.164 (+923001234567) -> the typed part (3001234567), for filling an edit form. */
export function toLocalInput(e164: string | null | undefined): string {
  if (!e164 || !E164_RE.test(e164)) return '';
  return e164.slice(3);
}

/** E.164 (+923001234567) -> 0300 1234567. Anything else is returned unchanged. */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return '';
  if (!E164_RE.test(e164)) return e164;
  const local = `0${e164.slice(3)}`;
  return `${local.slice(0, 4)} ${local.slice(4)}`;
}

/** Wallet numbers (JazzCash, Easypaisa): accept 03001234567, 3001234567, +923001234567, 923001234567, 00923001234567. */
export function normaliseWalletNumber(raw: string): string | null {
  const local = extractLocalMobile(raw);
  return local ? `0${local}` : null;
}
