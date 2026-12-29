import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ExpensesTab } from '@/features/expenses/components/ExpensesTab';
import { ArchiveGroupSheet } from '@/features/payments/components/ArchiveGroupSheet';
import { BalancesTab } from '@/features/payments/components/BalancesTab';
import { useDisplayName, useMyPeople } from '@/features/people/hooks';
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
import { AddedBanner } from './AddedBanner';
import { DeleteGroupSheet } from './DeleteGroupSheet';
import {
  useAddGroupMembers,
  useGroup,
  useGroupLiveUpdates,
  useLeaveGroup,
  usePeopleICanAdd,
  useRegenerateJoinCode,
  useRemoveGroupMember,
  useSetGroupHidden,
  useSetJoinEnabled,
} from '../hooks';
import type { AddMemberResult, DirectAddStatus, Group, GroupMember } from '../types';
import { GroupCodeCard } from './GroupCodeCard';
import { GroupNotFound } from './GroupReadyPage';
import { AddResultsSummary, PeoplePicker } from './PeoplePicker';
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
  const [sheet, setSheet] = useState<'code' | 'leave' | 'archive' | 'delete' | 'addPeople' | null>(
    null,
  );
  const [removing, setRemoving] = useState<GroupMember | null>(null);
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const tabParam = params.get('tab');
  const tab = tabParam === 'members' || tabParam === 'balances' ? tabParam : 'expenses';
  const me = useUserId();
  const [billAdded, setBillAdded] = useState(() =>
    Boolean((location.state as { billAdded?: boolean } | null)?.billAdded),
  );

  useEffect(() => {
    const st = location.state as { billAdded?: boolean } | null;
    if (!st?.billAdded) return;
    // Clear from navigation state so refreshing or returning never shows it again.
    void navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location.state, location.pathname, location.search, navigate]);

  useEffect(() => {
    if (!billAdded) return;
    const timer = window.setTimeout(() => setBillAdded(false), 4000);
    return () => window.clearTimeout(timer);
  }, [billAdded]);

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
        {billAdded && (
          <div role="status" aria-live="polite">
            <FormMessage tone="success">Bill added</FormMessage>
          </div>
        )}
        <QueryBoundary
          query={group}
          loadingLabel="Loading the group…"
          errorTitle="Couldn't load the group"
        >
          {(g) =>
            g ? (
              <>
                <AddedBanner group={g} me={me} />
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
                    <MembersList group={g} onRemove={(m) => setRemoving(m)} />
                    {g.status === 'active' && (
                      <div className="flex flex-col gap-1.5">
                        <Button
                          fullWidth
                          variant="primary"
                          icon="add"
                          disabled={
                            !g.join_enabled &&
                            !g.members.some((m) => m.user_id === me && m.role === 'creator')
                          }
                          onClick={() => setSheet('addPeople')}
                        >
                          Add people
                        </Button>
                        {!g.join_enabled &&
                          !g.members.some((m) => m.user_id === me && m.role === 'creator') && (
                            <p className="text-caption text-muted">
                              Joining is paused. Only the creator can add people.
                            </p>
                          )}
                      </div>
                    )}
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
                <AddPeopleSheet
                  group={g}
                  open={sheet === 'addPeople'}
                  onClose={() => setSheet(null)}
                />
                <RemoveMemberSheet group={g} member={removing} onClose={() => setRemoving(null)} />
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

function MembersList({
  group,
  onRemove,
}: {
  group: Group;
  onRemove: (member: GroupMember) => void;
}) {
  const me = useUserId();
  const { format } = useDisplayName();
  const isCreator = group.members.some((m) => m.user_id === me && m.role === 'creator');

  function addedByLabel(adderId: string | null | undefined): string | null {
    if (!adderId) return null;
    if (adderId === me) return 'Added by you';
    const adder = group.everyone.find((x) => x.user_id === adderId);
    const shown = format(adderId, adder?.profile?.full_name ?? 'a member');
    return `Added by ${shown.main}`;
  }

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
          const addedLine = addedByLabel(m.added_by);
          const content = (
            <>
              <Avatar
                name={real}
                seed={m.user_id}
                size="sm"
                className="size-10 shrink-0 border-0 text-label font-semibold"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-heading font-medium">
                  {isMe ? `${real} (You)` : shown.main}
                </p>
                {!isMe && shown.secondary && (
                  <p className="truncate text-caption text-muted">{shown.secondary}</p>
                )}
                <p className="truncate text-small text-muted">
                  {addedLine ? `${addedLine} · ` : ''}Joined {formatDate(m.joined_at)}
                </p>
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
            <li key={m.user_id} className="flex items-center">
              {isMe ? (
                <div className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-3">
                  {content}
                </div>
              ) : (
                <Link
                  to={`/people/${m.user_id}`}
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:bg-bg"
                >
                  {content}
                </Link>
              )}
              {isCreator && group.status === 'active' && !isMe && (
                <button
                  type="button"
                  onClick={() => onRemove(m)}
                  aria-label={`Remove ${shown.main}`}
                  className="mr-2 min-h-11 shrink-0 rounded-control px-3 text-small font-semibold text-rejected hover:bg-bg"
                >
                  Remove
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AddPeopleSheet({
  group,
  open,
  onClose,
}: {
  group: Group;
  open: boolean;
  onClose: () => void;
}) {
  const me = useUserId();
  const peopleQuery = useMyPeople();
  const canAddQuery = usePeopleICanAdd(group.id, open);
  const addMembers = useAddGroupMembers(group.id);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [results, setResults] = useState<AddMemberResult[] | null>(null);

  const statuses = useMemo(() => {
    const map = new Map<string, DirectAddStatus | string>();
    for (const row of canAddQuery.data ?? []) {
      map.set(row.person_id, row.status);
    }
    return map;
  }, [canAddQuery.data]);

  function togglePerson(personId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(personId)) next.delete(personId);
      else next.add(personId);
      return next;
    });
  }

  function close() {
    setSelected(new Set());
    setResults(null);
    addMembers.reset();
    onClose();
  }

  async function submit() {
    const ids = [...selected];
    if (ids.length === 0) return;
    try {
      const res = await addMembers.mutateAsync(ids);
      setResults(res);
      setSelected(new Set());
    } catch {
      // shown from addMembers.isError
    }
  }

  return (
    <Sheet open={open} onClose={close} title="Add people">
      {results ? (
        <div className="flex flex-col gap-4">
          <AddResultsSummary
            results={results}
            people={peopleQuery.data ?? []}
            members={group.everyone}
            me={me}
          />
          <Button fullWidth onClick={close}>
            Done
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {peopleQuery.isPending || canAddQuery.isPending ? (
            <p className="rounded-control bg-track px-4 py-3 text-small text-muted">
              Loading your People list…
            </p>
          ) : peopleQuery.isError || canAddQuery.isError ? (
            <div className="flex flex-col gap-3">
              <FormMessage>{describeError(canAddQuery.error ?? peopleQuery.error)}</FormMessage>
              <Button
                variant="secondary"
                fullWidth
                onClick={() => {
                  void peopleQuery.refetch();
                  void canAddQuery.refetch();
                }}
              >
                Try again
              </Button>
            </div>
          ) : (
            <>
              <div className="max-h-[55dvh] overflow-y-auto pr-0.5">
                <PeoplePicker
                  people={peopleQuery.data ?? []}
                  statuses={statuses}
                  selected={selected}
                  onToggle={togglePerson}
                  hideAlreadyMember
                  disabled={addMembers.isPending}
                  me={me}
                />
              </div>
              {addMembers.isError && <FormMessage>{describeError(addMembers.error)}</FormMessage>}
              <Button
                fullWidth
                loading={addMembers.isPending}
                disabled={selected.size === 0 || addMembers.isPending}
                onClick={() => void submit()}
              >
                {selected.size > 0 ? `Add ${selected.size} to group` : 'Select people to add'}
              </Button>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}

function RemoveMemberSheet({
  group,
  member,
  onClose,
}: {
  group: Group;
  member: GroupMember | null;
  onClose: () => void;
}) {
  const remove = useRemoveGroupMember(group.id);
  const { format } = useDisplayName();
  const real = member?.profile?.full_name ?? 'this member';
  const shown = member ? format(member.user_id, real) : null;
  const label = shown?.secondary ? `${shown.main} (${shown.secondary})` : (shown?.main ?? real);

  function close() {
    remove.reset();
    onClose();
  }

  return (
    <Sheet
      open={Boolean(member)}
      onClose={close}
      title={`Remove ${label}?`}
      description="They can be removed only when their balance in this group is zero and nothing is waiting. They can rejoin with the current QR code or ID, unless you make a new code."
    >
      {remove.isError && <FormMessage>{describeError(remove.error)}</FormMessage>}
      <Button
        fullWidth
        variant="danger"
        loading={remove.isPending}
        disabled={remove.isPending}
        onClick={() => {
          if (!member) return;
          remove.mutate(member.user_id, { onSuccess: close });
        }}
      >
        Remove from group
      </Button>
      <Button fullWidth variant="secondary" disabled={remove.isPending} onClick={close}>
        Cancel
      </Button>
    </Sheet>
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
