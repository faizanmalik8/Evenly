import { describe, expect, it } from 'vitest';
import { describeAuthError } from './authErrors';
import { logInSchema, newPasswordSchema, signUpSchema } from './schemas';

const issues = (r: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) => Object.fromEntries((r.error?.issues ?? []).map((i) => [String(i.path[0]), i.message]));

describe('signUpSchema', () => {
  const good = {
    fullName: ' Faizan Ahmed ',
    email: ' faizan@example.com ',
    password: 'longenough',
    confirmPassword: 'longenough',
  };

  it('accepts a valid form and trims name and email', () => {
    const r = signUpSchema.safeParse(good);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.fullName).toBe('Faizan Ahmed');
      expect(r.data.email).toBe('faizan@example.com');
    }
  });
  it('requires passwords to match', () => {
    const r = signUpSchema.safeParse({ ...good, confirmPassword: 'different1' });
    expect(issues(r).confirmPassword).toBe("Passwords don't match");
  });
  it('requires 8+ character passwords, a name and a valid email', () => {
    const r = signUpSchema.safeParse({
      fullName: '  ',
      email: 'nope',
      password: 'short',
      confirmPassword: 'short',
    });
    const e = issues(r);
    expect(e.fullName).toMatch(/name/);
    expect(e.email).toMatch(/valid email/);
    expect(e.password).toMatch(/8 characters/);
  });
});

describe('logInSchema', () => {
  it('does not apply the length rule to existing passwords', () => {
    expect(logInSchema.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true);
    expect(issues(logInSchema.safeParse({ email: 'a@b.co', password: '' })).password).toMatch(
      /Enter your password/,
    );
  });
});

describe('newPasswordSchema', () => {
  it('requires a match', () => {
    expect(
      newPasswordSchema.safeParse({ password: 'abcdefgh', confirmPassword: 'abcdefgh' }).success,
    ).toBe(true);
    expect(
      issues(newPasswordSchema.safeParse({ password: 'abcdefgh', confirmPassword: 'abcdefgX' }))
        .confirmPassword,
    ).toMatch(/match/);
  });
});

describe('describeAuthError', () => {
  it('explains known Supabase codes', () => {
    expect(describeAuthError({ code: 'invalid_credentials', message: 'x' })).toMatch(
      /Email or password is wrong/,
    );
    expect(describeAuthError({ code: 'user_already_exists' })).toMatch(/Log in instead/);
  });
  it('recognises older message-only errors', () => {
    expect(describeAuthError(new Error('Invalid login credentials'))).toMatch(/wrong/);
  });
  it('falls back to the message, then a generic line', () => {
    expect(describeAuthError(new Error('Custom'))).toBe('Custom');
    expect(describeAuthError(null)).toMatch(/Something went wrong/);
  });
});
