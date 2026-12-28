import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ExpensesTab } from '@/features/expenses/components/ExpensesTab';
import { ArchiveGroupSheet } from '@/features/payments/components/ArchiveGroupSheet';
import { BalancesTab } from '@/features/payments/components/BalancesTab';
import { useDisplayName } from '@/features/people/hooks';
import { cn } from '@/lib/cn';
import {
  AppHeader,
  Avatar,
  Button,
  FormMessage,
  Icon,
  PillAction,
  QueryBoundary,
  Sheet,
  Switch,
} from '@/components/ui';
import { useUserId } from '@/features/profile/hooks';
import { formatDate } from '@/lib/dates';
import { describeError } from '@/lib/queryClient';
import { useGoBack } from '@/lib/useGoBack';
import { DeleteGroupSheet } from './DeleteGroupSheet';
import {
  useGroup,
  useGroupLiveUpdates,
  useLeaveGroup,
  useRegenerateJoinCode,
  useSetGroupHidden,
  useSetJoinEnabled,
} from '../hooks';
import type { Group } from '../types';
import { GroupCodeCard } from './GroupCodeCard';
import { GroupNotFound } from './GroupReadyPage';
import { ShareGroupButton } from './ShareGroupButton';

/**
 * Figma "Group — Expenses", "Balances" and "Members". Updates live when someone joins, leaves,
 * adds an expense or records a payment.
 */
export default function GroupPage() {
  const { id = '' } = useParams();
  const group = useGroup(id);
  useGroupLiveUpdates(id);
  const goBack = useGoBack('/');
  const [sheet, setSheet] = useState<'code' | 'leave' | 'archive' | 'delete' | null>(null);
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab = tabParam === 'members' || tabParam === 'balances' ? tabParam : 'expenses';
  const me = useUserId();

  return (
    <>
      <AppHeader
        title={group.data?.name ?? 'Group'}
        onBack={goBack}
        action={
          group.data ? (
            <PillAction icon="qrCode" onClick={() => setSheet('code')}>
              Share QR / ID
            </PillAction>
          ) : undefined
        }
      />
      <main className="flex min-h-[calc(100dvh-80px)] flex-col gap-4 px-4 pb-8">
        <QueryBoundary
          query={group}
          loadingLabel="Loading the group…"
          errorTitle="Couldn't load the group"
        >
          {(g) =>
            g ? (
              <>
                {g.status === 'archived' && (
                  <p className="rounded-control bg-track px-4 py-3 text-small text-muted">
                    This group is archived. Everything stays readable, but nothing new can be added
                    and the group code no longer works.
                    {g.members.find((m) => m.user_id === me)?.hidden_at &&
                      ' It is hidden from your list on Home.'}
                  </p>
                )}
                {g.status === 'active' && !g.join_enabled && (
                  <p className="rounded-control bg-track px-4 py-3 text-small text-muted">
                    Joining is paused. New people can't join until the creator turns it back on.
                  </p>
                )}
                <div
                  role="tablist"
                  aria-label="Group sections"
                  className="grid grid-cols-3 gap-1 rounded-control bg-track p-1"
                >
                  {(['expenses', 'balances', 'members'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="tab"
                      aria-selected={tab === t}
                      onClick={() =>
                        setParams(t === 'expenses' ? {} : { tab: t }, { replace: true })
                      }
                      className={cn(
                        'min-h-11 rounded-[10px] text-small font-medium',
                        tab === t ? 'bg-card text-primary shadow-card' : 'text-muted',
                      )}
                    >
                      {t === 'expenses'
                        ? 'Expenses'
                        : t === 'balances'
                          ? 'Balances'
                          : `Members (${g.members.length})`}
                    </button>
                  ))}
                </div>
                {tab === 'expenses' ? (
                  <ExpensesTab group={g} me={me} />
                ) : tab === 'balances' ? (
                  <BalancesTab group={g} me={me} />
                ) : (
                  <>
                    <MembersList group={g} />
                    <Button
                      fullWidth
                      variant="secondary"
                      icon="qrCode"
                      onClick={() => setSheet('code')}
                    >
                      Group code &amp; invite
                    </Button>
                    {g.status === 'active' &&
                      g.members.some((m) => m.user_id === me && m.role === 'creator') && (
                        <Button fullWidth variant="secondary" onClick={() => setSheet('archive')}>
                          Archive group
                        </Button>
                      )}
                    {g.status === 'archived' && <ArchivedActions group={g} me={me} />}
                    {g.status === 'archived' &&
                      g.members.some((m) => m.user_id === me && m.role === 'creator') && (
                        <Button fullWidth variant="danger" onClick={() => setSheet('delete')}>
                          Delete group
                        </Button>
                      )}
                    <button
                      type="button"
                      onClick={() => setSheet('leave')}
                      className="mx-auto mt-4 min-h-12 px-6 text-body font-semibold text-rejected"
                    >
                      Leave group
                    </button>
                  </>
                )}
                <GroupCodeSheet group={g} open={sheet === 'code'} onClose={() => setSheet(null)} />
                <ArchiveGroupSheet
                  group={g}
                  open={sheet === 'archive'}
                  onClose={() => setSheet(null)}
                />
                <LeaveGroupSheet
                  group={g}
                  open={sheet === 'leave'}
                  onClose={() => setSheet(null)}
                />
                <DeleteGroupSheet
                  group={g}
                  open={sheet === 'delete'}
                  onClose={() => setSheet(null)}
                />
              </>
            ) : (
              <GroupNotFound />
            )
          }
        </QueryBoundary>
      </main>
    </>
  );
}

