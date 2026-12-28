import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, FormMessage, Sheet } from '@/components/ui';
import { fetchPendingChangeExpenseIds, requestBillReview } from '@/features/expenses/api';
import { useGroupExpenses } from '@/features/expenses/hooks';
import type { Expense } from '@/features/expenses/types';
import { myLines } from '@/features/payments/balances';
import { useGroupBalances, useGroupPayments, useMySettlements } from '@/features/payments/hooks';
import { useDisplayName } from '@/features/people/hooks';
import { ApiError } from '@/lib/apiError';
import { formatRs } from '@/lib/money';
import { describeError } from '@/lib/queryClient';
import { useAnswerGroupAdd, useLeaveGroup, useRequestGroupBillReviews } from '../hooks';
import type { Group, GroupBillReviewResult } from '../types';

function billReviewStatusLabel(status: string): string {
  switch (status) {
    case 'requested':
      return 'Request sent';
    case 'already_waiting':
      return 'Change waiting for approval';
    case 'locked':
      return "Locked — a payment was confirmed, so it can't be changed";
    case 'you_paid':
      return 'You paid for this bill — open it to edit';
    case 'only_participant':
      return 'You are the only person on this bill — open it to request delete';
    case 'only_on_item':
      return 'You are the only person on an item — open it to edit';
    case 'limit_reached':
      return 'Reached the limit of 3 requests on this bill';
    default:
      return "Couldn't request removal";
  }
}

/**
 * Shown at the top of a group ONLY when the signed-in user was directly added
 * (added_by is set) and has not answered yet (add_answered_at is null).
 */
