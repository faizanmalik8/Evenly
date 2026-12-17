import { z } from 'zod';
import { parseRupees } from '@/lib/money';

export const MAX_PERSONAL_AMOUNT = 10_000_000;

/** The personal expense form. Matches the checks on public.personal_expenses. */
export const personalExpenseSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Enter a name for the expense')
    .max(80, 'Use at most 80 characters'),
  amount: z.string().transform((v, ctx) => {
    const n = parseRupees(v);
    if (n === null || n <= 0) {
      ctx.addIssue({ code: 'custom', message: 'Enter an amount in whole rupees, like 1,200' });
      return z.NEVER;
    }
    if (n > MAX_PERSONAL_AMOUNT) {
      ctx.addIssue({ code: 'custom', message: 'That is more than Rs 1,00,00,000' });
      return z.NEVER;
    }
    return n;
  }),
  categoryId: z.string(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date')
    .refine((d) => d >= '2000-01-01', 'Pick a date'),
  note: z.string().trim().max(200, 'Use at most 200 characters'),
});

export type PersonalExpenseValues = z.input<typeof personalExpenseSchema>;
