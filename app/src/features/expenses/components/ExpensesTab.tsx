import { Link } from 'react-router-dom';
import { Card, EmptyState, Icon, QueryBoundary } from '@/components/ui';
import type { Group } from '@/features/groups/types';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/dates';
import { formatRs } from '@/lib/money';
import { useGroupSummary } from '@/features/payments/hooks';
import { useDisplayName } from '@/features/people/hooks';
import { useGroupExpenses } from '../hooks';
import type { Expense } from '../types';
import { fullName, myPosition } from '../people';
import { CategoryIcon } from './parts';

/**
 * Figma "Group — Expenses": total card (with Total pending, E7), expense cards and the Add
 * expense button. A lock icon marks bills that a confirmed payment covers (D10).
 */
export function ExpensesTab({ group, me }: { group: Group; me: string | undefined }) {
  const expenses = useGroupExpenses(group.id);
  const summary = useGroupSummary(group.id);
  const canAdd = group.status === 'active';

  return (
    <>
      <QueryBoundary
        query={expenses}
        loadingLabel="Loading expenses…"
        errorTitle="Couldn't load expenses"
        isEmpty={(list) => list.length === 0}
        empty={
          <EmptyState
            icon="wallet"
            title="No expenses yet"
            description="Add the first bill: who paid, who shared, and Evenly works out each person's share."
          />
        }
      >
        {(list) => (
          <>
            <Card className="flex justify-between gap-4">
              <div>
                <p className="text-small text-muted">Total expense</p>
                <p className="text-title font-bold">
                  {formatRs(list.reduce((s, e) => s + e.total_amount, 0))}
                </p>
              </div>
              <div className="text-right">
                <p className="text-small text-muted">Total pending</p>
                <p className="text-title font-bold text-owe">
                  {summary.data ? formatRs(summary.data.total_pending) : '…'}
                </p>
              </div>
            </Card>
            <ul className="flex flex-col gap-3">
              {list.map((e) => (
                <li key={e.id}>
                  <ExpenseCard expense={e} group={group} me={me} />
                </li>
              ))}
            </ul>
          </>
        )}
      </QueryBoundary>
      {canAdd && (
        <div className="pointer-events-none sticky bottom-0 mt-auto flex justify-end pt-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          <Link
            to={`/groups/${group.id}/expenses/new`}
            className="pointer-events-auto inline-flex h-[52px] items-center gap-2 rounded-full bg-primary px-6 text-button font-semibold text-white shadow-[0_6px_16px_-4px_#0f766e66]"
          >
            <Icon name="add" size={22} />
            Add expense
          </Link>
        </div>
      )}
    </>
  );
}

function ExpenseCard({
  expense: e,
  group,
  me,
}: {
  expense: Expense;
  group: Group;
  me: string | undefined;
}) {
  const { format } = useDisplayName();
  const payers = e.payers
    .map((p) => (p.user_id === me ? 'You' : format(p.user_id, fullName(group, p.user_id)).main))
    .join(' & ');
  const position = myPosition(e, me);
  return (
    <Link
      to={`/groups/${group.id}/expenses/${e.id}`}
      className="flex flex-col gap-3 rounded-card border border-line bg-card p-4 shadow-card hover:bg-bg"
    >
      <div className="flex items-start gap-3">
        <CategoryIcon icon={e.category?.icon} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 truncate text-heading font-semibold">
            <span className="truncate">{e.title}</span>
            {e.status === 'locked' && (
              <Icon name="lock" label="Locked" className="shrink-0 text-muted" />
            )}
          </p>
          <p className="truncate text-small text-muted">
            Paid by {payers} • {formatRs(e.total_amount)}
          </p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
        <span className="text-small text-muted">{formatDate(e.expense_date)}</span>
        <span
          className={cn(
            'text-small font-semibold',
            position.tone === 'owe' && 'text-owe',
            position.tone === 'owed' && 'text-owed',
            position.tone === 'neutral' && 'text-ink',
            position.tone === 'muted' && 'font-normal text-muted',
          )}
        >
          {position.text}
        </span>
      </div>
    </Link>
  );
}
