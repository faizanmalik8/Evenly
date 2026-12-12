import { z } from 'zod';
import { extractJoinCode } from './joinCode';
import type { JoinStatus } from './types';

export const createGroupSchema = z.object({
  name: z.string().trim().min(1, 'Give the group a name').max(60, 'Use at most 60 characters'),
});
export type CreateGroupValues = z.input<typeof createGroupSchema>;

/** Accepts a code typed in any case, with dashes or spaces, or a pasted join link. */
export const joinCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'Paste or type the group ID')
    .transform((v, ctx) => {
      const code = extractJoinCode(v);
      if (!code) {
        ctx.addIssue({
          code: 'custom',
          message:
            "That doesn't look like a group ID. It has 10 letters and numbers, like K7QMX-2PA9R.",
        });
        return z.NEVER;
      }
      return code;
    }),
});
export type JoinCodeValues = z.input<typeof joinCodeSchema>;

/** Plain-language answer for each join result that is not a success. */
export function joinProblem(status: JoinStatus): string | null {
  switch (status) {
    case 'joined':
    case 'already_member':
      return null;
    case 'not_found':
    case 'invalid':
      return 'No group has this ID. Check it with a member, or ask them for a new code.';
    case 'paused':
      return 'Joining is paused for this group. Ask the group creator to turn it back on.';
    case 'archived':
      return 'This group is archived, so nobody can join it any more.';
    case 'rate_limited':
      return 'Too many wrong IDs. Please wait a few minutes, then try again.';
  }
}