export function AddedBanner({ group, me }: { group: Group; me: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { format } = useDisplayName();
  const answer = useAnswerGroupAdd(group.id);
  const requestAll = useRequestGroupBillReviews(group.id);
  const leave = useLeaveGroup(group.id);
  const expenses = useGroupExpenses(group.id);
  const balances = useGroupBalances(group.id);
  const payments = useGroupPayments(group.id);
  const settlements = useMySettlements();

  const [billsOpen, setBillsOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [billStatuses, setBillStatuses] = useState<Record<string, string>>({});
  const [singlePendingId, setSinglePendingId] = useState<string | null>(null);
  const [singleError, setSingleError] = useState<string | null>(null);

  const singleRequest = useMutation({
    mutationFn: ({ expenseId, note }: { expenseId: string; note: string | null }) =>
      requestBillReview(expenseId, 'not_on_bill', null, note),
    onSuccess: (_id, vars) => {
      setBillStatuses((prev) => ({ ...prev, [vars.expenseId]: 'requested' }));
      return Promise.all([
        qc.invalidateQueries({ queryKey: ['expenses'] }),
        qc.invalidateQueries({ queryKey: ['payments'] }),
        qc.invalidateQueries({ queryKey: ['notifications'] }),
      ]);
    },
  });

  const myMember = group.members.find((m) => m.user_id === me);
  const myBills = useMemo<Expense[]>(() => {
    const list = expenses.data ?? [];
    return list.filter(
      (e) =>
        e.status !== 'deleted' &&
        (e.shares.some((s) => s.user_id === me) || e.payers.some((p) => p.user_id === me)),
    );
  }, [expenses.data, me]);

  const myBillIds = useMemo(() => myBills.map((b) => b.id), [myBills]);
  const pendingIdsQuery = useQuery({
    queryKey: ['expenses', 'pending-ids', group.id, myBillIds],
    queryFn: () => fetchPendingChangeExpenseIds(myBillIds),
    enabled: billsOpen && myBillIds.length > 0,
  });
  const pendingBillIds = useMemo(() => new Set(pendingIdsQuery.data ?? []), [pendingIdsQuery.data]);

  if (!myMember || !myMember.added_by || myMember.add_answered_at) return null;

  const adder = group.everyone.find((m) => m.user_id === myMember.added_by);
  const adderName = format(myMember.added_by, adder?.profile?.full_name ?? 'Someone').main;

  const myGroupBalanceLines = myLines(balances.data ?? [], me);
  const balanceIsZero =
    myGroupBalanceLines.owe.length === 0 && myGroupBalanceLines.owed.length === 0;
  const hasWaitingPayment = (payments.data ?? []).some(
    (p) => p.status === 'pending' && (p.payer_id === me || p.receiver_id === me),
  );
  const hasWaitingSettlement = (settlements.data ?? []).some(
    (s) =>
      s.status === 'pending' &&
      (s.payer_id === me || s.receiver_id === me) &&
      s.lines.some((l) => l.group_id === group.id),
  );
  const leaveChecksLoaded = balances.isSuccess && payments.isSuccess && settlements.isSuccess;
  const canLeaveNow =
    leaveChecksLoaded && balanceIsZero && !hasWaitingPayment && !hasWaitingSettlement;

  async function handleNotPart() {
    answer.reset();
    if (myBills.length > 0) {
      setBillsOpen(true);
      return;
    }
    try {
      await answer.mutateAsync(false);
      void navigate('/', { replace: true });
    } catch (err) {
      // Server says I am on a bill (e.g. a bill was added just now): show the bills list.
      if (err instanceof ApiError && err.code === 'on_bills') {
        void expenses.refetch();
        setBillsOpen(true);
      }
    }
  }

  async function handleRequestAll() {
    setSingleError(null);
    const cleanReason = reason.trim() || null;
    try {
      const rows: GroupBillReviewResult[] = await requestAll.mutateAsync(cleanReason);
      const next: Record<string, string> = {};
      for (const r of rows) next[r.expense_id] = r.status;
      setBillStatuses((prev) => ({ ...prev, ...next }));
    } catch {
      // shown from requestAll.isError
    }
  }

  async function handleRequestOne(expenseId: string) {
    setSingleError(null);
    setSinglePendingId(expenseId);
    const cleanReason = reason.trim() || null;
    try {
      await singleRequest.mutateAsync({ expenseId, note: cleanReason });
    } catch (err) {
      setSingleError(describeError(err));
    } finally {
      setSinglePendingId(null);
    }
  }

  const busy = answer.isPending;

  return (
    <>
      <Card as="section" aria-label="Added to group" className="flex flex-col gap-3">
        <p className="text-body font-medium text-ink">{adderName} added you to this group.</p>
        {answer.isError &&
          !(answer.error instanceof ApiError && answer.error.code === 'on_bills') && (
            <FormMessage>{describeError(answer.error)}</FormMessage>
          )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="primary"
            disabled={busy}
            loading={answer.isPending && answer.variables === true}
            onClick={() => answer.mutate(true)}
            className="min-h-11 flex-1"
          >
            Stay
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            loading={answer.isPending && answer.variables === false}
            onClick={() => void handleNotPart()}
            className="min-h-11 flex-1"
          >
            I&apos;m not part of this
          </Button>
        </div>
      </Card>

      <Sheet
        open={billsOpen}
        onClose={() => {
          requestAll.reset();
          leave.reset();
          setSingleError(null);
          setBillsOpen(false);
        }}
        title="You're on bills in this group"
        description="You can leave once these bills are fixed and your balance is zero."
      >
        {expenses.isPending ? (
          <p className="rounded-control bg-track px-4 py-3 text-small text-muted">Loading bills…</p>
        ) : myBills.length === 0 ? (
          <p className="text-body text-muted">You are not on any bills right now.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <ul className="max-h-[38dvh] overflow-y-auto rounded-card border border-line bg-bg [&>*+*]:border-t [&>*+*]:border-line">
              {myBills.map((b) => {
                const share = b.shares.find((s) => s.user_id === me);
                const payer = b.payers.find((p) => p.user_id === me);
                const serverStatus =
                  billStatuses[b.id] ?? (pendingBillIds.has(b.id) ? 'already_waiting' : undefined);
                const isFunder = Boolean(payer);
                const isLocked = b.status === 'locked';
                const canAskOne =
                  !isFunder &&
                  !isLocked &&
                  serverStatus !== 'requested' &&
                  serverStatus !== 'already_waiting';
                const badgeText =
                  serverStatus === 'requested'
                    ? 'Requested'
                    : serverStatus === 'already_waiting'
                      ? 'Waiting'
                      : serverStatus
                        ? 'Needs action'
                        : isLocked
                          ? 'Locked'
                          : isFunder
                            ? 'You paid'
                            : 'Open';

                return (
                  <li key={b.id} className="flex flex-col gap-2 px-3.5 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/groups/${group.id}/expenses/${b.id}`}
                          className="block truncate text-body font-medium text-primary hover:underline"
                        >
                          {b.title}
                        </Link>
                        <p className="text-caption text-muted">
                          {share ? `Your share: ${formatRs(share.share_amount)}` : ''}
                          {share && payer ? ' · ' : ''}
                          {payer ? `You paid ${formatRs(payer.amount_paid)}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-track px-2 py-0.5 text-caption font-medium text-muted">
                        {badgeText}
                      </span>
                    </div>

                    {serverStatus && (
                      <p className="text-caption text-muted">
                        {billReviewStatusLabel(serverStatus)}
                      </p>
                    )}

                    {canAskOne && (
                      <button
                        type="button"
                        disabled={requestAll.isPending || singlePendingId === b.id}
                        onClick={() => void handleRequestOne(b.id)}
                        className="min-h-11 self-start rounded-control border border-line bg-card px-3 text-small font-semibold text-primary disabled:opacity-50"
                      >
                        {singlePendingId === b.id ? 'Sending…' : 'Ask to take me off'}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>

            <label className="flex flex-col gap-1">
              <span className="text-small font-medium text-ink">Reason (optional)</span>
              <input
                type="text"
                maxLength={200}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. I wasn't on this trip"
                disabled={requestAll.isPending || singlePendingId !== null}
                className="h-11 w-full rounded-control border border-line bg-card px-3 text-body text-ink placeholder:text-muted focus:border-primary focus:outline-none"
              />
              <span className="text-caption text-muted">
                Everyone in this group can see your reason.
              </span>
            </label>

            {requestAll.isError && <FormMessage>{describeError(requestAll.error)}</FormMessage>}
            {singleError && <FormMessage>{singleError}</FormMessage>}

            <Button
              type="button"
              fullWidth
              loading={requestAll.isPending}
              disabled={requestAll.isPending || singlePendingId !== null}
              onClick={() => void handleRequestAll()}
            >
              Ask to take me off all bills
            </Button>
          </div>
        )}

        {canLeaveNow && (
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            {leave.isError && <FormMessage>{describeError(leave.error)}</FormMessage>}
            <Button
              type="button"
              fullWidth
              variant="danger"
              loading={leave.isPending}
              disabled={leave.isPending}
              onClick={() =>
                leave.mutate(undefined, { onSuccess: () => void navigate('/', { replace: true }) })
              }
            >
              Leave group
            </Button>
          </div>
        )}
      </Sheet>
    </>
  );
}
