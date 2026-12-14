import { useQueries } from '@tanstack/react-query';
import { Icon } from '@/components/ui';
import { fullName } from '@/features/expenses/people';
import type { Expense } from '@/features/expenses/types';
import type { Group } from '@/features/groups/types';
import { fetchPaymentMethods } from '@/features/profile/api';
import { usePaymentMethods } from '@/features/profile/hooks';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/dates';
import { whatsappLink } from '@/lib/whatsapp';
import { billMessage, reminderMessage } from '../whatsapp';

/** A link that opens WhatsApp with the message ready (F4). Styled as a pill, 44px tap area. */
function WhatsAppLink({
  href,
  label,
  children,
  className,
}: {
  href: string;
  label: string;
  children: string;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className={cn(
        'tap-target inline-flex shrink-0 items-center gap-1 rounded-full bg-primary-tint px-3 py-2 text-label font-semibold text-primary hover:bg-[#b5f5e6]',
        className,
      )}
    >
      <Icon name="share" size={16} />
      {children}
    </a>
  );
}

/** "Owed to you" row: remind that person on WhatsApp, with my default account. */
export function RemindOnWhatsApp({
  group,
  userId,
  amount,
}: {
  group: Group;
  userId: string;
  amount: number;
}) {
  // My methods come default first; while they load (or fail) the message just has no account.
  const methods = usePaymentMethods();
  const person = group.everyone.find((m) => m.user_id === userId);
  const name = fullName(group, userId);
  const text = reminderMessage({
    toName: name.split(' ')[0] || name,
    amount,
    groupName: group.name,
    account: methods.data?.[0] ?? null,
  });
  return (
    <WhatsAppLink
      href={whatsappLink(text, person?.profile?.phone)}
      label={`Remind ${name} on WhatsApp`}
    >
      WhatsApp
    </WhatsAppLink>
  );
}

/** Bill screen: share the bill, who owes whom, and each funder's account to any chat. */
export function ShareBillOnWhatsApp({ group, expense: e }: { group: Group; expense: Expense }) {
  const funders = [...new Set(e.debts.map((d) => d.creditor_id))];
  const methods = useQueries({
    queries: funders.map((id) => ({
      queryKey: ['payment-methods', id],
      queryFn: () => fetchPaymentMethods(id),
    })),
  });
  const text = billMessage({
    title: e.title,
    total: e.total_amount,
    groupName: group.name,
    date: formatDate(e.expense_date),
    debts: e.debts.map((d) => ({
      debtor: fullName(group, d.debtor_id),
      creditor: fullName(group, d.creditor_id),
      amount: d.amount,
    })),
    accounts: funders.map((id, i) => ({
      name: fullName(group, id),
      account: methods[i]?.data?.[0] ?? null,
    })),
  });
  return (
    <WhatsAppLink
      href={whatsappLink(text)}
      label="Share this bill on WhatsApp"
      className="self-start"
    >
      Share on WhatsApp
    </WhatsAppLink>
  );
}
