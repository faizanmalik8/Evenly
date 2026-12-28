import { describe, expect, it } from 'vitest';
import {
  buildPeopleSections,
  cleanNickname,
  displayName,
  hasDuplicateNickname,
  nicknameProblem,
  sameNameKeys,
  searchPeople,
  wouldRemoveUnsavedPerson,
} from './people';
import type { Person } from './types';

const person = (overrides: Partial<Person> & { person_id: string; full_name: string }): Person => ({
  phone: null,
  is_favorite: false,
  nickname: null,
  last_together_at: null,
  shares_group: true,
  ...overrides,
});

describe('cleanNickname and validation', () => {
  it('trims, collapses repeated spaces, removes Unicode line separators, and preserves Urdu ZWNJ', () => {
    expect(cleanNickname('   Ali   Office  ')).toBe('Ali Office');
    expect(cleanNickname('Ali\u2028Office\u2029\u0085')).toBe('AliOffice');
    expect(cleanNickname('   \t\n  ')).toBeNull();
    // Urdu zero-width non-joiner (U+200C) must be preserved
    expect(cleanNickname('  علی\u200Cخان  ')).toBe('علی\u200Cخان');
  });

  it('rejects control characters and nicknames over 40 characters', () => {
    expect(nicknameProblem('')).toBeNull();
    expect(nicknameProblem('   ')).toBeNull();
    expect(nicknameProblem('Ali\nOffice')).toMatch(/line breaks/i);
    expect(nicknameProblem('a'.repeat(41))).toMatch(/40/);
    expect(nicknameProblem('a'.repeat(40))).toBeNull();
  });
});

describe('displayName and duplicate real names', () => {
  it('shows nickname with real name as secondary, or real name with ••567 when duplicated', () => {
    const people: Person[] = [
      person({ person_id: 'a1', full_name: 'Ali Khan', phone: '+923001234567' }),
      person({ person_id: 'a2', full_name: 'Ali Khan', phone: '+923009876890' }),
      person({ person_id: 'a3', full_name: 'Ali Khan', phone: null }),
      person({
        person_id: 'a4',
        full_name: 'Ali Khan',
        phone: '+923001111222',
        nickname: 'Ali Office',
      }),
      person({ person_id: 's1', full_name: 'Sara', phone: '+923005555555' }),
    ];
    const dupes = sameNameKeys(people);

    expect(displayName('me', 'Manan', people, 'me', dupes)).toEqual({
      main: 'You',
      secondary: null,
      realName: 'Manan',
    });
    expect(displayName('a4', 'Ali Khan', people, 'me', dupes)).toEqual({
      main: 'Ali Office',
      secondary: 'Ali Khan',
      realName: 'Ali Khan',
    });
    expect(displayName('a1', 'Ali Khan', people, 'me', dupes)).toEqual({
      main: 'Ali Khan ••567',
      secondary: null,
      realName: 'Ali Khan',
    });
    expect(displayName('a2', 'Ali Khan', people, 'me', dupes)).toEqual({
      main: 'Ali Khan ••890',
      secondary: null,
      realName: 'Ali Khan',
    });
    // No phone number -> omit ••567
    expect(displayName('a3', 'Ali Khan', people, 'me', dupes)).toEqual({
      main: 'Ali Khan',
      secondary: null,
      realName: 'Ali Khan',
    });
    // Unique name -> no digits
    expect(displayName('s1', 'Sara', people, 'me', dupes)).toEqual({
      main: 'Sara',
      secondary: null,
      realName: 'Sara',
    });
  });

  it('falls back to the real name while my_people() is empty or loading', () => {
    expect(displayName('a1', 'Ali Khan', [], 'me')).toEqual({
      main: 'Ali Khan',
      secondary: null,
      realName: 'Ali Khan',
    });
  });
});

