import { useParams } from 'react-router-dom';
import { AppHeader, Card, EmptyState, Icon, QueryBoundary } from '@/components/ui';
import { useGroup } from '@/features/groups/hooks';
import { ShareBillOnWhatsApp } from '@/features/payments/components/WhatsApp';
import { useDisplayName } from '@/features/people/hooks';
import type { Group } from '@/features/groups/types';
import { useUserId } from '@/features/profile/hooks';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/dates';
import { formatRs } from '@/lib/money';
import { formatExact } from '@/lib/split';
import { useGoBack } from '@/lib/useGoBack';
import { useExpense } from '../hooks';
import type { Expense, ExpenseShare } from '../types';
import { fullName } from '../people';
import { ExpenseChangeSection, ExpenseHistory } from './ExpenseChanges';
import { CategoryIcon, ListCard } from './parts';

/**
 * Figma "Expense detail": header card with the bill breakdown, participants and their shares.
 * Change requests and history (Phase 4 part B) below. A locked bill (D10) says why it can't change.
 */
export default function ExpenseDetailPage() {
  const { id: groupId = '', expenseId = '' } = useParams();
  const expense = useExpense(expenseId);
  const group = useGroup(groupId);
  const me = useUserId();
  const goBack = useGoBack(`/groups/${groupId}`);

  return (
    <>
      <AppHeader title="Expense detail" onBack={goBack} />
      <main className="flex flex-col gap-5 px-4 pb-8">
        <QueryBoundary query={group} loadingLabel="Loading…" errorTitle="Couldn't load the group">
          {(g) => (
            <QueryBoundary
              query={expense}
              loadingLabel="Loading the expense…"
              errorTitle="Couldn't load the expense"
            >
              {(e) =>
                g && e && e.group_id === g.id && e.status !== 'deleted' ? (
                  <Detail expense={e} group={g} me={me} />
                ) : (
                  <EmptyState
                    icon="wallet"
                    title="Expense not found"
                    description="It may have been removed, or you're not a member of this group."
                  />
                )
              }
            </QueryBoundary>
          )}
        </QueryBoundary>
      </main>
    </>
  );
}

const exactText = (s: ExpenseShare) => {
  try {
    const n = BigInt(String(s.exact_numerator));
    const d = BigInt(String(s.exact_denominator));
    const rounded = BigInt(s.share_amount) * d;
    if (rounded === n) return null;
    return `Rounded ${rounded > n ? 'up' : 'down'} from Rs ${formatExact(n, d)}`;
  } catch {
    return null;
  }
};