/** Any member can hide an archived group from their own Home list, or show it again. */
function ArchivedActions({ group, me }: { group: Group; me: string }) {
  const hide = useSetGroupHidden(group.id);
  const hidden = !!group.members.find((m) => m.user_id === me)?.hidden_at;
  return (
    <>
      {hide.isError && <FormMessage>{describeError(hide.error)}</FormMessage>}
      <Button
        fullWidth
        variant="secondary"
        loading={hide.isPending}
        onClick={() => hide.mutate(!hidden)}
      >
        {hidden ? 'Show in my list' : 'Hide from my list'}
      </Button>
    </>
  );
}

function MembersList({ group }: { group: Group }) {
  const me = useUserId();
  const { format } = useDisplayName();
  return (
    <section aria-labelledby="members-heading">
      <h2 id="members-heading" className="mb-2 text-heading font-semibold">
        Members ({group.members.length})
      </h2>
      <ul className="overflow-hidden rounded-card border border-line bg-card shadow-card [&>*+*]:border-t [&>*+*]:border-line">
        {group.members.map((m) => {
          const real = m.profile?.full_name ?? 'Member';
          const isMe = m.user_id === me;
          const shown = format(m.user_id, real);
          const content = (
            <>
              <Avatar
                name={real}
                seed={m.user_id}
                size="sm"
                className="size-10 border-0 text-label font-semibold"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-heading font-medium">
                  {isMe ? `${real} (You)` : shown.main}
                </p>
                {!isMe && shown.secondary && (
                  <p className="truncate text-caption text-muted">{shown.secondary}</p>
                )}
                <p className="text-small text-muted">Joined {formatDate(m.joined_at)}</p>
              </div>
              {m.role === 'creator' && (
                <span className="shrink-0 rounded-full bg-primary-tint px-2 py-0.5 text-caption font-semibold text-primary">
                  Creator
                </span>
              )}
              {!isMe && <Icon name="chevronRight" size={18} className="shrink-0 text-muted" />}
            </>
          );
          return (
            <li key={m.user_id}>
              {isMe ? (
                <div className="flex min-h-14 items-center gap-3 px-4 py-3">{content}</div>
              ) : (
                <Link
                  to={`/people/${m.user_id}`}
                  className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-bg"
                >
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Figma "Group code" sheet. Pause joining and Regenerate code are for the creator only. */
function GroupCodeSheet({
  group,
  open,
  onClose,
}: {
  group: Group;
  open: boolean;
  onClose: () => void;
}) {
  const me = useUserId();
  const isCreator = group.members.some((m) => m.user_id === me && m.role === 'creator');
  const setEnabled = useSetJoinEnabled(group.id);
  const regenerate = useRegenerateJoinCode(group.id);
  const [confirmNew, setConfirmNew] = useState(false);

  function close() {
    setConfirmNew(false);
    setEnabled.reset();
    regenerate.reset();
    onClose();
  }

  if (confirmNew) {
    return (
      <Sheet
        open={open}
        onClose={close}
        title="Make a new code?"
        description="The current QR code and ID stop working straight away. Anyone who hasn't joined yet will need the new one."
      >
        {regenerate.isError && <FormMessage>{describeError(regenerate.error)}</FormMessage>}
        <Button
          fullWidth
          loading={regenerate.isPending}
          onClick={() => regenerate.mutate(undefined, { onSuccess: () => setConfirmNew(false) })}
        >
          Make new code
        </Button>
        <Button fullWidth variant="secondary" onClick={() => setConfirmNew(false)}>
          Cancel
        </Button>
      </Sheet>
    );
  }

  return (
    <Sheet open={open} onClose={close} title="Group code">
      <GroupCodeCard code={group.join_code} groupName={group.name} />
      <div className="mt-2">
        <ShareGroupButton code={group.join_code} groupName={group.name} />
      </div>
      {regenerate.isSuccess && (
        <FormMessage tone="success">New code made. The old one no longer works.</FormMessage>
      )}
      {isCreator && (
        <>
          <Switch
            className="mt-2"
            label="Pause joining"
            checked={!group.join_enabled}
            disabled={setEnabled.isPending}
            onChange={(paused) => setEnabled.mutate(!paused)}
            hint="Temporarily stop new people from joining"
          />
          {setEnabled.isError && <FormMessage>{describeError(setEnabled.error)}</FormMessage>}
          <button
            type="button"
            onClick={() => setConfirmNew(true)}
            className="mx-auto min-h-12 px-6 text-body font-semibold text-rejected"
          >
            Regenerate code
          </button>
        </>
      )}
    </Sheet>
  );
}

function LeaveGroupSheet({
  group,
  open,
  onClose,
}: {
  group: Group;
  open: boolean;
  onClose: () => void;
}) {
  const me = useUserId();
  const navigate = useNavigate();
  const leave = useLeaveGroup(group.id);
  const isCreator = group.members.some((m) => m.user_id === me && m.role === 'creator');
  const others = group.members.filter((m) => m.user_id !== me);
  const heir = isCreator ? others[0]?.profile?.full_name : undefined;

  return (
    <Sheet
      open={open}
      onClose={() => {
        leave.reset();
        onClose();
      }}
      title={`Leave ${group.name}?`}
      description={
        heir
          ? `You'll stop seeing this group. ${heir} becomes the group creator. You can leave only when you owe nobody and nobody owes you here. You can join again later with the group code.`
          : "You'll stop seeing this group. You can leave only when you owe nobody and nobody owes you here. You can join again later with the group code."
      }
    >
      {leave.isError && <FormMessage>{describeError(leave.error)}</FormMessage>}
      <Button
        fullWidth
        className="bg-rejected text-white hover:bg-rejected/90"
        loading={leave.isPending}
        onClick={() =>
          leave.mutate(undefined, { onSuccess: () => void navigate('/', { replace: true }) })
        }
      >
        Leave group
      </Button>
      <Button fullWidth variant="secondary" onClick={onClose}>
        Stay
      </Button>
    </Sheet>
  );
}
