import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AppHeader,
  Button,
  Card,
  ChoiceChips,
  EmptyState,
  FormMessage,
  Icon,
  Input,
  ListGroup,
  LoadingState,
  QueryBoundary,
  Sheet,
} from '@/components/ui';
import { expenseKeys } from '@/features/expenses/hooks';
import { groupKeys, useMyGroups } from '@/features/groups/hooks';
import type { Group } from '@/features/groups/types';
import { NicknameSheet } from '@/features/people/components/NicknameSheet';
import { RemovePersonSheet } from '@/features/people/components/RemovePersonSheet';
import { StarButton } from '@/features/people/components/StarButton';
import { useDisplayName, useMyPeople, useToggleFavorite } from '@/features/people/hooks';
import { wouldRemoveUnsavedPerson } from '@/features/people/people';
import type { Person } from '@/features/people/types';
import { fetchPaymentMethods } from '@/features/profile/api';
import { MethodIcon } from '@/features/profile/components/MethodIcon';
import { usePaymentMethods, useUserId } from '@/features/profile/hooks';
import type { PaymentMethod } from '@/features/profile/types';
import { formatDateTime } from '@/lib/dates';
import { formatRs } from '@/lib/money';
import { describeError } from '@/lib/queryClient';
import { useGoBack } from '@/lib/useGoBack';
import { whatsappLink } from '@/lib/whatsapp';
import {
  paymentKeys,
  useCancelSettlement,
  useMyOverview,
  usePersonLiveUpdates,
  useRequestSettlement,
  useRespondSettlement,
} from '../hooks';
import {
  personTotal,
  settlementsForPair,
  settlementSummary,
  type PersonTotal,
} from '../settlements';
import type { Settlement } from '../types';
import { totalReminderMessage } from '../whatsapp';
import { CopyButton, PersonAvatar, SettlementChip } from './parts';

function findPersonInGroups(groups: Group[], userId: string) {
  for (const g of groups) {
    const m = g.everyone.find((x) => x.user_id === userId);
    if (m) return m;
  }
  return null;
}

function resolveName(
  groups: Group[],
  pairSettlements: Settlement[],
  savedPerson: Person | null,
  otherId: string,
): string {
  const inGroup = findPersonInGroups(groups, otherId)?.profile?.full_name;
  if (inGroup) return inGroup;
  if (savedPerson?.full_name) return savedPerson.full_name;
  const first = pairSettlements[0];
  if (first) return first.payer_id === otherId ? first.payer_name : first.receiver_name;
  return 'Someone';
}

function hasNewBillsSinceSettlement(total: PersonTotal, pending: Settlement, me: string): boolean {
  if (total.lines.length !== pending.lines.length) return true;
  const saved = new Map(pending.lines.map((l) => [l.group_id, l]));
  for (const live of total.lines) {
    const s = saved.get(live.groupId);
    if (!s) return true;
    const savedDir = s.debtor_id === me ? 'owe' : 'owed';
    if (savedDir !== live.direction || s.amount !== live.amount) return true;
  }
  return false;
}

/**
 * Total view (/people/:userId): live net balance between the signed-in user and one other person
 * across all shared active groups, with one-payment settlement and history.
 */
