import { useNavigate, useParams } from 'react-router-dom';
import { EmptyState, QueryBoundary } from '@/components/ui';
import { useGroup } from '@/features/groups/hooks';
import type { Group } from '@/features/groups/types';
import { useDisplayName } from '@/features/people/hooks';
import { useUserId } from '@/features/profile/hooks';
import { draftFromSnapshot, snapshotOf } from '../changes';
import { toNewExpense } from '../draft';
import { useChangeExpense, useExpense } from '../hooks';
import { fullName } from '../people';
import type { Expense } from '../types';
import { ExpenseWizard } from './AddExpensePage';
import { InfoNote } from './parts';

/**
 * Edit a bill with the same six steps. A sole funder saves directly; anyone else on the bill
 * sends the change to the bill's funders for approval (D9).
 */
export default function EditExpensePage() {
  const { id: groupId = '', expenseId = '' } = useParams();
  const group = useGroup(groupId);
  const expense = useExpense(expenseId);
  const me = useUserId();

  return (
    <QueryBoundary query={group} loadingLabel="Loading…" errorTitle="Couldn't load the group">
      {(g) => (
        <QueryBoundary
          query={expense}
          loadingLabel="Loading the expense…"
          errorTitle="Couldn't load the expense"
        >
          {(e) => {
            const onBill =
              !!me &&
              (e?.shares.some((s) => s.user_id === me) || e?.payers.some((p) => p.user_id === me));
            return g && e && me && e.group_id === g.id && e.status === 'open' && onBill ? (
              <EditWizard group={g} expense={e} me={me} />
            ) : (
              <main className="px-4 pt-10">
                <EmptyState
                  icon="wallet"
                  title="This expense can't be changed"
                  description="Only people on an open bill can change it."
                />
              </main>
            );
          }}
        </QueryBoundary>
      )}
    </QueryBoundary>
  );
}

function EditWizard({ group, expense, me }: { group: Group; expense: Expense; me: string }) {
  const navigate = useNavigate();
  const change = useChangeExpense(expense.id);
  const direct = expense.payers.every((p) => p.user_id === me);
  const { format } = useDisplayName();
  const funders = expense.payers
    .filter((p) => p.user_id !== me)
    .map((p) => format(p.user_id, fullName(group, p.user_id)).main)
    .join(' and ');
  const detail = `/groups/${group.id}/expenses/${expense.id}`;

  return (
    <ExpenseWizard
      group={group}
      me={me}
      initial={draftFromSnapshot(snapshotOf(expense))}
      saveLabel={direct ? 'Save changes' : 'Send for approval'}
      cancelLabel="Cancel editing"
      saving={change.isPending}
      saveError={change.isError ? change.error : null}
      onDraftChange={change.reset}
      saveNote={
        direct ? undefined : (
          <InfoNote>
            {funders} will be asked to approve. The bill stays as it is until then.
          </InfoNote>
        )
      }
      onSave={(draft) => {
        const { group_id: _group, ...proposed } = toNewExpense(draft, group.id);
        void _group;
        change.mutate(
          { kind: 'edit', proposed },
          { onSuccess: () => void navigate(detail, { replace: true }) },
        );
      }}
    />
  );
}
