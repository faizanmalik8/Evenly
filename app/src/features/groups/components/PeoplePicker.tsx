import { useMemo, useState } from 'react';
import { Avatar, Button } from '@/components/ui';
import { buildPeopleSections, displayName, searchPeople } from '@/features/people/people';
import type { Person } from '@/features/people/types';
import { cn } from '@/lib/cn';
import { directAddReason, MAX_DIRECT_ADD_PER_ACTION, splitAddResults } from '../directAdd';
import type { AddMemberResult, DirectAddStatus, GroupMember } from '../types';

type PeoplePickerProps = {
  people: readonly Person[];
  statuses: ReadonlyMap<string, DirectAddStatus | string>;
  selected: ReadonlySet<string>;
  onToggle: (personId: string) => void;
  hideAlreadyMember?: boolean;
  disabled?: boolean;
  me?: string;
};

/**
 * Reusable People picker for Create group and Members tab ("Add people").
 * Reuses buildPeopleSections(), searchPeople() and displayName() from features/people.
 */
export function PeoplePicker({
  people,
  statuses,
  selected,
  onToggle,
  hideAlreadyMember = false,
  disabled = false,
  me,
}: PeoplePickerProps) {
  const [query, setQuery] = useState('');

  const visiblePeople = useMemo(() => {
    if (!hideAlreadyMember) return people;
    return people.filter((p) => statuses.get(p.person_id) !== 'already_member');
  }, [people, statuses, hideAlreadyMember]);

  const sections = useMemo(() => buildPeopleSections(visiblePeople), [visiblePeople]);
  const trimmed = query.trim();
  const matches = useMemo(
    () => (trimmed ? searchPeople(visiblePeople, trimmed) : []),
    [visiblePeople, trimmed],
  );

  const selectedPeople = useMemo(
    () => visiblePeople.filter((p) => selected.has(p.person_id)),
    [visiblePeople, selected],
  );

  const atMax = selected.size >= MAX_DIRECT_ADD_PER_ACTION;

  function renderRow(p: Person) {
    const status = statuses.get(p.person_id) ?? (p.shares_group ? 'ok' : 'no_shared_group');
    const reason = directAddReason(status);
    const isChecked = selected.has(p.person_id);
    const rowDisabled = disabled || status !== 'ok' || (!isChecked && atMax);
    const shown = displayName(p.person_id, p.full_name, visiblePeople, me, sections.sameNames);

    return (
      <li key={p.person_id}>
        <label
          className={cn(
            'flex min-h-14 items-center gap-3 px-4 py-3',
            rowDisabled ? 'cursor-not-allowed opacity-65' : 'cursor-pointer hover:bg-bg',
          )}
        >
          <input
            type="checkbox"
            checked={isChecked}
            disabled={rowDisabled}
            onChange={() => onToggle(p.person_id)}
            aria-label={shown.main}
            className="size-5 shrink-0 accent-primary"
          />
          <Avatar
            name={p.full_name}
            seed={p.person_id}
            size="sm"
            className="size-10 shrink-0 border-0 text-label font-semibold"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-heading font-medium">{shown.main}</p>
            {shown.secondary && (
              <p className="truncate text-caption text-muted">{shown.secondary}</p>
            )}
            {reason && <p className="mt-0.5 text-caption text-muted">{reason}</p>}
          </div>
        </label>
      </li>
    );
  }

  function renderSection(title: string, list: readonly Person[]) {
    if (list.length === 0) return null;
    return (
      <section className="flex flex-col gap-1.5">
        <h3 className="text-caption font-semibold tracking-wide text-muted uppercase">{title}</h3>
        <ul className="overflow-hidden rounded-card border border-line bg-card shadow-card [&>*+*]:border-t [&>*+*]:border-line">
          {list.map(renderRow)}
        </ul>
      </section>
    );
  }

  if (visiblePeople.length === 0) {
    return (
      <p className="rounded-control bg-track px-4 py-3 text-small text-muted">
        {hideAlreadyMember
          ? 'Everyone in your People list is already in this group. Share the QR code or ID to invite others.'
          : 'No people in your list yet. You can create the group now and share the QR code or ID.'}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {selectedPeople.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-small font-medium text-ink">
            {selectedPeople.length} selected
            {atMax ? ` (limit of ${MAX_DIRECT_ADD_PER_ACTION})` : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            {selectedPeople.map((p) => {
              const shown = displayName(
                p.person_id,
                p.full_name,
                visiblePeople,
                me,
                sections.sameNames,
              );
              return (
                <button
                  key={p.person_id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onToggle(p.person_id)}
                  aria-label={`Remove ${shown.main}`}
                  className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-primary/30 bg-primary-tint px-3 py-1.5 text-small font-medium text-primary"
                >
                  <span className="truncate">{shown.main}</span>
                  <span aria-hidden="true" className="shrink-0 text-caption font-bold">
                    ×
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="relative">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
          placeholder="Search people by name or phone"
          aria-label="Search people"
          disabled={disabled}
          className="h-11 w-full rounded-control border border-line bg-card px-3.5 text-body text-ink placeholder:text-muted focus:border-primary focus:outline-none"
        />
      </div>

      {trimmed ? (
        matches.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-card border border-line bg-card px-4 py-6 text-center">
            <p className="text-body text-muted">No one found</p>
            <Button type="button" variant="secondary" onClick={() => setQuery('')}>
              Clear search
            </Button>
          </div>
        ) : (
          <ul className="overflow-hidden rounded-card border border-line bg-card shadow-card [&>*+*]:border-t [&>*+*]:border-line">
            {matches.map(renderRow)}
          </ul>
        )
      ) : (
        <div className="flex flex-col gap-4">
          {renderSection('Favourites', sections.favourites)}
          {renderSection('Recent', sections.recent)}
          {sections.showAll && renderSection('All people', sections.all)}
        </div>
      )}
    </div>
  );
}

/**
 * Shared summary of direct-add results. Shows both who was added and who could not be added
 * with their exact plain-English reason (never hides failures behind a generic "Success").
 */
export function AddResultsSummary({
  results,
  people,
  members = [],
  me,
}: {
  results: readonly AddMemberResult[];
  people: readonly Person[];
  members?: readonly GroupMember[];
  me?: string;
}) {
  if (results.length === 0) return null;
  const { added, notAdded } = splitAddResults(results);
  const sameNames = buildPeopleSections(people).sameNames;

  function nameFor(personId: string): { main: string; secondary: string | null } {
    const memberReal = members.find((m) => m.user_id === personId)?.profile?.full_name;
    const personReal = people.find((p) => p.person_id === personId)?.full_name;
    const shown = displayName(
      personId,
      memberReal ?? personReal ?? 'Member',
      people,
      me,
      sameNames,
    );
    return { main: shown.main, secondary: shown.secondary };
  }

  return (
    <div className="flex flex-col gap-3 text-left">
      {added.length > 0 && (
        <div className="rounded-card border border-line bg-card p-4">
          <p className="text-settled text-small font-semibold">Added ({added.length})</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {added.map((r) => {
              const n = nameFor(r.person_id);
              return (
                <li key={r.person_id} className="min-w-0 text-body text-ink">
                  <span className="truncate font-medium">{n.main}</span>
                  {n.secondary && (
                    <span className="ml-1.5 text-caption text-muted">({n.secondary})</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {notAdded.length > 0 && (
        <div className="rounded-card border border-rejected/30 bg-card p-4">
          <p className="text-small font-semibold text-rejected">
            Couldn&apos;t add ({notAdded.length})
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {notAdded.map((r) => {
              const n = nameFor(r.person_id);
              return (
                <li key={r.person_id} className="min-w-0">
                  <p className="truncate text-body font-medium text-ink">
                    {n.main}
                    {n.secondary && (
                      <span className="ml-1.5 text-caption font-normal text-muted">
                        ({n.secondary})
                      </span>
                    )}
                  </p>
                  <p className="text-caption text-muted">{directAddReason(r.status)}</p>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
