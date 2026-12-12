import { describe, expect, it } from 'vitest';
import { extractJoinCode, formatJoinCode, isValidJoinCode, joinLink } from './joinCode';

describe('join codes', () => {
  it('formats as two groups of five', () => {
    expect(formatJoinCode('K7QMX2PA9R')).toBe('K7QMX-2PA9R');
  });

  it.each([
    ['K7QMX2PA9R', 'K7QMX2PA9R'],
    ['k7qmx-2pa9r', 'K7QMX2PA9R'],
    ['  K7QMX 2PA9R ', 'K7QMX2PA9R'],
    ['http://localhost:5173/join/K7QMX2PA9R', 'K7QMX2PA9R'],
    ['https://evenly.vercel.app/join/k7qmx-2pa9r?x=1', 'K7QMX2PA9R'],
    ['Join my group: https://my.domain.pk/join/K7QMX2PA9R', 'K7QMX2PA9R'],
  ])('extracts %s', (input, code) => {
    expect(extractJoinCode(input)).toBe(code);
  });

  it.each([
    '',
    'hello',
    'K7QMX2PA9',
    'K7QMX2PA9RR',
    'O0QMX2PA9R',
    'I1LMX2PA9R',
    'https://x.com/join/',
  ])('rejects %s', (input) => {
    expect(extractJoinCode(input)).toBeNull();
  });

  it('validates only the safe alphabet', () => {
    expect(isValidJoinCode('ABCDEFGHJK')).toBe(true);
    expect(isValidJoinCode('ABCDEFGHIJ')).toBe(false);
  });

  it('builds the join link from the site address', () => {
    expect(joinLink('K7QMX2PA9R', 'https://evenly.vercel.app')).toBe(
      'https://evenly.vercel.app/join/K7QMX2PA9R',
    );
  });
});

describe('join form and results', async () => {
  const { joinCodeSchema, joinProblem, createGroupSchema } = await import('./schemas');
  it('turns any accepted input into the bare code', () => {
    const r = joinCodeSchema.safeParse({ code: 'https://x.vercel.app/join/k7qmx-2pa9r' });
    expect(r.success && r.data.code).toBe('K7QMX2PA9R');
  });
  it('explains a bad ID', () => {
    const r = joinCodeSchema.safeParse({ code: 'EVN-MURREE-482' });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toMatch(/10 letters and numbers/);
  });
  it('has a message for every failure and none for success', () => {
    expect(joinProblem('joined')).toBeNull();
    expect(joinProblem('already_member')).toBeNull();
    for (const s of ['not_found', 'invalid', 'paused', 'archived', 'rate_limited'] as const) {
      expect(joinProblem(s)).toBeTruthy();
    }
  });
  it('needs a group name up to 60 characters', () => {
    expect(createGroupSchema.safeParse({ name: '  ' }).success).toBe(false);
    expect(createGroupSchema.safeParse({ name: 'a'.repeat(61) }).success).toBe(false);
    const ok = createGroupSchema.safeParse({ name: ' Murree Trip ' });
    expect(ok.success && ok.data.name).toBe('Murree Trip');
  });
});