export default function PersonPage() {
  const { userId: otherId = '' } = useParams();
  const me = useUserId();
  const goBack = useGoBack('/');
  const groups = useMyGroups();
  const overview = useMyOverview();
  const myPeople = useMyPeople();
  const { format, people } = useDisplayName();
  usePersonLiveUpdates(me, otherId);

  const savedPerson = people.find((p) => p.person_id === otherId) ?? null;
  const pairSettlementsForTitle =
    overview.settlements.data && otherId && otherId !== me
      ? settlementsForPair(overview.settlements.data, me, otherId)
      : [];
  const headerRealName =
    groups.data && otherId && otherId !== me
      ? resolveName(groups.data, pairSettlementsForTitle, savedPerson, otherId)
      : null;
  const headerTitle = headerRealName ? format(otherId, headerRealName).main : 'Total view';

  return (
    <>
      <AppHeader title={headerTitle} onBack={goBack} />
      <main className="flex min-h-[calc(100dvh-80px)] flex-col gap-5 px-4 pb-8">
        <QueryBoundary
          query={groups}
          loadingLabel="Loading…"
          errorTitle="Couldn't load your groups"
        >
          {(groupList) => (
            <QueryBoundary
              query={overview.balances}
              loadingLabel="Loading balances…"
              errorTitle="Couldn't load balances"
            >
              {(pairs) => (
                <QueryBoundary
                  query={overview.settlements}
                  loadingLabel="Loading settlements…"
                  errorTitle="Couldn't load settlements"
                >
                  {(settlements) => (
                    <QueryBoundary
                      query={overview.waiting}
                      loadingLabel="Loading payments…"
                      errorTitle="Couldn't load payments"
                    >
                      {(waiting) => {
                        const pairSettlements = settlementsForPair(settlements, me, otherId);
                        const member = findPersonInGroups(groupList, otherId);
                        const inSaved = people.find((p) => p.person_id === otherId) ?? null;
                        if (!otherId || otherId === me) {
                          return (
                            <EmptyState
                              icon="group"
                              title="Person not found"
                              description="You don't share any groups or past settlements with this person."
                            />
                          );
                        }
                        // Wait until my_people() finishes before showing "Person not found"
                        // (so saved-only people aren't flashed as not found). If it fails,
                        // fall back to group membership + past settlements.
                        if (!member && pairSettlements.length === 0 && !inSaved) {
                          if (myPeople.isPending) return <LoadingState label="Loading…" />;
                          return (
                            <EmptyState
                              icon="group"
                              title="Person not found"
                              description="You don't share any groups or past settlements with this person."
                            />
                          );
                        }
                        const total = personTotal(
                          pairs,
                          groupList,
                          settlements,
                          waiting,
                          me,
                          otherId,
                        );
                        const realName = resolveName(groupList, pairSettlements, inSaved, otherId);
                        const shown = format(otherId, realName);
                        return (
                          <PersonContent
                            me={me}
                            otherId={otherId}
                            otherName={shown.main}
                            otherRealName={shown.realName}
                            otherSecondary={shown.secondary}
                            otherPhone={member?.profile?.phone ?? inSaved?.phone ?? null}
                            sharesGroup={!!member}
                            savedPerson={inSaved}
                            people={people}
                            canManagePeople={!myPeople.isError && (!!member || !!inSaved)}
                            total={total}
                            pairSettlements={pairSettlements}
                          />
                        );
                      }}
                    </QueryBoundary>
                  )}
                </QueryBoundary>
              )}
            </QueryBoundary>
          )}
        </QueryBoundary>
      </main>
    </>
  );
}

