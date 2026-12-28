import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  Card,
  EmptyState,
  FormMessage,
  Input,
  ListGroup,
  QueryBoundary,
  Sheet,
} from '@/components/ui';
import { fullName } from '@/features/expenses/people';
import { useMyGroups } from '@/features/groups/hooks';
import type { Group } from '@/features/groups/types';
import { useDisplayName } from '@/features/people/hooks';
import { formatDateTime } from '@/lib/dates';
import { formatRs } from '@/lib/money';
import { describeError } from '@/lib/queryClient';
import { myLines, waitingTo } from '../balances';
import {
  useCancelPayment,
  useGroupBalances,
  useGroupPayments,
  useGroupSummary,
  useMyOverview,
  useRespondPayment,
} from '../hooks';
import { openGroupCountWith, pendingSettlementForPair } from '../settlements';
import type { PairBalance, Payment } from '../types';
import { PaymentChip, PersonAvatar } from './parts';
import { SimplifySheet } from './SimplifySheet';
import { RemindOnWhatsApp } from './WhatsApp';

/**
 * Group "Balances" tab (C7, E1, E4, E5, E7): what I owe with a Pay button, payments waiting for
 * my answer, what I'm owed, and my payments. Updates live. Private (NOTES 2026-12-19): each person
 * sees only their own lines and payments; a funder sees everyone who owes them.
 */
export function BalancesTab({ group, me }: { group: Group; me: string }) {
  const balances = useGroupBalances(group.id);
  const payments = useGroupPayments(group.id);

  return (
    <QueryBoundary
      query={balances}
      loadingLabel="Loading balances…"
      errorTitle="Couldn't load balances"
    >
      {(pairs) => (
        <QueryBoundary
          query={payments}
          loadingLabel="Loading payments…"
          errorTitle="Couldn't load payments"
        >
          {(list) => <Balances group={group} me={me} pairs={pairs} payments={list} />}
        </QueryBoundary>
      )}
    </QueryBoundary>
  );
}

