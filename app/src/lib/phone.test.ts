import { describe, expect, it } from 'vitest';
import {
  formatPhone,
  normaliseWalletNumber,
  phoneInputProblem,
  toE164,
  toLocalInput,
} from './phone';

describe('phoneInputProblem and toE164', () => {
  const validForms = [
    '3001234567',
    '03001234567',
    '0300 1234567',
    '0300-1234567',
    '923001234567',
    '+923001234567',
    '00923001234567',
    '345 1234567',
    '300-123-4567',
  ];

  it.each(validForms)('accepts %s and converts to E.164', (v) => {
    expect(phoneInputProblem(v)).toBeNull();
    expect(toE164(v)).toMatch(/^\+923\d{9}$/);
  });

  it('normalises every common form of 0300 1234567 to +923001234567', () => {
    for (const v of [
      '3001234567',
      '03001234567',
      '0300 1234567',
      '0300-1234567',
      '923001234567',
      '+923001234567',
      '00923001234567',
    ]) {
      expect(toE164(v)).toBe('+923001234567');
    }
  });

  it('asks for a number when empty', () => {
    expect(phoneInputProblem('  ')).toMatch(/Enter your mobile/);
  });

  it.each([
    '4001234567',
    '04001234567',
    '300abc4567',
    '300123456',
    '30012345678',
    '++923001234567',
    '+447911123456',
    '009203001234567',
  ])('rejects wrong number %s', (v) => {
    expect(phoneInputProblem(v)).toBe('Enter a mobile number like 0300 1234567');
    expect(() => toE164(v)).toThrow();
  });
});

describe('conversions', () => {
  it('gets the typed part back from E.164', () => {
    expect(toLocalInput('+923001234567')).toBe('3001234567');
    expect(toLocalInput(null)).toBe('');
    expect(toLocalInput('+441234')).toBe('');
  });
  it('formats for display as in Figma', () => {
    expect(formatPhone('+923004128890')).toBe('0300 4128890');
    expect(formatPhone(null)).toBe('');
  });
  it('normalises wallet numbers in any common form', () => {
    for (const v of ['03001234567', '3001234567', '+923001234567', '92 300 1234567']) {
      expect(normaliseWalletNumber(v)).toBe('03001234567');
    }
    expect(normaliseWalletNumber('0400123456')).toBeNull();
    expect(normaliseWalletNumber('PK36SCBL0000001123456702')).toBeNull();
  });
});
