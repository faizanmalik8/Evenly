/**
 * Shared direct-add status helpers (migration 20261229120000_direct_add_and_review.sql).
 * Kept pure so Create group, GroupReadyPage, Members tab and tests all use the exact same copy.
 */
import type { AddMemberResult, DirectAddStatus } from './types';

export const MAX_DIRECT_ADD_PER_ACTION = 30;

/**
 * Plain-English reason why a person cannot be directly added, or null when status is 'ok'.
 */
export function directAddReason(status: DirectAddStatus | string): string | null {
  switch (status) {
    case 'ok':
      return null;
    case 'already_member':
      return 'Already in this group.';
    case 'left_before':
      return 'Left this group. They can rejoin with the QR or ID.';
    case 'setting_off':
      return "Doesn't allow direct adding. Share the QR or ID instead.";
    case 'joining_paused':
      return 'Joining is paused. Only the creator can add people.';
    case 'removed_by_creator':
      return 'Removed from this group. Only the creator can add them back.';
    case 'no_shared_group':
      return "You don't share a group with this person any more.";
    case 'limit_reached':
      return "You've reached 100 adds for today. Try again later.";
    case 'not_allowed':
    default:
      return "Can't be added right now.";
  }
}

/** Splits server add results into people who were added and people who were not. */
export function splitAddResults(results: readonly AddMemberResult[]): {
  added: AddMemberResult[];
  notAdded: AddMemberResult[];
} {
  const added: AddMemberResult[] = [];
  const notAdded: AddMemberResult[] = [];
  for (const r of results) {
    if (r.status === 'ok') added.push(r);
    else notAdded.push(r);
  }
  return { added, notAdded };
}
