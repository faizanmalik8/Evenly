/**
 * Pakistani mobile numbers (NOTES.md, 2026-12-12).
 * The field shows a fixed "+92"; the user types the 10 digits that start with 3, e.g. 3001234567.
 * Stored as E.164: +923001234567. Shown as 0300 1234567 (Figma Profile).
 */

/** The prefix shown in front of the field. */
export const PK_PREFIX = '+92';

const LOCAL_RE = /^3\d{9}$/;
const E164_RE = /^\+923\d{9}$/;

/** Removes spaces, dashes and brackets people type or paste. Keeps digits and a leading +. */
export function cleanPhoneInput(raw: string): string {
  return raw.replace(/[\s\-()]/g, '');
}

/** Why the typed part is not valid, or null when it is. Typed part = what comes after +92. */
export function phoneInputProblem(raw: string): string | null {
  const v = cleanPhoneInput(raw);
  if (v === '') return 'Enter your mobile number';
  if (!/^\d+$/.test(v)) return 'Use digits only';
  if (v.startsWith('0') || v.startsWith('92'))
    return 'Start with 3. Leave out the 0 or 92 at the front';
  if (!v.startsWith('3')) return 'Pakistani mobile numbers start with 3';
  if (v.length !== 10) return 'Enter the 10 digits after +92, e.g. 3001234567';
  return LOCAL_RE.test(v) ? null : 'Enter the 10 digits after +92, e.g. 3001234567';
}

/** Typed part (3001234567) -> E.164 (+923001234567). Throws if invalid: validate first. */
export function toE164(raw: string): string {
  const v = cleanPhoneInput(raw);
  if (!LOCAL_RE.test(v)) throw new Error('Invalid Pakistani mobile number');
  return `${PK_PREFIX}${v}`;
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

/** Wallet numbers (JazzCash, Easypaisa): accept 03001234567, 3001234567, +923001234567, 923001234567. */
export function normaliseWalletNumber(raw: string): string | null {
  const v = cleanPhoneInput(raw);
  const m = /^(?:\+92|92|0)?(3\d{9})$/.exec(v);
  return m ? `0${m[1]}` : null;
}
