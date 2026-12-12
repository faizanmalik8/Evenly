import { describe, expect, it } from 'vitest';
import {
  formatPhone,
  normaliseWalletNumber,
  phoneInputProblem,
  toE164,
  toLocalInput,
} from './phone';

describe('phoneInputProblem', () => {
  it.each(['3001234567', '345 1234567', '300-123-4567', '3111111111'])('accepts %s', (v) => {
    expect(phoneInputProblem(v)).toBeNull();
  });

  it('asks for a number when empty', () => {
    expect(phoneInputProblem('  ')).toMatch(/Enter your mobile/);
  });
  it('rejects a leading 0 or 92', () => {
    expect(phoneInputProblem('03001234567')).toMatch(/Leave out the 0 or 92/);
    expect(phoneInputProblem('923001234567')).toMatch(/Leave out the 0 or 92/);
  });
  it('rejects numbers that do not start with 3', () => {
    expect(phoneInputProblem('4001234567')).toMatch(/start with 3/);
  });
  it('rejects letters and wrong lengths', () => {
    expect(phoneInputProblem('300abc4567')).toMatch(/digits only/);
    expect(phoneInputProblem('+923001234567')).toMatch(/digits only/);
    expect(phoneInputProblem('300123456')).toMatch(/10 digits/);
    expect(phoneInputProblem('30012345678')).toMatch(/10 digits/);
  });
});

describe('conversions', () => {
  it('builds E.164 from the typed part', () => {
    expect(toE164('300 1234567')).toBe('+923001234567');
    expect(() => toE164('03001234567')).toThrow();
  });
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
