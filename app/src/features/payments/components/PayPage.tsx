import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AppHeader,
  Button,
  Card,
  ChoiceChips,
  EmptyState,
  FormMessage,
  Input,
  ListGroup,
  QueryBoundary,
  Sheet,
} from '@/components/ui';
import { fullName } from '@/features/expenses/people';
import { useGroup } from '@/features/groups/hooks';
import type { Group } from '@/features/groups/types';
import { useDisplayName } from '@/features/people/hooks';
import { fetchPaymentMethods } from '@/features/profile/api';
import { MethodIcon } from '@/features/profile/components/MethodIcon';
import { usePaymentMethods, useUserId } from '@/features/profile/hooks';
import type { PaymentMethod } from '@/features/profile/types';
import { useQuery } from '@tanstack/react-query';
import { formatRs } from '@/lib/money';
import { describeError } from '@/lib/queryClient';
import { useGoBack } from '@/lib/useGoBack';
import { maxPayable, owedBetween, waitingTo } from '../balances';
import { useGroupBalances, useGroupPayments, useMySettlements, useRecordPayment } from '../hooks';
import { pendingSettlementForPair } from '../settlements';
import { CopyButton, PersonAvatar } from './parts';

/**
 * Figma "Pay" (Record payment) and "I paid sheet" (E2, E3, E5): what you owe one funder in this
 * group, their saved accounts with Copy, and "I paid" to record money sent outside the app.
 */
export default function PayPage() {
  const { id: groupId = '', userId: receiverId = '' } = useParams();
  const me = useUserId();
  const group = useGroup(groupId);
  const balances = useGroupBalances(groupId);
  const payments = useGroupPayments(groupId);
  const goBack = useGoBack(`/groups/${groupId}?tab=balances`);

  return (
    <>
      <AppHeader title="Record payment" onBack={goBack} />
      <main className="flex min-h-[calc(100dvh-80px)] flex-col gap-4 px-4 pb-8">
        <QueryBoundary query={group} loadingLabel="Loading…" errorTitle="Couldn't load the group">
          {(g) => (
            <QueryBoundary
              query={balances}
              loadingLabel="Loading your balance…"
              errorTitle="Couldn't load your balance"
            >
              {(pairs) => (
                <QueryBoundary
                  query={payments}
                  loadingLabel="Loading payments…"
                  errorTitle="Couldn't load payments"
                >
                  {(list) => {
                    if (
                      !g ||
                      receiverId === me ||
                      !g.everyone.some((m) => m.user_id === receiverId)
                    ) {
                      return (
                        <EmptyState
                          icon="wallet"
                          title="Nothing to pay here"
                          description="This person isn't in the group, or the group was not found."
                        />
                      );
                    }
                    const owed = owedBetween(pairs, me, receiverId);
                    const waiting = waitingTo(list, me, receiverId);
                    return (
                      <Pay
                        group={g}
                        me={me}
                        receiverId={receiverId}
                        owed={owed}
                        waiting={waiting}
                      />
                    );
                  }}
                </QueryBoundary>
              )}
            </QueryBoundary>
          )}
        </QueryBoundary>
      </main>
    </>
  );
}