function Detail({
  expense: e,
  group,
  me,
}: {
  expense: Expense;
  group: Group;
  me: string | undefined;
}) {
  const { format } = useDisplayName();
  const shown = (u: string) => format(u, fullName(group, u));
  const name = (u: string) => (u === me ? 'You' : shown(u).main);
  const funders = new Set(e.payers.map((p) => p.user_id));
  const sharesTotal = e.shares.reduce((s, x) => s + x.share_amount, 0);
  const extra = sharesTotal - e.total_amount;
  const lines = [
    ['Subtotal', e.subtotal],
    ['Tax (GST)', e.tax_amount],
    ['Service charge', e.service_charge],
    ['Tip', e.tip_amount],
  ] as const;
  const hasExtras = e.tax_amount + e.service_charge + e.tip_amount > 0;

  return (
    <>
      <Card className="flex flex-col gap-4">
        <div className="flex items-center gap-3 border-b border-line pb-4">
          <CategoryIcon icon={e.category?.icon} size="lg" />
          <div className="min-w-0">
            <h2 className="truncate text-title font-bold">{e.title}</h2>
            <p className="text-small text-muted">
              {formatDate(e.expense_date)} • {e.category?.name ?? 'No category'}
            </p>
          </div>
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-body text-muted">Total bill</span>
          <span className="text-display font-bold">{formatRs(e.total_amount)}</span>
        </div>
        {hasExtras && (
          <dl className="flex flex-col gap-1 rounded-control bg-bg px-3 py-2 text-small">
            {lines
              .filter(([label, v]) => v > 0 || label === 'Subtotal')
              .map(([label, v]) => (
                <div key={label} className="flex justify-between text-muted">
                  <dt>{label}</dt>
                  <dd>{formatRs(v)}</dd>
                </div>
              ))}
          </dl>
        )}
        <dl className="flex flex-col gap-1 text-small">
          {e.payers.map((p) => (
            <div key={p.user_id} className="flex justify-between">
              <dt className="text-muted">Paid by {name(p.user_id)}</dt>
              <dd className="font-semibold">{formatRs(p.amount_paid)}</dd>
            </div>
          ))}
        </dl>
        <p className="text-small text-muted">
          {e.split === 'equal'
            ? 'Split equally'
            : e.split === 'by_item'
              ? 'Split by item'
              : 'Custom amounts'}
          {hasExtras ? '; tax, service charge and tip split equally' : ''}.
        </p>
      </Card>

      {e.split === 'by_item' && e.items && e.items.length > 0 && (
        <section aria-labelledby="items-heading" className="flex flex-col gap-2">
          <h2 id="items-heading" className="text-heading font-semibold">
            Items
          </h2>
          <ListCard>
            {e.items.map((i) => (
              <li key={i.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-body font-medium">{i.name}</p>
                  <p className="text-caption text-muted">{i.sharers.map(name).join(', ')}</p>
                </div>
                <span className="shrink-0 text-body font-semibold">{formatRs(i.price)}</span>
              </li>
            ))}
          </ListCard>
        </section>
      )}

      <section aria-labelledby="participants-heading" className="flex flex-col gap-2">
        <h2 id="participants-heading" className="text-heading font-semibold">
          Participants
        </h2>
        <ListCard>
          {e.shares.map((s) => {
            const note = exactText(s);
            const mineToPay = s.user_id === me && !funders.has(s.user_id);
            const person = shown(s.user_id);
            return (
              <li key={s.user_id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-heading font-medium">
                    {s.user_id === me ? `${person.realName} (You)` : person.main}
                    {funders.has(s.user_id) && ' (Paid)'}
                  </p>
                  {s.user_id !== me && person.secondary && (
                    <p className="truncate text-caption text-muted">{person.secondary}</p>
                  )}
                  {note && <p className="text-caption text-muted">{note}</p>}
                </div>
                <span
                  className={cn('shrink-0 text-heading font-semibold', mineToPay && 'text-owe')}
                >
                  {formatRs(s.share_amount)}
                </span>
              </li>
            );
          })}
        </ListCard>
        {extra > 0 && (
          <p className="text-small text-muted">
            Rounding up adds {formatRs(extra)} in total, which goes to the funder.
          </p>
        )}
      </section>

      <section aria-labelledby="debts-heading" className="flex flex-col gap-2">
        <h2 id="debts-heading" className="text-heading font-semibold">
          Who owes whom
        </h2>
        {e.debts.length === 0 ? (
          <p className="text-small text-muted">Nobody owes anything for this bill.</p>
        ) : (
          <ListCard>
            {e.debts.map((d) => (
              <li
                key={`${d.debtor_id}-${d.creditor_id}`}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <span className="min-w-0 text-body">
                  <span className="font-medium">{name(d.debtor_id)}</span>{' '}
                  {d.debtor_id === me ? 'owe' : 'owes'}{' '}
                  <span className="font-medium">
                    {d.creditor_id === me ? 'you' : name(d.creditor_id)}
                  </span>
                </span>
                <span
                  className={cn(
                    'shrink-0 text-body font-semibold',
                    d.debtor_id === me && 'text-owe',
                    d.creditor_id === me && 'text-owed',
                  )}
                >
                  {formatRs(d.amount)}
                </span>
              </li>
            ))}
          </ListCard>
        )}
        {/* Only someone this bill pays back (a funder) can send it (NOTES 2026-12-19). */}
        {e.debts.some((d) => d.creditor_id === me) && (
          <ShareBillOnWhatsApp group={group} expense={e} />
        )}
      </section>
      {e.status === 'locked' && (
        <p className="flex items-start gap-2 rounded-control bg-track px-4 py-3 text-small text-muted">
          <Icon name="lock" className="mt-0.5 shrink-0" />
          Locked: a confirmed payment counts against this bill, so it can no longer be changed or
          deleted.
        </p>
      )}
      <ExpenseChangeSection group={group} expense={e} me={me} />
      <ExpenseHistory group={group} expense={e} me={me} />
    </>
  );
}
