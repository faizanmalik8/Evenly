import { z } from 'zod';
import { fullNameSchema } from '@/features/auth/schemas';
import { normaliseWalletNumber, phoneInputProblem, toE164 } from '@/lib/phone';
import type { PaymentMethodType } from './types';

/** The part typed after the fixed +92. Output is E.164 (+923001234567). */
export const phoneFieldSchema = z
  .string()
  .superRefine((v, ctx) => {
    const problem = phoneInputProblem(v);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  })
  .transform((v) => toE164(v));

export const setupSchema = z.object({ phone: phoneFieldSchema });
export type SetupValues = z.input<typeof setupSchema>;

export const editProfileSchema = z.object({ fullName: fullNameSchema, phone: phoneFieldSchema });
export type EditProfileValues = z.input<typeof editProfileSchema>;

export const paymentMethodTypes: { value: PaymentMethodType; label: string }[] = [
  { value: 'bank', label: 'Bank' },
  { value: 'raast', label: 'Raast' },
  { value: 'jazzcash', label: 'JazzCash' },
  { value: 'easypaisa', label: 'Easypaisa' },
  { value: 'other', label: 'Other' },
];

export const MAX_ACCOUNT_NUMBER = 34;

/** Wallets are always a Pakistani mobile number; the rest stay free-form (Feature List A3). */
export function isWalletType(type: PaymentMethodType): boolean {
  return type === 'jazzcash' || type === 'easypaisa';
}

export const paymentMethodSchema = z
  .object({
    type: z.enum(['bank', 'raast', 'jazzcash', 'easypaisa', 'other']),
    title: z
      .string()
      .trim()
      .min(1, 'Give it a title, e.g. Meezan Bank')
      .max(60, 'Use at most 60 characters'),
    accountHolder: z
      .string()
      .trim()
      .min(1, 'Enter the account holder name')
      .max(80, 'Use at most 80 characters'),
    accountNumber: z
      .string()
      .trim()
      .min(1, 'Enter the account number')
      .max(MAX_ACCOUNT_NUMBER, `Use at most ${MAX_ACCOUNT_NUMBER} characters`),
    isDefault: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (isWalletType(v.type) && v.accountNumber && !normaliseWalletNumber(v.accountNumber)) {
      ctx.addIssue({
        code: 'custom',
        path: ['accountNumber'],
        message: 'Enter the mobile number for this wallet, e.g. 03001234567',
      });
    }
  })
  .transform((v) => ({
    ...v,
    accountNumber: isWalletType(v.type)
      ? (normaliseWalletNumber(v.accountNumber) ?? v.accountNumber)
      : v.accountNumber,
  }));
export type PaymentMethodValues = z.input<typeof paymentMethodSchema>;
export type PaymentMethodInput = z.output<typeof paymentMethodSchema>;

/**
 * Figma masks: mobile numbers as "0300 •••• 890"; anything else keeps only the last 4,
 * in groups of 4: "•••• •••• •••• 1190".
 */
export function maskAccountNumber(value: string): string {
  const mobile = normaliseWalletNumber(value);
  if (mobile) return `${mobile.slice(0, 4)} •••• ${mobile.slice(-3)}`;
  const compact = value.replace(/\s+/g, '');
  if (compact.length <= 4) return compact;
  const last = compact.slice(-4);
  const hiddenGroups = Math.min(3, Math.ceil((compact.length - 4) / 4));
  return [...Array<string>(hiddenGroups).fill('••••'), last].join(' ');
}

export const PHONE_TAKEN = 'This number is already used by another account.';
