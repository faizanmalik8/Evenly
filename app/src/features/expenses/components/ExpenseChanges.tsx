import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, FormMessage, Input, QueryBoundary, Sheet } from '@/components/ui';
import type { Group } from '@/features/groups/types';
import { useDisplayName } from '@/features/people/hooks';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/dates';
import { describeError } from '@/lib/queryClient';
import { describeChanges, historyLine, isSnapshot, snapshotOf } from '../changes';
import {
  useCancelChange,
  useChangeExpense,
  useDecideChange,
  useExpenseHistory,
  useMyCategories,
  usePendingChange,
} from '../hooks';
import { fullName } from '../people';
import { buildShareComparison, describeReviewRequest } from '../review';
import type { ChangeApproval, ChangeRequest, Expense } from '../types';
import { BillReviewSheet, ShareComparisonTable } from './BillReviewSheet';

/** Names everyone, "you" included, for sentences about the bill. */
function useNamers(group: Group, expense: Expense, me: string | undefined) {
  const categories = useMyCategories(me);
  const { format } = useDisplayName();
  const name = (u: string) => (u === me ? 'You' : format(u, fullName(group, u)).main);
  const category = (id: string | null) => {
    if (!id) return 'No category';
    if (id === expense.category_id && expense.category) return expense.category.name;
    return categories.data?.find((c) => c.id === id)?.name ?? 'Personal category';
  };
  return { name, category };
}

/**
 * Edit / delete buttons and the waiting request (D9, D12). Only people on the bill can change
 * it; a sole funder's change applies at once, anyone else's goes to the bill's funders.
 */
export function ExpenseChangeSection({
  group,
  expense,
  me,
}: {
  group: Group;
  expense: Expense;
  me: string | undefined;
}) {
  const pending = usePendingChange(expense.id);
  const onBill =
    !!me &&
    (expense.shares.some((s) => s.user_id === me) || expense.payers.some((p) => p.user_id === me));
  const isFunder = !!me && expense.payers.some((p) => p.user_id === me);
  const direct = onBill && expense.payers.every((p) => p.user_id === me);
  const { name } = useNamers(group, expense, me);

  if (expense.status !== 'open' || group.status !== 'active') return null;

  return (
    <QueryBoundary
      query={pending}
      loadingLabel="Checking for changes…"
      errorTitle="Couldn't load changes"
    >
      {(request) => (
        <>
          {request && (
            <PendingChangeCard request={request} group={group} expense={expense} me={me} />
          )}
          {onBill && (!request || direct) && (
            <ChangeButtons
              group={group}
              expense={expense}
              me={me}
              direct={direct}
              isFunder={isFunder}
              nameOf={name}
            />
          )}
          {onBill && request && !direct && (
            <p className="text-small text-muted">
              You can ask for another change once this one is decided.
            </p>
          )}
          {!onBill && (
            <p className="text-small text-muted">
              Only people on this bill can change or delete it.
            </p>
          )}
        </>
      )}
    </QueryBoundary>
  );
}

