import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { prefetchGroup } from '@/app/prefetch';
import { Link } from 'react-router-dom';
import { AppHeader, Avatar, AvatarStack, EmptyState, Icon, QueryBoundary } from '@/components/ui';
import { myLines, myStatus, type MyStatus } from '@/features/payments/balances';
import { useMyOverview } from '@/features/payments/hooks';
import type { PairBalance, Payment } from '@/features/payments/types';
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
  const pairs = overview.balances.data ?? [];
  const waiting = overview.waiting.data ?? [];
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
          {(all) => (
            <>
              <Summary pairs={pairs} waiting={waiting} me={userId} groups={all} />
              <CreateJoinButtons />
              <section aria-labelledby="your-groups" className="flex flex-col gap-3">
                <h2 id="your-groups" className="text-heading font-semibold">
                  Your groups
                </h2>
                <ul className="flex flex-col gap-3">
                  {all
                    .filter((g) => showHidden || !isHidden(g, userId))
                    .map((g) => (
                      <li key={g.id}>
                        <GroupCard
                          group={g}
                          status={
                            overview.balances.data && overview.waiting.data
                              ? myStatus(
                                  pairs.filter((p) => p.group_id === g.id),
                                  waiting.filter((p) => p.group_id === g.id),
                                  userId,
                                )
                              : null
                          }
                        />
                      </li>
                    ))}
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
          )}
        </QueryBoundary>
      </main>
    </>
  );
}

function Summary({
  pairs,
  waiting,
  me,
  groups,
}: {
  pairs: PairBalance[];
  waiting: Payment[];
  me: string;
  groups: Group[];
}) {
  // the same person in two groups is two separate debts, so add per group
  const byGroup = (pick: 'owe' | 'owed') =>
    groups.reduce((sum, g) => {
      const lines = myLines(
        pairs.filter((p) => p.group_id === g.id),
        me,
      )[pick];
      return sum + lines.reduce((s, l) => s + l.amount, 0);
    }, 0);
  const toAnswer = waiting.filter((p) => p.receiver_id === me);
  const firstGroup = toAnswer[0]?.group_id;
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-card border border-line bg-card p-4 shadow-card">
          <p className="text-small text-muted">You owe</p>
          <p className="text-title font-bold text-owe tabular-nums">{formatRs(byGroup('owe'))}</p>
        </div>
        <div className="rounded-card border border-line bg-card p-4 shadow-card">
          <p className="text-small text-muted">You are owed</p>
          <p className="text-title font-bold text-owed tabular-nums">{formatRs(byGroup('owed'))}</p>
        </div>
      </div>
      {toAnswer.length > 0 && firstGroup && (
        <Link
          to={`/groups/${firstGroup}?tab=balances`}
          className="flex items-center justify-between gap-3 rounded-card border border-waiting/30 bg-waiting-bg px-4 py-3 text-waiting"
        >
          <span className="text-body font-semibold">
            {toAnswer.length === 1
              ? '1 payment is waiting for you to confirm'
              : `${toAnswer.length} payments are waiting for you to confirm`}
          </span>
          <Icon name="chevronRight" size={20} />
        </Link>
      )}
    </>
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
