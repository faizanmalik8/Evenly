import { useMemo, useState } from 'react';
import { Avatar, Button, Icon, Input, Sheet } from '@/components/ui';
import { cn } from '@/lib/cn';
import { sharedBySummary, type Draft } from '../draft';
import type { WizardMember } from './PaidBySheet';
import { ListCard, PersonCheckRow } from './parts';

const MAX_INLINE_FACES = 10;
const VISIBLE_WITH_MORE = 9;

type SharedBySectionProps = {
  draft: Draft;
  members: readonly WizardMember[];
  me: string;
  error?: string;
  onToggleMember: (userId: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  onOpenMore: () => void;
  moreButtonRef?: React.RefObject<HTMLButtonElement>;
};

/**
 * Shared by face grid (5 in a row, Avatar + name below).
 * - Selected: coloured ring + tick icon. Not selected: faded + dashed ring + no tick.
 * - > 10 members: shows 9 faces + "+N more" opening SharedBySheet.
 * - Live summary line under the faces using computeSplit().
 */
export function SharedBySection({
  draft,
  members,
  me,
  error,
  onToggleMember,
  onSelectAll,
  onClearAll,
  onOpenMore,
  moreButtonRef,
}: SharedBySectionProps) {
  const allSelected = members.length > 0 && draft.participants.length === members.length;
  const hasMore = members.length > MAX_INLINE_FACES;
  const visible = hasMore ? members.slice(0, VISIBLE_WITH_MORE) : members;
  const hiddenCount = members.length - VISIBLE_WITH_MORE;
  const summary = sharedBySummary(draft, members.length);

  return (
    <section aria-labelledby="shared-by-heading" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="shared-by-heading" className="text-label font-semibold text-ink">
          Shared by
        </h2>
        <button
          type="button"
          onClick={allSelected ? onClearAll : onSelectAll}
          className="min-h-11 px-2 text-small font-semibold text-primary"
        >
          {allSelected ? 'Clear all' : 'Select all'}
        </button>
      </div>

      <div className="grid grid-cols-5 gap-x-1.5 gap-y-2.5">
        {visible.map((m) => {
          const selected = draft.participants.includes(m.id);
          const label = m.id === me ? 'You' : m.name;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={selected}
              aria-label={m.realName}
              onClick={() => onToggleMember(m.id)}
              className="flex min-h-11 min-w-0 flex-col items-center gap-1 rounded-control py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="relative inline-flex">
                <span
                  className={cn(
                    'rounded-full p-0.5 transition-opacity',
                    selected
                      ? 'ring-2 ring-primary'
                      : 'border-2 border-dashed border-muted/70 opacity-45',
                  )}
                >
                  <Avatar
                    name={m.realName}
                    seed={m.id}
                    size="sm"
                    className="size-10 border-0 text-label font-semibold"
                  />
                </span>
                {selected && (
                  <span
                    aria-hidden="true"
                    className="absolute -right-0.5 -bottom-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-white ring-2 ring-bg"
                  >
                    <Icon name="check" size={10} />
                  </span>
                )}
              </span>
              <span
                className={cn(
                  'w-full truncate text-center text-[11px] leading-tight font-medium',
                  selected ? 'text-ink' : 'text-muted',
                )}
              >
                {label}
              </span>
              {m.left && (
                <span className="w-full truncate text-center text-[10px] leading-tight text-muted">
                  Left
                </span>
              )}
            </button>
          );
        })}

        {hasMore && (
          <button
            ref={moreButtonRef}
            type="button"
            onClick={onOpenMore}
            className="flex min-h-11 min-w-0 flex-col items-center gap-1 rounded-control py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className="flex size-11 items-center justify-center rounded-full border border-line bg-card text-small font-semibold text-primary shadow-card">
              +{hiddenCount}
            </span>
            <span className="w-full truncate text-center text-[11px] leading-tight font-medium text-primary">
              +{hiddenCount} more
            </span>
          </button>
        )}
      </div>

      <p role="status" className="text-small text-muted">
        {summary}
      </p>
      {error && (
        <p role="alert" className="text-small font-medium text-rejected">
          {error}
        </p>
      )}
    </section>
  );
}

type SharedBySheetProps = {
  open: boolean;
  onClose: () => void;
  onApply: (participants: string[]) => void;
  participants: readonly string[];
  members: readonly WizardMember[];
  me: string;
};

/**
 * Full-list sheet when a group has > 10 members: search, Select all, Clear all, Done.
 * X, Escape, backdrop tap, or phone Back cancels all changes.
 */
export function SharedBySheet(props: SharedBySheetProps) {
  if (!props.open) return null;
  return <SharedBySheetContent {...props} />;
}

function SharedBySheetContent({
  open,
  onClose,
  onApply,
  participants,
  members,
  me,
}: SharedBySheetProps) {
  const [working, setWorking] = useState<string[]>(() => [...participants]);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) => m.name.toLowerCase().includes(q) || m.realName.toLowerCase().includes(q),
    );
  }, [members, query]);

  function toggle(id: string) {
    setWorking((prev) => {
      const has = prev.includes(id);
      return members.map((m) => m.id).filter((u) => (u === id ? !has : prev.includes(u)));
    });
  }

  const header = (
    <div className="flex flex-col gap-2">
      <Input
        label="Search members"
        placeholder="Search by name"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-small text-muted">
          {working.length} of {members.length} selected
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setWorking(members.map((m) => m.id))}
            className="min-h-11 px-2 text-small font-semibold text-primary"
          >
            Select all
          </button>
          <button
            type="button"
            onClick={() => setWorking([])}
            className="min-h-11 px-2 text-small font-semibold text-muted"
          >
            Clear all
          </button>
        </div>
      </div>
    </div>
  );

  const footer = (
    <Button fullWidth onClick={() => onApply(working)}>
      Done
    </Button>
  );

  return (
    <Sheet open={open} onClose={onClose} title="Shared by" header={header} footer={footer}>
      {filtered.length === 0 ? (
        <p className="py-4 text-center text-small text-muted">No matching members</p>
      ) : (
        <ListCard>
          {filtered.map((m) => (
            <PersonCheckRow
              key={m.id}
              userId={m.id}
              name={m.left ? `${m.name} · Left the group` : m.name}
              isMe={m.id === me}
              checked={working.includes(m.id)}
              onToggle={() => toggle(m.id)}
              checkboxSide="end"
            />
          ))}
        </ListCard>
      )}
    </Sheet>
  );
}
