import { describe, expect, it } from 'vitest';
import { assertRupees, formatRs, parseRupees } from './money';

describe('formatRs', () => {
  it.each([
    [0, 'Rs 0'],
    [5, 'Rs 5'],
    [999, 'Rs 999'],
    [1200, 'Rs 1,200'],
    [24500, 'Rs 24,500'],
    [1234567, 'Rs 1,234,567'],
    [-3400, '-Rs 3,400'],
  ])('formats %i as %s', (value, expected) => {
    expect(formatRs(value)).toBe(expected);
  });

  it('rejects non-integer amounts', () => {
    expect(() => formatRs(12.5)).toThrow(TypeError);
    expect(() => formatRs(Number.NaN)).toThrow(TypeError);
    expect(() => formatRs(Number.POSITIVE_INFINITY)).toThrow(TypeError);
  });
});

describe('parseRupees', () => {
  it.each([
    ['1200', 1200],
    ['1,200', 1200],
    ['  12,000 ', 12000],
    ['Rs 1,200', 1200],
    ['rs.500', 500],
    ['1 200', 1200],
    ['0', 0],
  ])('parses %j as %i', (input, expected) => {
    expect(parseRupees(input)).toBe(expected);
  });

  it.each(['', ' ', '12.50', '-5', 'abc', '1,20', '12,00,000', '1e3', 'Rs'])(
    'rejects %j',
    (input) => {
      expect(parseRupees(input)).toBeNull();
    },
  );

  it('rejects numbers beyond safe integer range', () => {
    expect(parseRupees('9999999999999999999')).toBeNull();
  });
});

describe('assertRupees', () => {
  it('accepts whole numbers', () => {
    expect(() => assertRupees(100)).not.toThrow();
  });
  it('names the field in the error', () => {
    expect(() => assertRupees(1.5, 'total')).toThrow(/total/);
  });
});
