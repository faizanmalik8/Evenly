import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AppHeader,
  Button,
  EmptyState,
  FormMessage,
  Icon,
  Input,
  ListGroup,
  QueryBoundary,
} from '@/components/ui';
import { useMyGroups } from '@/features/groups/hooks';
import { PersonAvatar } from '@/features/payments/components/parts';
import { PersonStatusBadge } from '@/features/payments/components/PersonStatusBadge';
import { useMyOverview } from '@/features/payments/hooks';
import {
  allPersonTotals,
  personNameFrom,
  type PersonStatus,
} from '@/features/payments/settlements';
import { useUserId } from '@/features/profile/hooks';
import { describeError } from '@/lib/queryClient';
import { useMyPeople, useToggleFavorite } from '../hooks';
import {
  buildPeopleSections,
  displayName,
  searchPeople,
  wouldRemoveUnsavedPerson,
} from '../people';
import type { Person } from '../types';
import { RemovePersonSheet } from './RemovePersonSheet';
import { StarButton } from './StarButton';

const SETTLED_STATUS: PersonStatus = { kind: 'settled', amount: 0 };

/**
 * People bottom tab (/people): Favourites, Recent (top 5 excluding favourites), and All people,
 * with live search and each person's live total balance.
 */
export default function PeoplePage() {
  const me = useUserId();
  const peopleQuery = useMyPeople();
  const groupsQuery = useMyGroups();
  const overview = useMyOverview();
  const toggleFav = useToggleFavorite();
  const [query, setQuery] = useState('');
  const [favError, setFavError] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<Person | null>(null);

  const balancesHaveData =
    groupsQuery.data !== undefined &&
    overview.balances.data !== undefined &&
    overview.waiting.data !== undefined &&
    overview.settlements.data !== undefined;
  const balancesFailed =
    !balancesHaveData &&
    (groupsQuery.isError ||
      overview.balances.isError ||
      overview.waiting.isError ||
      overview.settlements.isError);

  const retryBalances = () => {
    void groupsQuery.refetch();
    void overview.balances.refetch();
    void overview.waiting.refetch();
    void overview.settlements.refetch();
  };

  const { statusByPerson, extraOpenPeople } = useMemo(() => {
    if (
      !balancesHaveData ||
      !groupsQuery.data ||
      !overview.balances.data ||
      !overview.waiting.data ||
      !overview.settlements.data
    ) {
      return {
        statusByPerson: null as Map<string, PersonStatus> | null,
        extraOpenPeople: [] as Person[],
      };
    }
    const groups = groupsQuery.data;
    const pairs = overview.balances.data;
    const waiting = overview.waiting.data;
    const settlements = overview.settlements.data;
    const totals = allPersonTotals(pairs, groups, settlements, waiting, me);
    const map = new Map<string, PersonStatus>();
    for (const p of totals.open) map.set(p.userId, p.status);
    for (const p of totals.settled) map.set(p.userId, p.status);

    // Guarantee that everyone counted in Home's "View all {n} balances" is findable here.
    const knownIds = new Set((peopleQuery.data ?? []).map((p) => p.person_id));
    const extras: Person[] = [];
    for (const p of totals.open) {
      if (!knownIds.has(p.userId)) {
        extras.push({
          person_id: p.userId,
          full_name: personNameFrom(groups, settlements, me, p.userId),
          phone: null,
          is_favorite: false,
          nickname: null,
          last_together_at: null,
          shares_group: true,
        });
      }
    }
    return { statusByPerson: map, extraOpenPeople: extras };
  }, [
    balancesHaveData,
    groupsQuery.data,
    overview.balances.data,
    overview.waiting.data,
    overview.settlements.data,
    me,
    peopleQuery.data,
  ]);

  function handleStar(p: Person) {
    setFavError(null);
    const next = !p.is_favorite;
    if (!next && wouldRemoveUnsavedPerson(p, { favorite: false })) {
      setPendingRemove(p);
      return;
    }
    toggleFav.mutate(
      { personId: p.person_id, on: next },
      { onError: (err) => setFavError(describeError(err)) },
    );
  }

  function confirmRemove() {
    if (!pendingRemove) return;
    const target = pendingRemove;
    setPendingRemove(null);
    toggleFav.mutate(
      { personId: target.person_id, on: false },
      { onError: (err) => setFavError(describeError(err)) },
    );
  }

  function statusFor(personId: string): PersonStatus | null {
    if (!statusByPerson) return null;
    return statusByPerson.get(personId) ?? SETTLED_STATUS;
  }

  return (
    <>
      <AppHeader title="People" />
      <main className="flex min-h-[calc(100dvh-80px)] flex-col gap-5 px-4 pb-8">
        <QueryBoundary
          query={peopleQuery}
          loadingLabel="Loading people…"
          errorTitle="Couldn't load your people"
          isEmpty={(list) => list.length === 0 && extraOpenPeople.length === 0}
          empty={
            <EmptyState
              icon="group"
              title="No people yet"
              description="No people yet. Create or join a group, and its members will appear here."
              actions={
                <div className="flex w-full flex-col gap-3">
                  <Link
                    to="/groups/new"
                    className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-control bg-primary px-4 text-button font-semibold text-white hover:bg-[#0d6b64]"
                  >
                    <Icon name="add" size={20} />
                    Create group
                  </Link>
                  <Link
                    to="/join"
                    className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-control bg-accent px-4 text-button font-semibold text-ink hover:bg-[#ea6a10]"
                  >
                    <Icon name="qrScanner" size={20} />
                    Join group
                  </Link>
                </div>
              }
            />
          }
        >
          {(rawPeople) => {
            const people =
              extraOpenPeople.length > 0 ? [...rawPeople, ...extraOpenPeople] : rawPeople;
            const searching = query.trim().length > 0;
            const sections = buildPeopleSections(people);
            const matches = searching ? searchPeople(people, query) : [];

            return (
              <>
                <div className="flex items-end gap-2">
                  <Input
                    label="Search people"
                    placeholder="Search by name, nickname or phone"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {searching && (
                    <Button variant="secondary" onClick={() => setQuery('')}>
                      Clear
                    </Button>
                  )}
                </div>

                {favError && <FormMessage>{favError}</FormMessage>}
                {balancesFailed && (
                  <div className="flex items-center justify-between gap-3 rounded-control bg-track px-3.5 py-2 text-small text-muted">
                    <span>Couldn&apos;t load balances</span>
                    <button
                      type="button"
                      onClick={retryBalances}
                      className="min-h-11 shrink-0 px-2 font-semibold text-primary"
                    >
                      Try again
                    </button>
                  </div>
                )}

                {searching ? (
                  matches.length === 0 ? (
                    <EmptyState
                      icon="group"
                      title="No one found"
                      description="Try a different name, nickname or phone number."
                      actions={
                        <Button variant="secondary" onClick={() => setQuery('')}>
                          Clear search
                        </Button>
                      }
                    />
                  ) : (
                    <section aria-label="Search results">
                      <ListGroup>
                        {matches.map((p) => (
                          <PersonRow
                            key={p.person_id}
                            person={p}
                            allPeople={people}
                            sameNames={sections.sameNames}
                            status={statusFor(p.person_id)}
                            onToggleStar={() => handleStar(p)}
                          />
                        ))}
                      </ListGroup>
                    </section>
                  )
                ) : (
                  <>
                    {sections.favourites.length > 0 && (
                      <PeopleSection
                        id="favourites-heading"
                        title="Favourites"
                        list={sections.favourites}
                        allPeople={people}
                        sameNames={sections.sameNames}
                        statusFor={statusFor}
                        onToggleStar={handleStar}
                      />
                    )}
                    {sections.recent.length > 0 && (
                      <PeopleSection
                        id="recent-heading"
                        title="Recent"
                        list={sections.recent}
                        allPeople={people}
                        sameNames={sections.sameNames}
                        statusFor={statusFor}
                        onToggleStar={handleStar}
                      />
                    )}
                    {sections.showAll && sections.all.length > 0 && (
                      <PeopleSection
                        id="all-people-heading"
                        title="All people"
                        list={sections.all}
                        allPeople={people}
                        sameNames={sections.sameNames}
                        statusFor={statusFor}
                        onToggleStar={handleStar}
                      />
                    )}
                  </>
                )}
              </>
            );
          }}
        </QueryBoundary>

        {pendingRemove && (
          <RemovePersonSheet
            open
            personName={pendingRemove.full_name}
            loading={toggleFav.isPending}
            onConfirm={confirmRemove}
            onClose={() => setPendingRemove(null)}
          />
        )}
      </main>
    </>
  );
}

function PeopleSection({
  id,
  title,
  list,
  allPeople,
  sameNames,
  statusFor,
  onToggleStar,
}: {
  id: string;
  title: string;
  list: Person[];
  allPeople: Person[];
  sameNames: ReadonlySet<string>;
  statusFor: (personId: string) => PersonStatus | null;
  onToggleStar: (p: Person) => void;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="text-heading font-semibold">
        {title}
      </h2>
      <ListGroup>
        {list.map((p) => (
          <PersonRow
            key={p.person_id}
            person={p}
            allPeople={allPeople}
            sameNames={sameNames}
            status={statusFor(p.person_id)}
            onToggleStar={() => onToggleStar(p)}
          />
        ))}
      </ListGroup>
    </section>
  );
}

function PersonRow({
  person: p,
  allPeople,
  sameNames,
  status,
  onToggleStar,
}: {
  person: Person;
  allPeople: Person[];
  sameNames: ReadonlySet<string>;
  status: PersonStatus | null;
  onToggleStar: () => void;
}) {
  const shown = displayName(p.person_id, p.full_name, allPeople, undefined, sameNames);
  return (
    <div className="flex items-center gap-1 pr-2">
      <Link
        to={`/people/${p.person_id}`}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-3 hover:bg-bg"
      >
        <PersonAvatar id={p.person_id} name={shown.realName} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-heading font-medium">{shown.main}</p>
          {shown.secondary && <p className="truncate text-caption text-muted">{shown.secondary}</p>}
          {status && (
            <div className="mt-1">
              <PersonStatusBadge status={status} className="inline-block" />
            </div>
          )}
        </div>
      </Link>
      <StarButton name={shown.main} isFavorite={p.is_favorite} onToggle={onToggleStar} />
    </div>
  );
}