function Balances({
  group,
  me,
  pairs,
  payments,
}: {
  group: Group;
  me: string;
  pairs: PairBalance[];
  payments: Payment[];
}) {
  const { format } = useDisplayName();
  const shown = (u: string) => format(u, fullName(group, u));
  const name = (u: string) => (u === me ? 'You' : shown(u).main);
  const { owe, owed } = myLines(pairs, me);
  const toAnswer = payments.filter((p) => p.status === 'pending' && p.receiver_id === me);
  const active = group.status === 'active';
  const summary = useGroupSummary(group.id);
  const overview = useMyOverview();
  const allGroups = useMyGroups();
  const allPairs = overview?.balances?.data ?? [];
  const allSettlements = overview?.settlements?.data ?? [];
  const myGroups = allGroups?.data ?? [group];
  const [simplifying, setSimplifying] = useState(false);

  if (pairs.every((p) => p.a_owes_b === 0) && payments.length === 0) {
    return (
      <EmptyState
        icon="wallet"
        title="Nothing to settle yet"
        description="When bills are added, you'll see here who owes whom and can record payments."
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {summary.data && summary.data.open_pairs >= 2 && (
        <Button fullWidth variant="secondary" onClick={() => setSimplifying(true)}>
          Simplify: see the fewest payments
        </Button>
      )}
      {simplifying && summary.data && (
        <SimplifySheet
          open
          onClose={() => setSimplifying(false)}
          summary={summary.data}
          name={name}
          me={me}
        />
      )}
      {toAnswer.length > 0 && (
        <section aria-labelledby="answer-heading" className="flex flex-col gap-2">
          <h2 id="answer-heading" className="text-heading font-semibold">
            Payments to confirm
          </h2>
          {toAnswer.map((p) => (
            <AnswerCard
              key={p.id}
              payment={p}
              payerName={shown(p.payer_id).main}
              payerRealName={shown(p.payer_id).realName}
            />
          ))}
        </section>
      )}

      <section aria-labelledby="owe-heading" className="flex flex-col gap-2">
        <h2 id="owe-heading" className="text-heading font-semibold">
          You owe
        </h2>
        {owe.length === 0 ? (
          <p className="text-small text-muted">You don't owe anyone in this group.</p>
        ) : (
          <ListGroup>
            {owe.map((l) => {
              const waiting = waitingTo(payments, me, l.userId);
              const pendingTotal = pendingSettlementForPair(allSettlements, me, l.userId);
              const multiGroup = openGroupCountWith(allPairs, myGroups, me, l.userId) > 1;
              const person = shown(l.userId);
              return (
                <div key={l.userId} className="flex items-center gap-3 px-4 py-3">
                  <PersonAvatar id={l.userId} name={person.realName} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-heading font-medium">{person.main}</p>
                    {person.secondary && (
                      <p className="truncate text-caption text-muted">{person.secondary}</p>
                    )}
                    <p className="text-small font-semibold text-owe">
                      You owe {formatRs(l.amount)}
                    </p>
                    {waiting > 0 && (
                      <p className="text-small text-muted">
                        {formatRs(waiting)} sent, waiting for {person.main}
                      </p>
                    )}
                    {multiGroup && !pendingTotal && (
                      <Link
                        to={`/people/${l.userId}`}
                        className="mt-1 inline-flex min-h-11 items-center text-small font-semibold text-primary"
                      >
                        See total
                      </Link>
                    )}
                  </div>
                  {pendingTotal ? (
                    <Link
                      to={`/people/${l.userId}`}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-control bg-waiting-bg px-3 text-small font-semibold text-waiting"
                    >
                      Waiting in total view
                    </Link>
                  ) : (
                    active &&
                    waiting < l.amount && (
                      <Link
                        to={`/groups/${group.id}/pay/${l.userId}`}
                        className="inline-flex min-h-11 shrink-0 items-center rounded-control bg-primary px-4 text-small font-semibold text-white"
                      >
                        Pay
                      </Link>
                    )
                  )}
                </div>
              );
            })}
          </ListGroup>
        )}
      </section>

      <section aria-labelledby="owed-heading" className="flex flex-col gap-2">
        <h2 id="owed-heading" className="text-heading font-semibold">
          Owed to you
        </h2>
        {owed.length === 0 ? (
          <p className="text-small text-muted">Nobody owes you in this group.</p>
        ) : (
          <ListGroup>
            {owed.map((l) => {
              const multiGroup = openGroupCountWith(allPairs, myGroups, me, l.userId) > 1;
              const person = shown(l.userId);
              return (
                <div key={l.userId} className="flex items-center gap-3 px-4 py-3">
                  <PersonAvatar id={l.userId} name={person.realName} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-heading font-medium">{person.main}</p>
                    {person.secondary && (
                      <p className="truncate text-caption text-muted">{person.secondary}</p>
                    )}
                    <p className="text-small font-semibold text-owed">
                      Owes you {formatRs(l.amount)}
                    </p>
                    {multiGroup && (
                      <Link
                        to={`/people/${l.userId}`}
                        className="mt-1 inline-flex min-h-11 items-center text-small font-semibold text-primary"
                      >
                        See total
                      </Link>
                    )}
                  </div>
                  <RemindOnWhatsApp group={group} userId={l.userId} amount={l.amount} />
                </div>
              );
            })}
          </ListGroup>
        )}
      </section>

      {payments.length > 0 && (
        <section aria-labelledby="payments-heading" className="flex flex-col gap-2">
          <h2 id="payments-heading" className="text-heading font-semibold">
            Your payments
          </h2>
          <ListGroup>
            {payments.map((p) => (
              <PaymentRow key={p.id} payment={p} me={me} name={name} />
            ))}
          </ListGroup>
        </section>
      )}
    </div>
  );
}

function PaymentRow({
  payment: p,
  me,
  name,
}: {
  payment: Payment;
  me: string;
  name: (u: string) => string;
}) {
  const cancel = useCancelPayment();
  const mineWaiting = p.status === 'pending' && p.payer_id === me;
  const otherId = p.payer_id === me ? p.receiver_id : p.payer_id;
  return (
    <div className="flex flex-col gap-1 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        {p.settlement_id ? (
          <p className="min-w-0 text-body font-semibold">Settled in total with {name(otherId)}</p>
        ) : (
          <p className="min-w-0 text-body">
            <span className="font-semibold">{name(p.payer_id)}</span> paid{' '}
            <span className="font-semibold">{name(p.receiver_id)}</span>{' '}
            <span className="font-semibold tabular-nums">{formatRs(p.amount)}</span>
          </p>
        )}
        <PaymentChip status={p.status} />
      </div>
      <p className="text-caption text-muted">{formatDateTime(p.created_at)}</p>
      {p.status === 'rejected' && p.reject_reason && (
        <p className="text-small text-rejected">Reason: {p.reject_reason}</p>
      )}
      {mineWaiting && (
        <>
          {cancel.isError && <FormMessage>{describeError(cancel.error)}</FormMessage>}
          <button
            type="button"
            onClick={() => cancel.mutate(p.id)}
            disabled={cancel.isPending}
            className="min-h-11 self-start text-small font-semibold text-rejected"
          >
            {cancel.isPending ? 'Cancelling…' : 'Cancel this payment'}
          </button>
        </>
      )}
    </div>
  );
}

