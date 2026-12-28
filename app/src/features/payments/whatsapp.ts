import { formatRs } from '@/lib/money';
import type { PaymentMethod } from '@/features/profile/types';

type Account = Pick<PaymentMethod, 'title' | 'account_holder' | 'account_number'>;

/** "Meezan · Ali Khan · PK36MEZN0001", the details someone needs to send money. */
export function accountLine(m: Account): string {
  return `${m.title} · ${m.account_holder} · ${m.account_number}`;
}

/** Balances tab "Owed to you": a reminder from the funder to one person. */
export function reminderMessage(o: {
  toName: string;
  amount: number;
  groupName: string;
  account: Account | null;
}): string {
  const lines = [
    `Hi ${o.toName}, a reminder from Evenly: you owe me ${formatRs(o.amount)} in ${o.groupName}.`,
  ];
  if (o.account) lines.push(`You can pay to: ${accountLine(o.account)}`);
  lines.push('After paying, tap "I paid" in Evenly so I can confirm. Thanks!');
  return lines.join('\n');
}

/** Bill screen: the bill, each person's amount, and each funder's account. */
export function billMessage(o: {
  title: string;
  total: number;
  groupName: string;
  date: string;
  debts: { debtor: string; creditor: string; amount: number }[];
  accounts: { name: string; account: Account | null }[];
}): string {
  const lines = [`${o.title}: ${formatRs(o.total)} (${o.groupName}, ${o.date})`];
  if (o.debts.length > 0) {
    lines.push('', 'Who owes whom:');
    for (const d of o.debts) lines.push(`${d.debtor} owes ${d.creditor} ${formatRs(d.amount)}`);
  }
  const withAccount = o.accounts.filter((a) => a.account);
  if (withAccount.length > 0) {
    lines.push('');
    for (const a of withAccount) lines.push(`Pay ${a.name}: ${accountLine(a.account as Account)}`);
  }
  lines.push('', 'After paying, tap "I paid" in Evenly.');
  return lines.join('\n');
}

/** Person Total view: remind someone who owes me across one or more groups. */
export function totalReminderMessage(o: {
  toName: string;
  finalAmount: number;
  subtracted: number;
  lines: { groupName: string; direction: 'owe' | 'owed'; amount: number }[];
  account: Account | null;
}): string {
  const lines = [
    `Hi ${o.toName}, a reminder from Evenly: in total, you owe me ${formatRs(o.finalAmount)}.`,
  ];
  if (o.lines.length > 0) {
    lines.push('', 'Breakdown:');
    for (const l of o.lines) {
      lines.push(
        l.direction === 'owed'
          ? `• ${l.groupName}: you owe me ${formatRs(l.amount)}`
          : `• ${l.groupName}: I owe you ${formatRs(l.amount)}`,
      );
    }
    if (o.subtracted > 0) lines.push(`Subtracted: ${formatRs(o.subtracted)}`);
  }
  if (o.account) lines.push('', `You can pay to: ${accountLine(o.account)}`);
  lines.push('', 'After paying, tap "I paid" in Evenly so I can confirm. Thanks!');
  return lines.join('\n');
}