function ChangeButtons({
  group,
  expense,
  me,
  direct,
  isFunder,
  nameOf,
}: {
  group: Group;
  expense: Expense;
  me: string | undefined;
  direct: boolean;
  isFunder: boolean;
  nameOf: (userId: string) => string;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const change = useChangeExpense(expense.id);
  const navigate = useNavigate();
  const { format } = useDisplayName();
  const funders = expense.payers
    .map((p) => format(p.user_id, fullName(group, p.user_id)).main)
    .join(' and ');

  return (
    <div className="flex flex-col gap-3">
      {sent && <FormMessage tone="success">Sent to {funders} for approval.</FormMessage>}
      <div className="grid grid-cols-2 gap-3">
        {isFunder ? (
          <Link
            to={`/groups/${group.id}/expenses/${expense.id}/edit`}
            className="inline-flex h-[52px] items-center justify-center rounded-control bg-primary px-4 text-button font-semibold text-white"
          >
            {direct ? 'Edit expense' : 'Request change'}
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setReviewOpen(true)}
            className="inline-flex h-[52px] items-center justify-center rounded-control bg-primary px-4 text-button font-semibold text-white"
          >
            Something wrong?
          </button>
        )}
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className="inline-flex h-[52px] items-center justify-center rounded-control border border-rejected/40 bg-card px-4 text-button font-semibold text-rejected"
        >
          {direct ? 'Delete' : 'Request delete'}
        </button>
      </div>
      {!isFunder && me && (
        <BillReviewSheet
          open={reviewOpen}
          onClose={() => setReviewOpen(false)}
          onSent={() => setSent(true)}
          group={group}
          expense={expense}
          me={me}
          nameOf={nameOf}
        />
      )}
      <Sheet
        open={confirmDelete}
        onClose={() => {
          change.reset();
          setConfirmDelete(false);
        }}
        title={direct ? 'Delete this expense?' : 'Ask to delete this expense?'}
        description={
          direct
            ? 'It disappears from the group and its totals. Its history is kept. This cannot be undone.'
            : `${funders} will be asked to approve. The bill stays until they do.`
        }
      >
        {change.isError && <FormMessage>{describeError(change.error)}</FormMessage>}
        <Button
          fullWidth
          className="bg-rejected text-white hover:bg-rejected/90"
          loading={change.isPending}
          onClick={() =>
            change.mutate(
              { kind: 'delete' },
              {
                onSuccess: (r) => {
                  setConfirmDelete(false);
                  if (r.status === 'applied')
                    void navigate(`/groups/${group.id}`, { replace: true });
                  else setSent(true);
                },
              },
            )
          }
        >
          {direct ? 'Delete expense' : 'Send request'}
        </Button>
        <Button fullWidth variant="secondary" onClick={() => setConfirmDelete(false)}>
          Keep it
        </Button>
      </Sheet>
    </div>
  );
}

const DECISION_WORD: Record<ChangeApproval['decision'], string> = {
  pending: 'Waiting',
  approved: 'Approved',
  rejected: 'Rejected',
};
const DECISION_STYLE: Record<ChangeApproval['decision'], string> = {
  pending: 'bg-pending-bg text-pending',
  approved: 'bg-confirmed-bg text-confirmed',
  rejected: 'bg-rejected-bg text-rejected',
};

