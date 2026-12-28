import { describe, expect, it } from 'vitest';
import { editProfileSchema, maskAccountNumber, paymentMethodSchema, setupSchema } from './schemas';

describe('setupSchema', () => {
  it('turns common Pakistani mobile forms into E.164', () => {
    for (const phone of [
      '300 1234567',
      '03001234567',
      '0300-1234567',
      '+923001234567',
      '00923001234567',
    ]) {
      const r = setupSchema.safeParse({ phone });
      expect(r.success && r.data.phone).toBe('+923001234567');
    }
  });
  it('rejects an invalid mobile number with a clear message', () => {
    const r = setupSchema.safeParse({ phone: '04001234567' });
    expect(r.success).toBe(false);
    if (!r.success)
      expect(r.error.issues[0]?.message).toBe('Enter a mobile number like 0300 1234567');
  });
});

describe('editProfileSchema', () => {
  it('needs a name and a valid phone', () => {
    expect(editProfileSchema.safeParse({ fullName: 'Ali', phone: '3001234567' }).success).toBe(
      true,
    );
    expect(editProfileSchema.safeParse({ fullName: ' ', phone: '3001234567' }).success).toBe(false);
  });
});

describe('paymentMethodSchema', () => {
  const base = {
    type: 'bank' as const,
    title: 'Meezan Bank',
    accountHolder: 'Faizan Ahmed',
    accountNumber: 'PK36 MEZN 0001 0201 0455 8219',
    isDefault: false,
  };

  it('keeps bank numbers free-form', () => {
    const r = paymentMethodSchema.safeParse(base);
    expect(r.success && r.data.accountNumber).toBe(base.accountNumber);
  });
  it('requires title, holder and number', () => {
    const r = paymentMethodSchema.safeParse({
      ...base,
      title: '',
      accountHolder: ' ',
      accountNumber: '',
    });
    expect(r.success).toBe(false);
    if (!r.success)
      expect(r.error.issues.map((i) => i.path[0]).sort()).toEqual([
        'accountHolder',
        'accountNumber',
        'title',
      ]);
  });
  it('limits the number to 34 characters', () => {
    expect(paymentMethodSchema.safeParse({ ...base, accountNumber: '1'.repeat(35) }).success).toBe(
      false,
    );
  });
  it('requires a Pakistani mobile for wallets and normalises it', () => {
    const ok = paymentMethodSchema.safeParse({
      ...base,
      type: 'jazzcash',
      accountNumber: '+92 300 1234567',
    });
    expect(ok.success && ok.data.accountNumber).toBe('03001234567');
    const bad = paymentMethodSchema.safeParse({
      ...base,
      type: 'easypaisa',
      accountNumber: '12345',
    });
    expect(bad.success).toBe(false);
  });
  it('does not force a mobile for Raast or Other', () => {
    expect(
      paymentMethodSchema.safeParse({ ...base, type: 'raast', accountNumber: 'my-raast-id' })
        .success,
    ).toBe(true);
    expect(
      paymentMethodSchema.safeParse({ ...base, type: 'other', accountNumber: 'abc' }).success,
    ).toBe(true);
  });
});

describe('maskAccountNumber', () => {
  it('shows only the last 4', () => {
    expect(maskAccountNumber('0281 0104 5582 1190')).toBe('•••• •••• •••• 1190');
    expect(maskAccountNumber('03004128890')).toBe('0300 •••• 890');
    expect(maskAccountNumber('PK36MEZN0001020104558219')).toBe('•••• •••• •••• 8219');
    expect(maskAccountNumber('123')).toBe('123');
  });
});
