import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { prefetchGroup } from '@/app/prefetch';
import { Link } from 'react-router-dom';
import { AppHeader, Avatar, AvatarStack, EmptyState, Icon, QueryBoundary } from '@/components/ui';
import { myStatus, type MyStatus } from '@/features/payments/balances';
import { useMyOverview } from '@/features/payments/hooks';
import {
  allPersonTotals,
  groupHasPendingSettlement,
  type PersonStatus,
  type PersonTotal,
} from '@/features/payments/settlements';
import type { Payment, Settlement } from '@/features/payments/types';
import { PersonAvatar } from '@/features/payments/components/parts';
import { useDisplayName } from '@/features/people/hooks';
import type { DisplayName } from '@/features/people/types';
import { cn } from '@/lib/cn';
import { formatRs } from '@/lib/money';
import { useMyProfile, useUserId } from '@/features/profile/hooks';
import emptyGroups from '@/assets/illustrations/empty-groups.svg';
import { useMyGroups } from '../hooks';
import type { Group } from '../types';

// min-h, not only h: in the stacked (column) layout flex-1 would otherwise squash them to 20px.
const actionBase =
  'inline-flex min-h-[52px] items-center justify-center gap-2 rounded-control px-4 text-button font-semibold transition-colors';

function CreateJoinButtons({ stacked = false }: { stacked?: boolean }) {
  return (
    <div className={cn('flex gap-3', stacked && 'flex-col')}>
      <Link
        to="/groups/new"
        className={cn(
          actionBase,
          stacked ? 'w-full' : 'flex-1',
          'bg-primary text-white hover:bg-[#0d6b64]',
        )}
      >
        <Icon name="add" size={20} />
        Create group
      </Link>
      <Link
        to="/join"
        className={cn(
          actionBase,
          stacked ? 'w-full' : 'flex-1',
          'bg-accent text-ink hover:bg-[#ea6a10]',
        )}
      >
        <Icon name="qrScanner" size={20} />
        Join group
      </Link>
    </div>
  );
}

/**
 * Figma "Home": greeting, what you owe and are owed overall (E7), payments waiting for your
 * answer, Create/Join, and your groups with your own status in each (NOTES 2026-12-13).
 */
/** Groups whose bills and balances are loaded ahead, so opening one is instant. */
const PREFETCH_GROUPS = 6;

/** I hid this archived group from my own list (NOTES 2026-12-18). */
const isHidden = (g: Group, me: string) => !!g.members.find((m) => m.user_id === me)?.hidden_at;

