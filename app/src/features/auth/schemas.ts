import { z } from 'zod';

export const MIN_PASSWORD = 8;

const email = z
  .string()
  .trim()
  .min(1, 'Enter your email address')
  .pipe(z.email({ error: 'Enter a valid email address' }));

const newPassword = z
  .string()
  .min(MIN_PASSWORD, `Use at least ${MIN_PASSWORD} characters`)
  .max(72, 'Use at most 72 characters');

export const fullNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter your name')
  .max(80, 'Use at most 80 characters');

export const signUpSchema = z
  .object({
    fullName: fullNameSchema,
    email,
    password: newPassword,
    confirmPassword: z.string().min(1, 'Type your password again'),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: "Passwords don't match",
  });
export type SignUpValues = z.input<typeof signUpSchema>;

export const logInSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password'),
});
export type LogInValues = z.input<typeof logInSchema>;

export const forgotPasswordSchema = z.object({ email });
export type ForgotPasswordValues = z.input<typeof forgotPasswordSchema>;

export const newPasswordSchema = z
  .object({
    password: newPassword,
    confirmPassword: z.string().min(1, 'Type your password again'),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: "Passwords don't match",
  });
export type NewPasswordValues = z.input<typeof newPasswordSchema>;