function PersonContent({
  me,
  otherId,
  otherName,
  otherRealName,
  otherSecondary,
  otherPhone,
  sharesGroup,
  savedPerson,
  people,
  canManagePeople,
  total,
  pairSettlements,
}: {
  me: string;
  otherId: string;
  otherName: string;
  otherRealName: string;
  otherSecondary: string | null;
  otherPhone: string | null;
  sharesGroup: boolean;
  savedPerson: Person | null;
  people: readonly Person[];
  canManagePeople: boolean;
  total: PersonTotal;
  pairSettlements: Settlement[];
}) {
  const qc = useQueryClient();
  const [payOpen, setPayOpen] = useState(false);
  const [nickOpen, setNickOpen] = useState(false);
  const [confirmUnstar, setConfirmUnstar] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const request = useRequestSettlement();
  const toggleFav = useToggleFavorite();
  const myMethods = usePaymentMethods();
  const theirMethods = useQuery({
    queryKey: ['payment-methods', otherId],
    queryFn: () => fetchPaymentMethods(otherId),
    enabled: sharesGroup && total.net > 0,
  });

  const isFavorite = savedPerson?.is_favorite ?? false;
  const currentNickname = savedPerson?.nickname ?? null;

  function handleStar() {
    setNotice(null);
    const next = !isFavorite;
    if (!next && savedPerson && wouldRemoveUnsavedPerson(savedPerson, { favorite: false })) {
      setConfirmUnstar(true);
      return;
    }
    toggleFav.mutate(
      { personId: otherId, on: next },
      { onError: (err) => setNotice(describeError(err)) },
    );
  }

  function doConfirmUnstar() {
    setConfirmUnstar(false);
    toggleFav.mutate(
      { personId: otherId, on: false },
      { onError: (err) => setNotice(describeError(err)) },
    );
  }

  const pending = total.pendingSettlement;
  const history = pairSettlements.filter((s) => s.status !== 'pending');
  const canStart = !pending && !total.hasPendingGroupPayment;
  const showNewBillsNote = pending ? hasNewBillsSinceSettlement(total, pending, me) : false;

  const refreshAll = () => {
    void qc.invalidateQueries({ queryKey: paymentKeys.all });
    void qc.invalidateQueries({ queryKey: expenseKeys.all });
    void qc.invalidateQueries({ queryKey: groupKeys.all });
  };

  function settleEven() {
    setNotice(null);
    request.mutate(
      {
        otherId,
        expectedAmount: 0,
        fromMethodId: null,
        toMethodId: null,
        note: null,
      },
      {
        onError: (err) => {
          const msg = describeError(err);
          if (/total has changed/i.test(msg)) refreshAll();
          setNotice(msg);
        },
      },
    );
  }

  const headline =
    total.net > 0
      ? `You owe ${otherName} ${formatRs(total.finalAmount)}`
      : total.net < 0
        ? `${otherName} owes you ${formatRs(total.finalAmount)}`
        : total.lines.length > 0
          ? "You're even"
          : 'All settled';

  const headlineColor = total.net > 0 ? 'text-owe' : total.net < 0 ? 'text-owed' : 'text-ink';

  const subtitle =
    !sharesGroup && pairSettlements.length === 0 && total.lines.length === 0
      ? "You don't share a group right now."
      : total.net === 0 && total.lines.length > 0
        ? 'Your open groups cancel out to Rs 0. Confirm to settle up with no money sent.'
        : total.lines.length === 0
          ? `Settled with ${otherName}`
          : `Across ${total.lines.length} ${total.lines.length === 1 ? 'group' : 'groups'}`;

  // WhatsApp messages go to another person, so always use their real name—never a private nickname.
  const reminderHref =
    total.net < 0
      ? whatsappLink(
          totalReminderMessage({
            toName: otherRealName.split(' ')[0] || otherRealName,
            finalAmount: total.finalAmount,
            subtracted: total.subtracted,
            lines: total.lines.map((l) => ({
              groupName: l.groupName,
              direction: l.direction,
              amount: l.amount,
            })),
            account: myMethods.data?.[0] ?? null,
          }),
          otherPhone,
        )
      : null;

  return (
    <>
      <Card className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className={`text-title font-bold tabular-nums ${headlineColor}`}>{headline}</p>
            {otherSecondary && <p className="mt-0.5 text-small text-muted">{otherSecondary}</p>}
            <p className="mt-1 text-small text-muted">{subtitle}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {canManagePeople && (
              <StarButton name={otherName} isFavorite={isFavorite} onToggle={handleStar} />
            )}
            <PersonAvatar id={otherId} name={otherRealName} />
          </div>
        </div>
        {canManagePeople && (
          <div className="border-t border-line pt-2">
            <button
              type="button"
              onClick={() => setNickOpen(true)}
              className="inline-flex min-h-11 items-center text-small font-semibold text-primary"
            >
              {currentNickname ? 'Edit nickname' : 'Add nickname'}
            </button>
          </div>
        )}
      </Card>

      {nickOpen && (
        <NicknameSheet
          open={nickOpen}
          onClose={() => setNickOpen(false)}
          personId={otherId}
          realName={otherRealName}
          currentNickname={currentNickname}
          person={savedPerson}
          people={people}
        />
      )}
      {confirmUnstar && (
        <RemovePersonSheet
          open
          personName={otherRealName}
          loading={toggleFav.isPending}
          onConfirm={doConfirmUnstar}
          onClose={() => setConfirmUnstar(false)}
        />
      )}

      {notice && <FormMessage>{notice}</FormMessage>}

      {total.lines.length > 0 && (
        <section aria-labelledby="breakdown-heading" className="flex flex-col gap-2">
          <h2 id="breakdown-heading" className="text-heading font-semibold">
            Breakdown by group
          </h2>
          <ListGroup>
            {total.lines.map((l) => (
              <Link
                key={l.groupId}
                to={`/groups/${l.groupId}?tab=balances`}
                className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 hover:bg-bg"
              >
                <div className="min-w-0">
                  <p className="truncate text-heading font-medium">{l.groupName}</p>
                  <p
                    className={`text-small font-semibold ${
                      l.direction === 'owe' ? 'text-owe' : 'text-owed'
                    }`}
                  >
                    {l.direction === 'owe' ? `You owe ${otherName}` : `${otherName} owes you`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-heading font-semibold tabular-nums">
                    {formatRs(l.amount)}
                  </span>
                  <Icon name="chevronRight" size={18} className="text-muted" />
                </div>
              </Link>
            ))}
          </ListGroup>
          <Card className="flex flex-col gap-1.5 text-small">
            <div className="flex justify-between">
              <span className="text-muted">You owe {otherName}</span>
              <span className="font-semibold tabular-nums">{formatRs(total.iOweTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">{otherName} owes you</span>
              <span className="font-semibold tabular-nums">{formatRs(total.theyOweTotal)}</span>
            </div>
            {total.subtracted > 0 && (
              <div className="flex justify-between">
                <span className="text-muted">Subtracted</span>
                <span className="font-semibold tabular-nums">{formatRs(total.subtracted)}</span>
              </div>
            )}
            <div className="mt-1 flex justify-between border-t border-line pt-2 text-body font-bold">
              <span>Final amount</span>
              <span className="tabular-nums">{formatRs(total.finalAmount)}</span>
            </div>
          </Card>
          {showNewBillsNote && (
            <p className="rounded-control bg-track px-4 py-3 text-small text-muted">
              New bills since this request are not included.
            </p>
          )}
        </section>
      )}

      {pending && (
        <WaitingSettlementCard
          settlement={pending}
          me={me}
          otherName={otherName}
          onOutdated={() =>
            setNotice('A bill changed, so this request was cancelled. Check the new total.')
          }
        />
      )}

      {!pending && total.hasPendingGroupPayment && (
        <p className="rounded-control bg-waiting-bg px-4 py-3 text-small text-waiting">
          A group payment between you and {otherName} is already waiting. Confirm, reject or cancel
          it inside that group before settling the total.
        </p>
      )}

      {canStart && total.net > 0 && (
        <>
          <section aria-labelledby="their-methods-heading" className="flex flex-col gap-2">
            <h2 id="their-methods-heading" className="text-heading font-semibold">
              {otherName}'s saved payment methods
            </h2>
            <QueryBoundary
              query={theirMethods}
              loadingLabel="Loading accounts…"
              errorTitle="Couldn't load their accounts"
              isEmpty={(l) => l.length === 0}
              empty={
                <p className="text-small text-muted">
                  {otherName} hasn't saved any accounts yet. Ask them where to send it.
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
                        <p className="truncate font-mono text-small text-muted">
                          {m.account_number}
                        </p>
                        <p className="truncate text-caption text-muted">{m.account_holder}</p>
                      </div>
                      <CopyButton text={m.account_number} label={`${m.title} number`} />
                    </div>
                  ))}
                </ListGroup>
              )}
            </QueryBoundary>
          </section>

          <Button fullWidth onClick={() => setPayOpen(true)}>
            I paid {formatRs(total.finalAmount)}
          </Button>
          {payOpen && (
            <TotalIPaidSheet
              open={payOpen}
              onClose={() => setPayOpen(false)}
              otherId={otherId}
              otherName={otherName}
              otherRealName={otherRealName}
              amount={total.finalAmount}
              theirMethods={theirMethods.data ?? []}
              onTotalChanged={(msg) => {
                refreshAll();
                setPayOpen(false);
                setNotice(msg);
              }}
            />
          )}
        </>
      )}

      {canStart && total.net === 0 && total.lines.length > 0 && (
        <Button fullWidth loading={request.isPending} onClick={settleEven}>
          Settle up
        </Button>
      )}

      {canStart && total.net < 0 && reminderHref && (
        <a
          href={reminderHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-control bg-primary-tint px-4 text-button font-semibold text-primary hover:bg-[#b5f5e6]"
        >
          <Icon name="share" size={20} />
          Remind on WhatsApp
        </a>
      )}

      <section aria-labelledby="history-heading" className="flex flex-col gap-2">
        <h2 id="history-heading" className="text-heading font-semibold">
          Settlement history
        </h2>
        {history.length === 0 ? (
          <p className="text-small text-muted">No past settlements yet.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {history.map((s) => (
              <SettlementHistoryCard key={s.id} settlement={s} me={me} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function WaitingSettlementCard({
  settlement: s,
  me,
  otherName,
  onOutdated,
}: {
  settlement: Settlement;
  me: string;
  otherName: string;
  onOutdated: () => void;
}) {
  const cancel = useCancelSettlement();
  const respond = useRespondSettlement();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string>();

  const iSent = s.payer_id === me;
  const isEven = s.amount === 0;
  const saved = settlementSummary(s, me);
  const senderLabel = otherName !== s.payer_name ? `${otherName} (${s.payer_name})` : s.payer_name;

  async function confirm() {
    try {
      const result = await respond.mutateAsync({ settlementId: s.id, confirm: true });
      if (result === 'outdated') onOutdated();
    } catch {
      // shown from respond.isError
    }
  }

  function reject() {
    if (!reason.trim()) {
      setReasonError('Say why, so they know what to fix');
      return;
    }
    respond.mutate(
      { settlementId: s.id, confirm: false, reason: reason.trim() },
      { onSuccess: () => setRejecting(false) },
    );
  }

  return (
    <Card className="flex flex-col gap-3 border-waiting/30" aria-label="Waiting settlement">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-heading font-semibold break-words">
            {iSent
              ? isEven
                ? `Waiting for ${otherName} to confirm settling up`
                : `You sent ${formatRs(s.amount)} to ${otherName}`
              : isEven
                ? `${senderLabel} wants to settle up with you`
                : `${senderLabel} says they paid you ${formatRs(s.amount)}`}
          </p>
          <p className="text-caption text-muted">{formatDateTime(s.created_at)}</p>
        </div>
        <SettlementChip status="pending" />
      </div>

      <div className="flex flex-col gap-1 rounded-control bg-bg p-3 text-small">
        <p className="font-semibold text-muted">Included in this request</p>
        {s.lines.map((l) => (
          <div key={l.group_id} className="flex justify-between gap-2">
            <span className="truncate">
              {l.group_name} ({l.debtor_id === me ? 'you owed' : `${otherName} owed`})
            </span>
            <span className="shrink-0 font-semibold tabular-nums">{formatRs(l.amount)}</span>
          </div>
        ))}
        {saved.subtracted > 0 && (
          <div className="flex justify-between gap-2 text-muted">
            <span>Subtracted</span>
            <span className="tabular-nums">{formatRs(saved.subtracted)}</span>
          </div>
        )}
        <div className="mt-1 flex justify-between border-t border-line pt-1 font-semibold">
          <span>{isEven ? 'Total (even)' : 'Payment amount'}</span>
          <span className="tabular-nums">{formatRs(s.amount)}</span>
        </div>
      </div>

      {(s.from_method || s.to_method || s.note) && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-small">
          {s.from_method && (
            <>
              <dt className="text-muted">From</dt>
              <dd>{s.from_method}</dd>
            </>
          )}
          {s.to_method && (
            <>
              <dt className="text-muted">To</dt>
              <dd>{s.to_method}</dd>
            </>
          )}
          {s.note && (
            <>
              <dt className="text-muted">Note</dt>
              <dd className="break-words">{s.note}</dd>
            </>
          )}
        </dl>
      )}

      {iSent ? (
        <>
          {cancel.isError && <FormMessage>{describeError(cancel.error)}</FormMessage>}
          <Button
            fullWidth
            variant="secondary"
            loading={cancel.isPending}
            disabled={cancel.isPending}
            onClick={() => cancel.mutate(s.id)}
          >
            Cancel request
          </Button>
        </>
      ) : (
        <>
          <p className="text-small text-muted">These bills will be locked and can't be edited.</p>
          {respond.isError && !rejecting && (
            <FormMessage>{describeError(respond.error)}</FormMessage>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Button
              loading={respond.isPending && respond.variables?.confirm === true}
              disabled={respond.isPending}
              onClick={() => void confirm()}
            >
              {isEven ? 'Confirm' : 'Received'}
            </Button>
            <Button
              variant="secondary"
              disabled={respond.isPending}
              onClick={() => {
                respond.reset();
                setRejecting(true);
              }}
            >
              {isEven ? 'Reject' : 'Not received'}
            </Button>
          </div>
          <Sheet
            open={rejecting}
            onClose={() => setRejecting(false)}
            title={isEven ? 'Reject settling up?' : 'Payment not received?'}
            description="Your balances will stay as they are. They will see your reason."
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
              variant="danger"
              loading={respond.isPending}
              disabled={respond.isPending}
              onClick={reject}
            >
              {isEven ? 'Reject' : 'Send not received'}
            </Button>
          </Sheet>
        </>
      )}
    </Card>
  );
}

const NONE = 'none';

function TotalIPaidSheet({
  open,
  onClose,
  otherId,
  otherName,
  otherRealName,
  amount,
  theirMethods,
  onTotalChanged,
}: {
  open: boolean;
  onClose: () => void;
  otherId: string;
  otherName: string;
  otherRealName: string;
  amount: number;
  theirMethods: PaymentMethod[];
  onTotalChanged: (message: string) => void;
}) {
  const myMethods = usePaymentMethods();
  const request = useRequestSettlement();
  const [from, setFrom] = useState<string>(NONE);
  const [to, setTo] = useState<string>(theirMethods[0]?.id ?? NONE);
  const [note, setNote] = useState('');

  const options = (list: PaymentMethod[]) => [
    ...list.map((m) => ({ value: m.id, label: m.title })),
    { value: NONE, label: 'Not listed' },
  ];

  function submit() {
    request.mutate(
      {
        otherId,
        expectedAmount: amount,
        fromMethodId: from === NONE ? null : from,
        toMethodId: to === NONE ? null : to,
        note: note.trim() || null,
      },
      {
        onSuccess: () => onClose(),
        onError: (err) => {
          const msg = describeError(err);
          if (/total has changed/i.test(msg)) onTotalChanged(msg);
        },
      },
    );
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        request.reset();
        onClose();
      }}
      title={`I paid ${otherName}`}
      description={
        otherName !== otherRealName
          ? `${otherRealName} will be asked to confirm. Your balances change once they do.`
          : `${otherName} will be asked to confirm. Your balances change once they do.`
      }
    >
      <div className="rounded-control bg-bg px-4 py-3">
        <p className="text-caption text-muted">Full total amount (fixed)</p>
        <p className="text-title font-bold tabular-nums">{formatRs(amount)}</p>
      </div>
      <ChoiceChips
        label={`Paid to (${otherName}'s account)`}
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
      {request.isError && <FormMessage>{describeError(request.error)}</FormMessage>}
      <Button fullWidth loading={request.isPending} disabled={request.isPending} onClick={submit}>
        Send for confirmation
      </Button>
    </Sheet>
  );
}

function SettlementHistoryCard({ settlement: s, me }: { settlement: Settlement; me: string }) {
  const saved = settlementSummary(s, me);
  const otherSavedName = s.payer_id === me ? s.receiver_name : s.payer_name;
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-body font-semibold">
            {s.status === 'confirmed'
              ? `Settled with ${otherSavedName}`
              : s.amount === 0
                ? `${s.payer_name} requested to settle up`
                : `${s.payer_name} → ${s.receiver_name}: ${formatRs(s.amount)}`}
          </p>
          <p className="text-caption text-muted">{formatDateTime(s.created_at)}</p>
        </div>
        <SettlementChip status={s.status} />
      </div>

      <div className="flex flex-col gap-1 text-small">
        {s.lines.map((l) => (
          <div key={l.group_id} className="flex justify-between gap-2">
            <span className="truncate text-muted">
              {l.group_name} (
              {l.debtor_id === me ? `you owed ${otherSavedName}` : `${otherSavedName} owed you`})
            </span>
            <span className="shrink-0 tabular-nums">{formatRs(l.amount)}</span>
          </div>
        ))}
        <div className="flex justify-between gap-2 text-muted">
          <span>Subtracted</span>
          <span className="tabular-nums">{formatRs(saved.subtracted)}</span>
        </div>
        <div className="flex justify-between gap-2 font-semibold">
          <span>Paid</span>
          <span className="tabular-nums">
            {s.amount === 0 ? 'Rs 0 (even)' : formatRs(s.amount)}
          </span>
        </div>
      </div>

      <p className="text-caption text-muted">
        {s.amount === 0 ? `Requested by ${s.payer_name}` : `Paid by ${s.payer_name}`} ·{' '}
        {s.status === 'confirmed'
          ? `Confirmed by ${s.receiver_name}`
          : s.status === 'rejected'
            ? `Rejected by ${s.receiver_name}`
            : s.status === 'cancelled'
              ? `Cancelled by ${s.payer_name}`
              : 'Outdated because a bill changed'}
      </p>

      {s.status === 'rejected' && s.reject_reason && (
        <p className="text-small text-rejected">Reason: {s.reject_reason}</p>
      )}
    </Card>
  );
}