export default function HomePage() {
  const userId = useUserId();
  const groups = useMyGroups();
  const [showHidden, setShowHidden] = useState(false);
  const [showSettledPeople, setShowSettledPeople] = useState(false);
  const qc = useQueryClient();
  const firstGroups = (groups.data ?? [])
    .filter((g) => !isHidden(g, userId))
    .slice(0, PREFETCH_GROUPS)
    .map((g) => g.id)
    .join(',');
  useEffect(() => {
    if (firstGroups) for (const id of firstGroups.split(',')) prefetchGroup(qc, id);
  }, [qc, firstGroups]);
  const profile = useMyProfile(userId);
  const overview = useMyOverview();
  const { format: formatPerson, people: myPeople } = useDisplayName();
  const pairs = overview.balances.data ?? [];
  const waiting = overview.waiting.data ?? [];
  const settlements = overview.settlements?.data ?? [];
  const name = profile.data?.full_name ?? '';

  return (
    <>
      <AppHeader
        eyebrow="Assalam-o-Alaikum,"
        title={name.split(' ')[0] || ' '}
        action={
          name ? (
            <Link to="/profile" aria-label="Your profile" className="tap-target block rounded-full">
              <Avatar name={name} seed={userId} />
            </Link>
          ) : undefined
        }
      />
      <main className="flex flex-col gap-5 px-4 pb-8">
        <QueryBoundary
          query={groups}
          loadingLabel="Loading your groups…"
          errorTitle="Couldn't load your groups"
          isEmpty={(list) => list.length === 0}
          empty={
            <EmptyState
              illustration={emptyGroups}
              title="No groups yet"
              description="Create a group for your next trip or meal, or join one with its QR code or group ID."
              actions={<CreateJoinButtons stacked />}
            />
          }
        >
          {(all) => {
            const totals = allPersonTotals(pairs, all, settlements, waiting, userId);
            const hasTotals = totals.open.length > 0 || totals.settled.length > 0;
            const hasAnyPeople =
              myPeople.length > 0 || all.some((g) => g.everyone.some((m) => m.user_id !== userId));
            return (
              <>
                <Summary
                  youOwe={totals.youOwe}
                  youAreOwed={totals.youAreOwed}
                  waiting={waiting}
                  settlements={settlements}
                  me={userId}
                />
                <CreateJoinButtons />
                {hasTotals ? (
                  <TotalWithEachPerson
                    open={totals.open}
                    settled={totals.settled}
                    showSettled={showSettledPeople}
                    onToggleSettled={() => setShowSettledPeople((v) => !v)}
                    groups={all}
                    settlements={settlements}
                    me={userId}
                    formatPerson={formatPerson}
                  />
                ) : (
                  hasAnyPeople && (
                    <Link
                      to="/people"
                      className="flex min-h-14 items-center justify-between gap-3 rounded-card border border-line bg-card px-4 py-3 shadow-card hover:bg-bg"
                    >
                      <span className="flex items-center gap-3 text-heading font-semibold">
                        <Icon name="group" size={20} className="text-primary" />
                        People
                      </span>
                      <Icon name="chevronRight" size={20} className="text-muted" />
                    </Link>
                  )
                )}
                <section aria-labelledby="your-groups" className="flex flex-col gap-3">
                  <h2 id="your-groups" className="text-heading font-semibold">
                    Your groups
                  </h2>
                  <ul className="flex flex-col gap-3">
                    {all
                      .filter((g) => showHidden || !isHidden(g, userId))
                      .map((g) => {
                        const baseStatus =
                          overview.balances.data && overview.waiting.data
                            ? myStatus(
                                pairs.filter((p) => p.group_id === g.id),
                                waiting.filter((p) => p.group_id === g.id),
                                userId,
                              )
                            : null;
                        const status: MyStatus | null =
                          baseStatus && groupHasPendingSettlement(settlements, g.id)
                            ? { kind: 'waiting', amount: baseStatus.amount }
                            : baseStatus;
                        return (
                          <li key={g.id}>
                            <GroupCard group={g} status={status} />
                          </li>
                        );
                      })}
                  </ul>
                  {all.some((g) => isHidden(g, userId)) && (
                    <button
                      type="button"
                      aria-pressed={showHidden}
                      onClick={() => setShowHidden((v) => !v)}
                      className="mx-auto min-h-11 px-4 text-body font-semibold text-primary"
                    >
                      {showHidden
                        ? 'Hide hidden groups'
                        : `Show hidden groups (${all.filter((g) => isHidden(g, userId)).length})`}
                    </button>
                  )}
                </section>
              </>
            );
          }}
        </QueryBoundary>
      </main>
    </>
  );
}

function Summary({
  youOwe,
  youAreOwed,
  waiting,
  settlements,
  me,
}: {
  youOwe: number;
  youAreOwed: number;
  waiting: Payment[];
  settlements: Settlement[];
  me: string;
}) {
  const paymentsToAnswer = waiting.filter((p) => p.receiver_id === me);
  const settlementsToAnswer = settlements.filter(
    (s) => s.status === 'pending' && s.receiver_id === me,
  );
  const totalToAnswer = paymentsToAnswer.length + settlementsToAnswer.length;
  const firstSettlement = settlementsToAnswer[0];
  const firstPayment = paymentsToAnswer[0];
  const targetUrl = firstSettlement
    ? `/people/${firstSettlement.payer_id}`
    : firstPayment
      ? `/groups/${firstPayment.group_id}?tab=balances`
      : null;
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-card border border-line bg-card p-4 shadow-card">
          <p className="text-small text-muted">You owe</p>
          <p className="text-title font-bold text-owe tabular-nums">{formatRs(youOwe)}</p>
        </div>
        <div className="rounded-card border border-line bg-card p-4 shadow-card">
          <p className="text-small text-muted">You are owed</p>
          <p className="text-title font-bold text-owed tabular-nums">{formatRs(youAreOwed)}</p>
        </div>
      </div>
      {totalToAnswer > 0 && targetUrl && (
        <Link
          to={targetUrl}
          className="flex items-center justify-between gap-3 rounded-card border border-waiting/30 bg-waiting-bg px-4 py-3 text-waiting"
        >
          <span className="text-body font-semibold">
            {totalToAnswer === 1
              ? '1 payment is waiting for you to confirm'
              : `${totalToAnswer} payments are waiting for you to confirm`}
          </span>
          <Icon name="chevronRight" size={20} />
        </Link>
      )}
    </>
  );
}

const PERSON_STATUS_LOOK: Record<PersonStatus['kind'], string> = {
  owe: 'bg-pending-bg text-pending',
  waiting: 'bg-waiting-bg text-waiting',
  owed: 'bg-confirmed-bg text-confirmed',
  even: 'bg-primary-tint text-primary',
  settled: 'bg-track text-muted',
};