function Pay({
  group,
  me,
  receiverId,
  owed,
  waiting,
}: {
  group: Group;
  me: string;
  receiverId: string;
  owed: number;
  waiting: number;
}) {
  const realName = fullName(group, receiverId);
  const { format } = useDisplayName();
  const shown = format(receiverId, realName);
  const name = shown.main;
  const settlements = useMySettlements();
  const pendingTotal = pendingSettlementForPair(settlements.data ?? [], me, receiverId);
  const theirMethods = useQuery({
    queryKey: ['payment-methods', receiverId],
    queryFn: () => fetchPaymentMethods(receiverId),
  });
  const [open, setOpen] = useState(false);
  const left = maxPayable(owed, waiting);
  const canPay = group.status === 'active' && left > 0 && !pendingTotal;

  return (
    <>
      <Card className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-small font-medium text-owe">
            {owed > 0 ? `You owe ${name}` : `You don't owe ${name}`}
          </p>
          {shown.secondary && <p className="truncate text-caption text-muted">{shown.secondary}</p>}
          <p className="text-display font-bold tabular-nums">{formatRs(Math.max(owed, 0))}</p>
          <p className="text-small text-muted">
            {canPay ? 'Pay outside Evenly, then tap "I paid"' : `In ${group.name}`}
          </p>
        </div>
        <PersonAvatar id={receiverId} name={realName} />
      </Card>
      {pendingTotal && (
        <div className="flex flex-col gap-2 rounded-control bg-waiting-bg px-4 py-3 text-small text-waiting">
          <p>
            A total settlement with {name} is already waiting. Answer or cancel it in the total view
            before recording a group payment.
          </p>
          <Link
            to={`/people/${receiverId}`}
            className="inline-flex min-h-11 items-center font-semibold underline"
          >
            Open total view with {name}
          </Link>
        </div>
      )}
      {waiting > 0 && (
        <p className="rounded-control bg-waiting-bg px-4 py-3 text-small text-waiting">
          {formatRs(waiting)} already sent, waiting for {name} to confirm.
          {left > 0 ? ` You can record up to ${formatRs(left)} more.` : ''}
        </p>
      )}

      <section aria-labelledby="methods-heading" className="flex flex-col gap-2">
        <h2 id="methods-heading" className="text-heading font-semibold">
          {name}'s saved payment methods
        </h2>
        <QueryBoundary
          query={theirMethods}
          loadingLabel="Loading accounts…"
          errorTitle="Couldn't load their accounts"
          isEmpty={(l) => l.length === 0}
          empty={
            <p className="text-small text-muted">
              {name} hasn't saved any accounts yet. Ask them where to send it.
            </p>
          }
        >
          {(methods) => (
            <ListGroup>
              {methods.map((m) => (
                <div key={m.id} className="flex items-center gap-3 px-4 py-3">
                  <MethodIcon type={m.type} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-heading font-medium">{m.title}</p>
                    <p className="truncate font-mono text-small text-muted">{m.account_number}</p>
                    <p className="truncate text-caption text-muted">{m.account_holder}</p>
                  </div>
                  <CopyButton text={m.account_number} label={`${m.title} number`} />
                </div>
              ))}
            </ListGroup>
          )}
        </QueryBoundary>
      </section>

      {canPay && (
        <div className="sticky bottom-0 mt-auto bg-bg pt-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          <Button fullWidth onClick={() => setOpen(true)}>
            I paid
          </Button>
        </div>
      )}
      {canPay && open && (
        <IPaidSheet
          open={open}
          onClose={() => setOpen(false)}
          group={group}
          me={me}
          receiverId={receiverId}
          receiverName={name}
          receiverRealName={realName}
          max={left}
          theirMethods={theirMethods.data ?? []}
        />
      )}
    </>
  );
}

const NONE = 'none';

function IPaidSheet({
  open,
  onClose,
  group,
  receiverId,
  receiverName,
  receiverRealName,
  max,
  theirMethods,
}: {
  open: boolean;
  onClose: () => void;
  group: Group;
  me: string;
  receiverId: string;
  receiverName: string;
  receiverRealName: string;
  max: number;
  theirMethods: PaymentMethod[];
}) {
  const navigate = useNavigate();
  const myMethods = usePaymentMethods();
  const record = useRecordPayment();
  const [amount, setAmount] = useState(String(max));
  const [from, setFrom] = useState<string>(NONE);
  const [to, setTo] = useState<string>(theirMethods[0]?.id ?? NONE);
  const [note, setNote] = useState('');
  const [amountError, setAmountError] = useState<string>();

  const options = (list: PaymentMethod[]) => [
    ...list.map((m) => ({ value: m.id, label: m.title })),
    { value: NONE, label: 'Not listed' },
  ];

  function submit() {
    const value = Number(amount);
    if (!/^\d+$/.test(amount.trim()) || value <= 0) {
      setAmountError('Enter the amount in whole rupees');
      return;
    }
    if (value > max) {
      setAmountError(`You can record at most ${formatRs(max)}`);
      return;
    }
    record.mutate(
      {
        groupId: group.id,
        receiverId,
        amount: value,
        fromMethodId: from === NONE ? null : from,
        toMethodId: to === NONE ? null : to,
        note: note.trim() || null,
      },
      { onSuccess: () => void navigate(`/groups/${group.id}?tab=balances`, { replace: true }) },
    );
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        record.reset();
        onClose();
      }}
      title={`I paid ${receiverName}`}
      description={
        receiverName !== receiverRealName
          ? `${receiverRealName} will be asked to confirm. Your balance changes once they do.`
          : `${receiverName} will be asked to confirm. Your balance changes once they do.`
      }
    >
      <Input
        label="Amount (Rs)"
        inputMode="numeric"
        value={amount}
        error={amountError}
        hint={`Up to ${formatRs(max)}. Paying less is fine; the rest stays open.`}
        onChange={(e) => {
          setAmount(e.target.value.replace(/[^\d]/g, ''));
          setAmountError(undefined);
          record.reset();
        }}
      />
      <ChoiceChips
        label={`Paid to (${receiverName}'s account)`}
        options={options(theirMethods)}
        value={to}
        onChange={setTo}
      />
      <ChoiceChips
        label="Paid from (your account)"
        options={options(myMethods.data ?? [])}
        value={from}
        onChange={setFrom}
      />
      <Input
        label="Note (optional)"
        placeholder="e.g. Transaction ID 48213"
        maxLength={200}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {record.isError && <FormMessage>{describeError(record.error)}</FormMessage>}
      <Button fullWidth loading={record.isPending} onClick={submit}>
        Send for confirmation
      </Button>
    </Sheet>
  );
}
