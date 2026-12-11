/**
 * Money helpers. All amounts are whole PKR rupees stored as integers.
 * Never use floats for money: no parseFloat, no toFixed, no division without rounding rules.
 */

export type Rupees = number;

export function assertRupees(value: number, label = 'amount'): asserts value is Rupees {
  if (!Number.isSafeInteger(value)) {
    throw new TypeError(`${label} must be a whole number of rupees, got ${String(value)}`);
  }
}

const grouping = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, useGrouping: true });

/**
 * Formats whole rupees as "Rs 1,200". Negative values get a leading minus: "-Rs 1,200".
 * Screens normally pass the absolute value and show direction with a word and colour (Amount component).
 */
export function formatRs(value: Rupees): string {
  assertRupees(value);
  const sign = value < 0 ? '-' : '';
  return `${sign}Rs ${grouping.format(Math.abs(value))}`;
}

/**
 * Parses what a person typed into a rupee amount.
 * Accepts digits with optional thousands commas and spaces, and an optional "Rs" prefix.
 * Rejects decimals, negatives, letters and empty input (returns null).
 */
export function parseRupees(input: string): Rupees | null {
  const compact = input
    .trim()
    .replace(/^rs\.?\s*/i, '')
    .replace(/\s/g, '');
  // Plain digits ("1200") or correctly grouped thousands ("1,200", "12,000").
  if (!/^(\d+|\d{1,3}(,\d{3})+)$/.test(compact)) return null;
  const value = Number(compact.replace(/,/g, ''));
  return Number.isSafeInteger(value) ? value : null;
}