function personStatusWord(s: PersonStatus): string {
  if (s.kind === 'owe') return `You owe ${formatRs(s.amount)}`;
  if (s.kind === 'owed') return `Owes you ${formatRs(s.amount)}`;
  if (s.kind === 'even') return 'Even, settle up';
  if (s.kind === 'waiting') return 'Waiting';
  return 'All settled';
}

function personName(
  groups: Group[],
  settlements: Settlement[],
  me: string,
  userId: string,
): string {
  for (const g of groups) {
    const found = g.everyone.find((m) => m.user_id === userId)?.profile?.full_name;
    if (found) return found;
  }
  const s = settlements.find(
    (x) =>
      (x.payer_id === me && x.receiver_id === userId) ||
      (x.receiver_id === me && x.payer_id === userId),
  );
  if (s) return s.payer_id === userId ? s.payer_name : s.receiver_name;
  return 'Someone';
}

function TotalWithEachPerson({
  open,
  settled,
  showSettled,
  onToggleSettled,
  groups,
  settlements,
  me,
  formatPerson,
}: {
  open: PersonTotal[];
  settled: PersonTotal[];
  showSettled: boolean;
  onToggleSettled: () => void;
  groups: Group[];
  settlements: Settlement[];
  me: string;
  formatPerson: (personId: string, fallbackRealName: string) => DisplayName;
}) {
  const list = showSettled ? [...open, ...settled] : open;
  return (
    <section aria-labelledby="total-with-people" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="total-with-people" className="text-heading font-semibold">
          Total with each person
        </h2>
        <Link
          to="/people"
          className="inline-flex min-h-11 items-center px-1 text-small font-semibold text-primary"
        >
          See all
        </Link>
      </div>
      {list.length > 0 && (
        <ul className="overflow-hidden rounded-card border border-line bg-card shadow-card [&>*+*]:border-t [&>*+*]:border-line">
          {list.map((p) => {
            const real = personName(groups, settlements, me, p.userId);
            const shown = formatPerson(p.userId, real);
            return (
              <li key={p.userId}>
                <Link
                  to={`/people/${p.userId}`}
                  className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-bg"
                >
                  <PersonAvatar id={p.userId} name={shown.realName} />
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-heading font-medium">{shown.main}</span>
                    {shown.secondary && (
                      <span className="block truncate text-caption text-muted">
                        {shown.secondary}
                      </span>
                    )}
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-3 py-1 text-label font-semibold whitespace-nowrap',
                      PERSON_STATUS_LOOK[p.status.kind],
                    )}
                  >
                    {personStatusWord(p.status)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {settled.length > 0 && (
        <button
          type="button"
          aria-pressed={showSettled}
          onClick={onToggleSettled}
          className="mx-auto min-h-11 px-4 text-body font-semibold text-primary"
        >
          {showSettled ? 'Hide settled people' : `Show settled people (${settled.length})`}
        </button>
      )}
    </section>
  );
}

const STATUS_LOOK: Record<MyStatus['kind'], string> = {
  owe: 'bg-pending-bg text-pending',
  waiting: 'bg-waiting-bg text-waiting',
  owed: 'bg-confirmed-bg text-confirmed',
  settled: 'bg-track text-muted',
};

function statusWord(s: MyStatus) {
  if (s.kind === 'owe') return `You owe ${formatRs(s.amount)}`;
  if (s.kind === 'owed') return `Owed ${formatRs(s.amount)}`;
  if (s.kind === 'waiting') return 'Waiting';
  return 'Settled';
}

function GroupCard({ group, status }: { group: Group; status: MyStatus | null }) {
  const count = group.members.length;
  return (
    <Link
      to={`/groups/${group.id}`}
      className="flex flex-col gap-3 rounded-card border border-line bg-card p-4 shadow-card hover:bg-bg"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 truncate text-heading font-semibold">{group.name}</p>
        <div className="flex shrink-0 flex-wrap justify-end gap-1">
          {group.status === 'archived' ? (
            <span className="rounded-full bg-track px-2 py-0.5 text-caption font-semibold text-muted">
              Archived
            </span>
          ) : (
            !group.join_enabled && (
              <span className="rounded-full bg-track px-2 py-0.5 text-caption font-semibold text-muted">
                Joining paused
              </span>
            )
          )}
          {status && (
            <span
              className={cn(
                'rounded-full px-3 py-1 text-label font-semibold whitespace-nowrap',
                STATUS_LOOK[status.kind],
              )}
            >
              {statusWord(status)}
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
        <AvatarStack
          people={group.members.map((m) => ({ id: m.user_id, name: m.profile?.full_name ?? '?' }))}
        />
        <span className="text-small text-muted">
          {count} {count === 1 ? 'member' : 'members'}
        </span>
      </div>
    </Link>
  );
}
