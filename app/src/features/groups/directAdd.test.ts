import { describe, expect, it } from 'vitest';
import { directAddReason, splitAddResults } from './directAdd';

describe('directAddReason', () => {
  it('returns null for ok', () => {
    expect(directAddReason('ok')).toBeNull();
  });

  it('returns exact messages for every database status', () => {
    expect(directAddReason('left_before')).toBe(
      'Left this group. They can rejoin with the QR or ID.',
    );
    expect(directAddReason('setting_off')).toBe(
      "Doesn't allow direct adding. Share the QR or ID instead.",
    );
    expect(directAddReason('joining_paused')).toBe(
      'Joining is paused. Only the creator can add people.',
    );
    expect(directAddReason('removed_by_creator')).toBe(
      'Removed from this group. Only the creator can add them back.',
    );
    expect(directAddReason('no_shared_group')).toBe(
      "You don't share a group with this person any more.",
    );
    expect(directAddReason('limit_reached')).toBe(
      "You've reached 100 adds for today. Try again later.",
    );
    expect(directAddReason('not_allowed')).toBe("Can't be added right now.");
  });

  it('falls back safely for any unknown status', () => {
    expect(directAddReason('something_new')).toBe("Can't be added right now.");
    expect(directAddReason('')).toBe("Can't be added right now.");
  });
});

describe('splitAddResults', () => {
  it('separates added and not-added people while preserving order', () => {
    const out = splitAddResults([
      { person_id: 'u1', status: 'ok' },
      { person_id: 'u2', status: 'limit_reached' },
      { person_id: 'u3', status: 'ok' },
      { person_id: 'u4', status: 'setting_off' },
    ]);
    expect(out.added.map((r) => r.person_id)).toEqual(['u1', 'u3']);
    expect(out.notAdded).toEqual([
      { person_id: 'u2', status: 'limit_reached' },
      { person_id: 'u4', status: 'setting_off' },
    ]);
  });
});
