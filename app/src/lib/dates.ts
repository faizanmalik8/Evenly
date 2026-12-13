/** "08 Dec 2026" (Figma Members list). */
export function formatDate(value: string | Date): string {
  // A plain date ("2026-12-10", an expense date) is a calendar day: read it as local time so it
  // never shifts a day. Full timestamps are converted as usual.
  const plain = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  const d = plain
    ? new Date(Number(plain[1]), Number(plain[2]) - 1, Number(plain[3]))
    : typeof value === 'string'
      ? new Date(value)
      : value;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    .format(d)
    .replace(/Sept/, 'Sep');
}