function PendingChangeCard({
  request,
  group,
  expense,
  me,
}: {
  request: ChangeRequest;
  group: Group;
  expense: Expense;
  me: string | undefined;
}) {
  const { name, category } = useNamers(group, expense, me);
  const decide = useDecideChange();
  const cancel = useCancelChange();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const mineToDecide = request.approvals.some(
    (a) => a.funder_id === me && a.decision === 'pending',
  );
  const isMine = request.requested_by === me;
  const changes =
    request.kind === 'edit' && isSnapshot(request.proposed)
      ? describeChanges(snapshotOf(expense), request.proposed, name, category)
      : [];
  const comparison =
    request.kind === 'edit' && isSnapshot(request.proposed)
      ? buildShareComparison(expense, request.proposed)
      : null;
  const reviewSummary = describeReviewRequest(request, name(request.requested_by));
  const needsRejectReason = Boolean(request.review_type);
  const error = decide.error ?? cancel.error;

  return (
    <Card className="flex flex-col gap-3 border-pending/30 bg-pending-bg/40">
      <div>
        <h2 className="text-heading font-semibold">
          {request.kind === 'delete'
            ? 'Request to delete this bill'
            : (reviewSummary ?? 'Change waiting for approval')}
        </h2>
        <p className="text-small text-muted">
          Asked by {name(request.requested_by)} • {formatDateTime(request.created_at)}
        </p>
        {request.reason && <p className="mt-1 text-small text-ink">Reason: {request.reason}</p>}
      </div>
      {comparison && <ShareComparisonTable comparison={comparison} nameOf={name} />}
      {changes.length > 0 && (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-small">
          {changes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
      <ul aria-label="Funders' decisions" className="flex flex-col gap-1.5">
        {request.approvals.map((a) => (
          <li key={a.funder_id} className="flex items-center justify-between gap-3 text-small">
            <span>{name(a.funder_id)}</span>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-caption font-semibold',
                DECISION_STYLE[a.decision],
              )}
            >
              {DECISION_WORD[a.decision]}
            </span>
          </li>
        ))}
      </ul>
      {error && <FormMessage>{describeError(error)}</FormMessage>}
      {mineToDecide && (
        <div className="grid grid-cols-2 gap-3">
          <Button
            loading={decide.isPending && decide.variables?.approve === true}
            onClick={() => decide.mutate({ requestId: request.id, approve: true })}
          >
            Approve
          </Button>
          <Button variant="secondary" onClick={() => setRejecting(true)}>
            Reject
          </Button>
        </div>
      )}
      {isMine && (
        <Button
          variant="secondary"
          fullWidth
          loading={cancel.isPending}
          onClick={() => cancel.mutate(request.id)}
        >
          Cancel my request
        </Button>
      )}
      {!mineToDecide && !isMine && (
        <p className="text-small text-muted">Waiting for the funders to decide.</p>
      )}
      <Sheet
        open={rejecting}
        onClose={() => setRejecting(false)}
        title="Reject this request?"
        description={`${name(request.requested_by)} will see your reason.`}
      >
        <Input
          label={needsRejectReason ? 'Reason (required)' : 'Reason (optional)'}
          placeholder="e.g. The total was right"
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        {decide.isError && <FormMessage>{describeError(decide.error)}</FormMessage>}
        <Button
          fullWidth
          className="bg-rejected text-white hover:bg-rejected/90"
          loading={decide.isPending}
          disabled={decide.isPending || (needsRejectReason && reason.trim().length === 0)}
          onClick={() => {
            if (needsRejectReason && reason.trim().length === 0) return;
            decide.mutate(
              { requestId: request.id, approve: false, reason: reason.trim() || undefined },
              {
                onSuccess: () => {
                  setRejecting(false);
                  setReason('');
                },
              },
            );
          }}
        >
          Reject request
        </Button>
      </Sheet>
    </Card>
  );
}

/** Figma "History" on Expense detail (D11): every event, newest first, visible to the group. */
export function ExpenseHistory({
  group,
  expense,
  me,
}: {
  group: Group;
  expense: Expense;
  me: string | undefined;
}) {
  const history = useExpenseHistory(expense.id);
  const { name, category } = useNamers(group, expense, me);
  return (
    <section aria-labelledby="history-heading" className="flex flex-col gap-2">
      <h2 id="history-heading" className="text-heading font-semibold">
        History
      </h2>
      <QueryBoundary
        query={history}
        loadingLabel="Loading history…"
        errorTitle="Couldn't load the history"
        isEmpty={(list) => list.length === 0}
        empty={<p className="text-small text-muted">No history yet.</p>}
      >
        {(list) => (
          <Card>
            <ol className="flex flex-col gap-3">
              {list.map((entry, n) => {
                const line = historyLine(entry, name, category);
                return (
                  <li key={entry.id} className="flex gap-3">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'mt-1.5 size-2 shrink-0 rounded-full',
                        n === 0 ? 'bg-primary' : 'bg-line',
                      )}
                    />
                    <div className="min-w-0">
                      <p className="text-small text-ink">{line.text}</p>
                      {line.details.length > 0 && (
                        <ul className="mt-0.5 flex flex-col text-caption text-muted">
                          {line.details.map((d) => (
                            <li key={d}>{d}</li>
                          ))}
                        </ul>
                      )}
                      <p className="text-caption text-muted">{formatDateTime(entry.created_at)}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
        )}
      </QueryBoundary>
    </section>
  );
}
