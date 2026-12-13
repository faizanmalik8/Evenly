import type { Group } from '@/features/groups/types';
import { formatRs } from '@/lib/money';
import type { Expense } from './types';

/** A member's name, including people who have left. */
export function fullName(group: Group, userId: string): string {
  return group.everyone.find((m) => m.user_id === userId)?.profile?.full_name ?? 'Former member';
}

/** "Ali", or "you" for the signed-in user, from everyone who has been in the group. */
export function nameIn(group: Group, me: string | undefined, userId: string, you = 'You'): string {
  return userId === me ? you : fullName(group, userId);
}

/** What this bill means for me, from its debts: always a word, never colour alone. */
export function myPosition(e: Expense, me: string | undefined) {
  const owe = e.debts.filter((d) => d.debtor_id === me).reduce((s, d) => s + d.amount, 0);
  const owed = e.debts.filter((d) => d.creditor_id === me).reduce((s, d) => s + d.amount, 0);
  const share = e.shares.find((s) => s.user_id === me)?.share_amount;
  if (owed > 0) return { text: `You are owed ${formatRs(owed)}`, tone: 'owed' as const };
  if (owe > 0) return { text: `You owe ${formatRs(owe)}`, tone: 'owe' as const };
  if (share !== undefined)
    return { text: `Your share ${formatRs(share)}`, tone: 'neutral' as const };
  return { text: "You're not in this bill", tone: 'muted' as const };
}
