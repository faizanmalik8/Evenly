/**
 * Pure functions for the People list: display names, duplicate-name disambiguation, sections
 * (Favourites, Recent, All people), search, and nickname cleaning.
 */
import type { DisplayName, Person } from './types';

const RECENT_LIMIT = 5;

/**
 * Cleans a nickname before sending to the server: removes Unicode line separators
 * (U+0085, U+2028, U+2029), collapses repeated spaces, and trims both ends.
 * Preserves all other Unicode characters (including Urdu zero-width non-joiner U+200C).
 * Returns null if empty after cleaning (which removes the nickname).
 */
export function cleanNickname(raw: string): string | null {
  const cleaned = raw
    .replace(/[\u0085\u2028\u2029]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim();
  return cleaned.length === 0 ? null : cleaned;
}

/** Validation message for a raw nickname input, or null when valid (empty is valid: removes it). */
export function nicknameProblem(raw: string): string | null {
  const cleaned = cleanNickname(raw);
  if (cleaned === null) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1F\x7F]/.test(cleaned)) {
    return 'Nickname cannot contain line breaks or control characters';
  }
  if (cleaned.length > 40) return 'Nickname can be at most 40 characters';
  return null;
}

const normName = (name: string) => name.trim().toLowerCase();

/** Normalized real names shared by 2 or more people in my People list. */
export function sameNameKeys(people: readonly Pick<Person, 'full_name'>[]): Set<string> {
  const counts = new Map<string, number>();
  for (const p of people) {
    const key = normName(p.full_name);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const dupes = new Set<string>();
  for (const [key, count] of counts) {
    if (count >= 2) dupes.add(key);
  }
  return dupes;
}

function lastThreeDigits(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 3 ? digits.slice(-3) : null;
}

/**
 * Shared display-name helper for every screen (never use this for WhatsApp or server writes).
 * - `me` is always shown as "You"
 * - nickname set -> main: nickname, secondary: real name
 * - no nickname, same real name as another person in my list -> main: "Ali Khan ••567" (when phone exists)
 * - otherwise -> main: real name, secondary: null
 */
export function displayName(
  personId: string,
  fallbackRealName: string,
  people: readonly Person[],
  me: string | undefined,
  sameNames?: ReadonlySet<string>,
): DisplayName {
  if (me && personId === me) {
    return { main: 'You', secondary: null, realName: fallbackRealName || 'You' };
  }
  const person = people.find((p) => p.person_id === personId);
  const realName = person?.full_name || fallbackRealName || 'Member';
  if (person?.nickname) {
    return { main: person.nickname, secondary: realName, realName };
  }
  const dupes = sameNames ?? sameNameKeys(people);
  const last3 = dupes.has(normName(realName)) ? lastThreeDigits(person?.phone) : null;
  return {
    main: last3 ? `${realName} ••${last3}` : realName,
    secondary: null,
    realName,
  };
}

/** True when another person in my list already uses the same nickname (warning only). */
export function hasDuplicateNickname(
  people: readonly Person[],
  personId: string,
  cleanedNickname: string | null,
): boolean {
  if (!cleanedNickname) return false;
  const target = cleanedNickname.toLowerCase();
  return people.some(
    (p) => p.person_id !== personId && p.nickname?.trim().toLowerCase() === target,
  );
}

/**
 * True when removing a star or nickname from someone I no longer share a group with
 * would remove them completely from my People list (needs confirmation first).
 */
export function wouldRemoveUnsavedPerson(
  person: Pick<Person, 'shares_group' | 'is_favorite' | 'nickname'>,
  change: { favorite?: boolean; nickname?: string | null },
): boolean {
  if (person.shares_group) return false;
  const nextFav = change.favorite !== undefined ? change.favorite : person.is_favorite;
  const nextNick = change.nickname !== undefined ? change.nickname : person.nickname;
  return !nextFav && !nextNick;
}

/**
 * Splits my People list into sections:
 * 1. Favourites: A to Z by the name I see.
 * 2. Recent: top 5 people most recently together with me, excluding favourites.
 * 3. All people: everyone A to Z (hidden when everyone is already shown above).
 */
export function buildPeopleSections(people: readonly Person[]): {
  favourites: Person[];
  recent: Person[];
  all: Person[];
  showAll: boolean;
  sameNames: Set<string>;
} {
  const sameNames = sameNameKeys(people);
  const labelOf = (p: Person) =>
    displayName(p.person_id, p.full_name, people, undefined, sameNames).main;
  const byName = (a: Person, b: Person) =>
    labelOf(a).localeCompare(labelOf(b)) || a.person_id.localeCompare(b.person_id);

  const favourites = people.filter((p) => p.is_favorite).sort(byName);
  const recent = people
    .filter((p) => !p.is_favorite && p.last_together_at)
    .sort((a, b) => {
      const diff =
        new Date(b.last_together_at ?? 0).getTime() - new Date(a.last_together_at ?? 0).getTime();
      return diff !== 0 ? diff : byName(a, b);
    })
    .slice(0, RECENT_LIMIT);
  const all = [...people].sort(byName);

  const above = new Set<string>([
    ...favourites.map((p) => p.person_id),
    ...recent.map((p) => p.person_id),
  ]);
  const showAll = all.some((p) => !above.has(p.person_id));

  return { favourites, recent, all, showAll, sameNames };
}

/**
 * Flat, deduplicated search across nickname, real name and phone number,
 * ignoring capital letters and extra spaces.
 */
export function searchPeople(people: readonly Person[], query: string): Person[] {
  const q = query.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!q) return [];
  const qDigits = q.replace(/\D/g, '');
  const phoneNeedles: string[] = [];
  if (/^[\d\s+\-()]+$/.test(q) && qDigits.length >= 3) {
    phoneNeedles.push(qDigits);
    if (qDigits.startsWith('0092')) {
      phoneNeedles.push(`92${qDigits.slice(4)}`);
    } else if (qDigits.startsWith('0')) {
      phoneNeedles.push(`92${qDigits.slice(1)}`);
    }
  }
  const sameNames = sameNameKeys(people);
  const labelOf = (p: Person) =>
    displayName(p.person_id, p.full_name, people, undefined, sameNames).main;

  const seen = new Set<string>();
  const matches: Person[] = [];
  for (const p of people) {
    if (seen.has(p.person_id)) continue;
    const nick = p.nickname?.trim().replace(/\s+/g, ' ').toLowerCase() ?? '';
    const real = p.full_name.trim().replace(/\s+/g, ' ').toLowerCase();
    const phoneDigits = p.phone?.replace(/\D/g, '') ?? '';
    const hit =
      nick.includes(q) ||
      real.includes(q) ||
      (phoneNeedles.length > 0 && phoneNeedles.some((n) => phoneDigits.includes(n)));
    if (hit) {
      seen.add(p.person_id);
      matches.push(p);
    }
  }
  return matches.sort(
    (a, b) => labelOf(a).localeCompare(labelOf(b)) || a.person_id.localeCompare(b.person_id),
  );
}