/** E4: the funder confirms or rejects (reason required). Always shows real name too. */
function AnswerCard({
  payment: p,
  payerName,
  payerRealName,
}: {
  payment: Payment;
  payerName: string;
  payerRealName: string;
}) {
  const respond = useRespondPayment();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string>();
  const label = payerName !== payerRealName ? `${payerName} (${payerRealName})` : payerName;

  function reject() {
    if (!reason.trim()) {
      setReasonError('Say why, so they know what to fix');
      return;
    }
    respond.mutate(
      { paymentId: p.id, confirm: false, reason: reason.trim() },
      { onSuccess: () => setRejecting(false) },
    );
  }

  return (
    <Card className="flex flex-col gap-3 border-waiting/30">
      <div className="min-w-0">
        <p className="text-heading font-semibold break-words">
          {label} says they paid you {formatRs(p.amount)}
        </p>
        <p className="text-caption text-muted">{formatDateTime(p.created_at)}</p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-small">
        <dt className="text-muted">From</dt>
        <dd>{p.from_method ?? 'Not given'}</dd>
        <dt className="text-muted">To</dt>
        <dd>{p.to_method ?? 'Not given'}</dd>
        {p.note && (
          <>
            <dt className="text-muted">Note</dt>
            <dd className="break-words">{p.note}</dd>
          </>
        )}
      </dl>
      <p className="text-small text-muted">
        Check your account, then confirm only if the money arrived.
      </p>
      {respond.isError && !rejecting && <FormMessage>{describeError(respond.error)}</FormMessage>}
      <div className="grid grid-cols-2 gap-3">
        <Button
          loading={respond.isPending && respond.variables?.confirm === true}
          onClick={() => respond.mutate({ paymentId: p.id, confirm: true })}
        >
          Confirm
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            respond.reset();
            setRejecting(true);
          }}
        >
          Reject
        </Button>
      </div>
      <Sheet
        open={rejecting}
        onClose={() => setRejecting(false)}
        title="Reject this payment?"
        description={`${payerName}'s balance stays as it is. They will see your reason.`}
      >
        <Input
          label="Reason"
          placeholder="e.g. Nothing arrived in my JazzCash"
          maxLength={200}
          value={reason}
          error={reasonError}
          onChange={(e) => {
            setReason(e.target.value);
            setReasonError(undefined);
          }}
        />
        {respond.isError && <FormMessage>{describeError(respond.error)}</FormMessage>}
        <Button
          fullWidth
          className="bg-rejected text-white hover:bg-rejected/90"
          loading={respond.isPending}
          onClick={reject}
        >
          Reject payment
        </Button>
      </Sheet>
    </Card>
  );
}