describe('buildPeopleSections', () => {
  it('orders Favourites A-Z, Recent top 5 excluding favourites, and hides All when redundant', () => {
    const people: Person[] = [
      person({
        person_id: 'p1',
        full_name: 'Zain',
        is_favorite: true,
        last_together_at: '2026-12-28T10:00:00Z',
      }),
      person({
        person_id: 'p2',
        full_name: 'Bilal',
        is_favorite: true,
        last_together_at: '2026-12-27T10:00:00Z',
      }),
      person({ person_id: 'p3', full_name: 'C', last_together_at: '2026-12-26T10:00:00Z' }),
      person({ person_id: 'p4', full_name: 'D', last_together_at: '2026-12-25T10:00:00Z' }),
      person({ person_id: 'p5', full_name: 'E', last_together_at: '2026-12-24T10:00:00Z' }),
      person({ person_id: 'p6', full_name: 'F', last_together_at: '2026-12-23T10:00:00Z' }),
      person({ person_id: 'p7', full_name: 'G', last_together_at: '2026-12-22T10:00:00Z' }),
      person({ person_id: 'p8', full_name: 'A', last_together_at: '2026-12-21T10:00:00Z' }),
    ];

    const s = buildPeopleSections(people);
    expect(s.favourites.map((p) => p.person_id)).toEqual(['p2', 'p1']); // Bilal, Zain
    // Favourites excluded from Recent; next 5 newest take the 5 slots
    expect(s.recent.map((p) => p.person_id)).toEqual(['p3', 'p4', 'p5', 'p6', 'p7']);
    // p8 is not in Favourites or Recent, so All people is shown
    expect(s.showAll).toBe(true);
    expect(s.all.map((p) => p.person_id)).toEqual(['p8', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p1']);

    // Without p8, everyone is already in Favourites or Recent -> hide All people
    const small = buildPeopleSections(people.slice(0, 7));
    expect(small.showAll).toBe(false);
  });
});

describe('searchPeople and helpers', () => {
  const people: Person[] = [
    person({
      person_id: 'p1',
      full_name: 'Ali Khan',
      nickname: 'Office Ali',
      phone: '+923001234567',
    }),
    person({
      person_id: 'p2',
      full_name: 'Sara Ahmed',
      nickname: 'Flat 2',
      phone: '+923219876543',
    }),
  ];

  it('matches nickname, real name and Pakistani phone formats without matching digits inside name queries', () => {
    expect(searchPeople(people, '  OFFICE   ali ').map((p) => p.person_id)).toEqual(['p1']);
    expect(searchPeople(people, 'sara').map((p) => p.person_id)).toEqual(['p2']);
    expect(searchPeople(people, '321 9876').map((p) => p.person_id)).toEqual(['p2']);
    for (const q of ['0300', '03001234567', '0300 1234567', '+92300', '0092300', '567']) {
      expect(searchPeople(people, q).map((p) => p.person_id)).toEqual(['p1']);
    }
    expect(searchPeople(people, 'Flat 2').map((p) => p.person_id)).toEqual(['p2']);
    expect(searchPeople(people, 'Umar 2')).toEqual([]);
    expect(searchPeople(people, 'zzz')).toEqual([]);
  });

  it('detects duplicate nicknames and warns before removing a non-shared saved person', () => {
    expect(hasDuplicateNickname(people, 'p2', 'office ali')).toBe(true);
    expect(hasDuplicateNickname(people, 'p1', 'office ali')).toBe(false);

    const savedOnly = person({
      person_id: 'p3',
      full_name: 'Old Friend',
      shares_group: false,
      is_favorite: true,
      nickname: null,
    });
    expect(wouldRemoveUnsavedPerson(savedOnly, { favorite: false })).toBe(true);
    expect(wouldRemoveUnsavedPerson({ ...savedOnly, nickname: 'Buddy' }, { favorite: false })).toBe(
      false,
    );
    expect(
      wouldRemoveUnsavedPerson({ ...savedOnly, shares_group: true }, { favorite: false }),
    ).toBe(false);
  });
});
