import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useBlocker, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  Card,
  ChoiceChips,
  FormMessage,
  Icon,
  IconButton,
  Input,
  QueryBoundary,
  Sheet,
} from '@/components/ui';
import { GroupNotFound } from '@/features/groups/components/GroupReadyPage';
import { useGroup } from '@/features/groups/hooks';
import type { Group } from '@/features/groups/types';
import { useDisplayName } from '@/features/people/hooks';
import { useUserId } from '@/features/profile/hooks';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/dates';
import { formatRs, parseRupees } from '@/lib/money';
import { describeError } from '@/lib/queryClient';
import { computeSplit, formatExact, type SplitMode } from '@/lib/split';
import { useGoBack } from '@/lib/useGoBack';
import {
  extrasOf,
  firstErrorField,
  hasSavedExtras,
  isDraftDirty,
  memberHasSpecificData,
  newDraft,
  paidByLabel,
  payerAmounts,
  subtotalOf,
  todayLocal,
  toNewExpense,
  toSplitInput,
  totalOf,
  validateDraft,
  type Draft,
  type DraftErrors,
  type DraftField,
  type DraftItem,
} from '../draft';
import { useCreateExpense, useMyCategories } from '../hooks';
import { AddCategorySheet } from './AddCategorySheet';
import { PaidBySheet, type WizardMember } from './PaidBySheet';
import { CategoryIcon, InfoNote, ListCard, SmallAmountInput } from './parts';
import { SharedBySection, SharedBySheet } from './SharedBySection';

type WizardNavState = {
  wizardStep?: 'review';
  wizardSheet?: 'paidBy' | 'sharedBy';
} | null;

type FinishSave = (to: string, state?: unknown) => void;

export default function AddExpensePage() {
  const { id: groupId = '' } = useParams();
  const group = useGroup(groupId);
  const me = useUserId();

  return (
    <QueryBoundary
      query={group}
      loadingLabel="Loading the group…"
      errorTitle="Couldn't load the group"
    >
      {(g) => (g && me ? <AddWizard group={g} me={me} /> : <GroupNotFound />)}
    </QueryBoundary>
  );
}

function AddWizard({ group, me }: { group: Group; me: string }) {
  const create = useCreateExpense(group.id);
  return (
    <ExpenseWizard
      group={group}
      me={me}
      saveLabel="Save expense"
      cancelLabel="Cancel adding expense"
      saving={create.isPending}
      saveError={create.isError ? create.error : null}
      onDraftChange={create.reset}
      onSave={(draft, finish) =>
        create.mutate(toNewExpense(draft, group.id), {
          onSuccess: () => finish(`/groups/${group.id}`, { billAdded: true }),
        })
      }
    />
  );
}

type WizardProps = {
  group: Group;
  me: string;
  /** Start from an existing bill (editing). */
  initial?: Draft;
  isEditing?: boolean;
  saveLabel: string;
  cancelLabel: string;
  saving: boolean;
  saveError: unknown;
  onSave: (draft: Draft, finish: FinishSave) => void;
  onDraftChange: () => void;
  /** Shown above the Save button on the review screen. */
  saveNote?: ReactNode;
};

let itemCounter = 0;
const newItem = (preset?: Partial<DraftItem>): DraftItem => ({
  key: `item-${++itemCounter}`,
  name: '',
  price: '',
  everyone: true,
  sharers: [],
  ...preset,
});

/**
 * Two-screen Add / Edit expense wizard: Main and Review.
 * Uses React Router location.state for Review and bottom sheets, plus useBlocker for discard.
 */
export function ExpenseWizard({
  group,
  me,
  initial,
  isEditing = false,
  saveLabel,
  cancelLabel,
  saving,
  saveError,
  onSave,
  onDraftChange,
  saveNote,
}: WizardProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const goBack = useGoBack(`/groups/${group.id}`);
  const { format } = useDisplayName();

  // Include active members plus any former member still on an edited bill ("Left the group").
  const members = useMemo<WizardMember[]>(() => {
    const active: WizardMember[] = group.members.map((m) => {
      const real = m.profile?.full_name ?? 'Member';
      return {
        id: m.user_id,
        name: m.user_id === me ? real : format(m.user_id, real).main,
        realName: real,
      };
    });
    if (!initial) return active;
    const seen = new Set(active.map((m) => m.id));
    const referenced = new Set<string>([
      ...initial.participants,
      ...initial.payers.map((p) => p.userId),
      ...Object.keys(initial.custom),
      ...initial.items.flatMap((i) => i.sharers),
    ]);
    const extra: WizardMember[] = [];
    for (const uid of referenced) {
      if (seen.has(uid)) continue;
      seen.add(uid);
      const former = group.everyone.find((m) => m.user_id === uid);
      const real = former?.profile?.full_name ?? 'Former member';
      extra.push({
        id: uid,
        name: uid === me ? real : format(uid, real).main,
        realName: real,
        left: true,
      });
    }
    return [...active, ...extra];
  }, [group.members, group.everyone, initial, me, format]);

  const initialDraft = useMemo(
    () =>
      initial ??
      newDraft(
        me,
        members.map((m) => m.id),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [draft, setDraft] = useState<Draft>(() => initialDraft);
  const [showErrors, setShowErrors] = useState(false);
  const [addingCategory, setAddingCategory] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<{
    nextParticipants: string[];
    names: string[];
  } | null>(null);

  // Track whether the user came from Main in this mount (refreshing directly on review resets to main).
  const [visitedMain, setVisitedMain] = useState(
    () => (location.state as WizardNavState)?.wizardStep !== 'review',
  );
  const pendingRedirectRef = useRef<{ to: string; state?: unknown } | null>(null);
  const allowLeaveRef = useRef(false);
  const savingGuardRef = useRef(false);

  const navState = location.state as WizardNavState;
  const rawStep = navState?.wizardStep === 'review' ? 'review' : 'main';
  const isReview = rawStep === 'review' && visitedMain;
  const activeSheet = !isReview ? (navState?.wizardSheet ?? null) : null;

  // Redirect back to main if the page was refreshed directly on the review history entry.
  useEffect(() => {
    if (rawStep === 'review' && !visitedMain) {
      void navigate(location.pathname, { replace: true, state: null });
    }
  }, [rawStep, visitedMain, location.pathname, navigate]);

  // Complete post-save navigation: after popping Review/sheet, replace Main so Back never reopens the form.
  useEffect(() => {
    const target = pendingRedirectRef.current;
    if (!target) return;
    if (navState?.wizardStep === 'review' || navState?.wizardSheet) {
      void navigate(-1);
    } else {
      pendingRedirectRef.current = null;
      void navigate(target.to, { replace: true, state: target.state });
    }
  }, [navState?.wizardStep, navState?.wizardSheet, navigate]);

  // Reset double-tap guard whenever the save mutation stops running.
  useEffect(() => {
    if (!saving) savingGuardRef.current = false;
  }, [saving]);

  // Field refs for scrolling & focusing the first invalid field, and focusing Total on open.
  const totalRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLDivElement>(null);
  const payersRef = useRef<HTMLButtonElement>(null);
  const participantsRef = useRef<HTMLDivElement>(null);
  const extrasRef = useRef<HTMLDivElement>(null);
  const splitRef = useRef<HTMLDivElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const moreFacesRef = useRef<HTMLButtonElement>(null);
  const reviewHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!isReview) {
      totalRef.current?.focus();
    }
    // Only focus Total on initial mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isReview) {
      window.scrollTo?.({ top: 0 });
      reviewHeadingRef.current?.focus();
    }
  }, [isReview]);

  const dirty = useMemo(() => isDraftDirty(draft, initialDraft), [draft, initialDraft]);
  const showLegacyExtras = useMemo(() => hasSavedExtras(initialDraft), [initialDraft]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (allowLeaveRef.current) return false;
    if (currentLocation.pathname === nextLocation.pathname) return false;
    return dirty;
  });

  const errors: DraftErrors = showErrors ? validateDraft(draft) : {};

  function update(change: Partial<Draft> | ((d: Draft) => Partial<Draft>)) {
    setDraft((d) => ({ ...d, ...(typeof change === 'function' ? change(d) : change) }));
    onDraftChange();
  }

  function applyParticipants(nextParticipants: string[]) {
    update((d) => {
      const items = d.items.map((i) => ({
        ...i,
        sharers: i.sharers.filter((u) => nextParticipants.includes(u)),
      }));
      const custom = Object.fromEntries(
        Object.entries(d.custom).filter(([u]) => nextParticipants.includes(u)),
      );
      return { participants: nextParticipants, items, custom };
    });
  }

  function requestParticipantsChange(nextParticipants: string[]) {
    const removedIds = draft.participants.filter((u) => !nextParticipants.includes(u));
    const affected = removedIds.filter((u) => memberHasSpecificData(draft, u));
    if (affected.length > 0) {
      const names = affected.map((id) => members.find((m) => m.id === id)?.name ?? 'Member');
      setPendingRemoval({ nextParticipants, names });
      return;
    }
    applyParticipants(nextParticipants);
  }

  function toggleParticipant(userId: string) {
    const on = draft.participants.includes(userId);
    const next = members
      .map((m) => m.id)
      .filter((u) => (u === userId ? !on : draft.participants.includes(u)));
    requestParticipantsChange(next);
  }

  function openSheet(kind: 'paidBy' | 'sharedBy') {
    void navigate(location.pathname, { state: { wizardSheet: kind } });
  }

  function closeSheet() {
    if (navState?.wizardSheet) {
      void navigate(-1);
    }
  }

  function focusField(field: DraftField) {
    const map: Record<DraftField, HTMLElement | null> = {
      total: totalRef.current,
      title: titleRef.current,
      category: categoryRef.current,
      payers: payersRef.current,
      participants: participantsRef.current,
      extras: extrasRef.current,
      split: splitRef.current,
      date: dateRef.current,
    };
    const el = map[field];
    if (!el) return;
    el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    const focusable = el.matches('input, button, select, textarea')
      ? el
      : el.querySelector<HTMLElement>('input, button, [tabindex]');
    (focusable ?? el).focus();
  }

  function handleReview() {
    const allErrors = validateDraft(draft);
    const first = firstErrorField(allErrors);
    if (first) {
      setShowErrors(true);
      focusField(first);
      return;
    }
    setShowErrors(false);
    setVisitedMain(true);
    void navigate(location.pathname, { state: { wizardStep: 'review' } });
  }

  function handleSave() {
    if (saving || savingGuardRef.current) return;
    savingGuardRef.current = true;
    onSave(draft, (to, state) => {
      allowLeaveRef.current = true;
      if (navState?.wizardStep === 'review' || navState?.wizardSheet) {
        pendingRedirectRef.current = { to, state };
        void navigate(-1);
      } else {
        void navigate(to, { replace: true, state });
      }
    });
  }

  function handleHeaderBack() {
    if (isReview) {
      void navigate(-1);
      return;
    }
    goBack();
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center gap-3 px-4 pt-4">
        <IconButton
          icon={isReview ? 'arrowBack' : 'close'}
          label={isReview ? 'Back to edit' : cancelLabel}
          onClick={handleHeaderBack}
        />
        <h1 className="text-title font-bold text-ink">
          {isReview ? 'Review bill' : isEditing ? 'Edit expense' : 'Add expense'}
        </h1>
      </header>

      <main className="flex flex-1 flex-col gap-4 px-4 pt-3 pb-6">
        {isReview ? (
          <ReviewScreen draft={draft} members={members} me={me} headingRef={reviewHeadingRef} />
        ) : (
          <MainScreen
            draft={draft}
            errors={errors}
            members={members}
            me={me}
            showLegacyExtras={showLegacyExtras}
            update={update}
            totalRef={totalRef}
            titleRef={titleRef}
            categoryRef={categoryRef}
            payersRef={payersRef}
            participantsRef={participantsRef}
            extrasRef={extrasRef}
            splitRef={splitRef}
            dateRef={dateRef}
            moreFacesRef={moreFacesRef}
            onOpenAddCategory={() => setAddingCategory(true)}
            onOpenPaidBy={() => openSheet('paidBy')}
            onToggleParticipant={toggleParticipant}
            onSelectAll={() => applyParticipants(members.map((m) => m.id))}
            onClearAll={() => requestParticipantsChange([])}
            onOpenMoreShared={() => openSheet('sharedBy')}
          />
        )}
      </main>

      <footer className="sticky bottom-0 flex flex-col gap-3 border-t border-line bg-bg px-4 pt-3 pb-[max(20px,env(safe-area-inset-bottom))]">
        {isReview && saveNote}
        {saveError != null && <FormMessage>{describeError(saveError)}</FormMessage>}
        {isReview ? (
          <Button fullWidth onClick={handleSave} loading={saving} disabled={saving}>
            {saveLabel}
          </Button>
        ) : (
          <Button fullWidth onClick={handleReview}>
            Review bill
          </Button>
        )}
      </footer>

      <AddCategorySheet
        open={addingCategory}
        me={me}
        onClose={() => setAddingCategory(false)}
        onAdded={(categoryId) => {
          update({ categoryId });
          setAddingCategory(false);
        }}
      />

      <PaidBySheet
        open={activeSheet === 'paidBy'}
        onClose={closeSheet}
        onApply={(payers) => {
          update({ payers });
          closeSheet();
        }}
        payers={draft.payers}
        totalText={draft.total}
        totalAmount={totalOf(draft)}
        members={members}
        me={me}
      />

      <SharedBySheet
        open={activeSheet === 'sharedBy'}
        onClose={closeSheet}
        onApply={(participants) => {
          closeSheet();
          requestParticipantsChange(participants);
        }}
        participants={draft.participants}
        members={members}
        me={me}
      />

      <Sheet
        open={pendingRemoval !== null}
        onClose={() => setPendingRemoval(null)}
        title={
          pendingRemoval && pendingRemoval.names.length === 1
            ? `Remove ${pendingRemoval.names[0]}?`
            : 'Remove selected people?'
        }
        description="Their custom amount or item picks will be removed."
      >
        <Button
          fullWidth
          variant="danger"
          onClick={() => {
            if (pendingRemoval) applyParticipants(pendingRemoval.nextParticipants);
            setPendingRemoval(null);
          }}
        >
          Remove
        </Button>
        <Button fullWidth variant="secondary" onClick={() => setPendingRemoval(null)}>
          Keep
        </Button>
      </Sheet>

      <Sheet
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title={isEditing ? 'Discard your changes?' : 'Discard this bill?'}
        description="Everything you entered will be lost."
      >
        <Button fullWidth variant="secondary" onClick={() => blocker.reset?.()}>
          Keep editing
        </Button>
        <Button
          fullWidth
          variant="danger"
          onClick={() => {
            allowLeaveRef.current = true;
            blocker.proceed?.();
          }}
        >
          Discard
        </Button>
      </Sheet>
    </div>
  );
}

// ------------------------------------------------------------------ Main screen

type MainScreenProps = {
  draft: Draft;
  errors: DraftErrors;
  members: readonly WizardMember[];
  me: string;
  showLegacyExtras: boolean;
  update: (change: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => void;
  totalRef: React.RefObject<HTMLInputElement>;
  titleRef: React.RefObject<HTMLInputElement>;
  categoryRef: React.RefObject<HTMLDivElement>;
  payersRef: React.RefObject<HTMLButtonElement>;
  participantsRef: React.RefObject<HTMLDivElement>;
  extrasRef: React.RefObject<HTMLDivElement>;
  splitRef: React.RefObject<HTMLDivElement>;
  dateRef: React.RefObject<HTMLInputElement>;
  moreFacesRef: React.RefObject<HTMLButtonElement>;
  onOpenAddCategory: () => void;
  onOpenPaidBy: () => void;
  onToggleParticipant: (userId: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  onOpenMoreShared: () => void;
};

const MODES: { value: SplitMode; label: string }[] = [
  { value: 'equal', label: 'Equal' },
  { value: 'by_item', label: 'By item' },
  { value: 'custom', label: 'Custom' },
];

function MainScreen({
  draft,
  errors,
  members,
  me,
  showLegacyExtras,
  update,
  totalRef,
  titleRef,
  categoryRef,
  payersRef,
  participantsRef,
  extrasRef,
  splitRef,
  dateRef,
  moreFacesRef,
  onOpenAddCategory,
  onOpenPaidBy,
  onToggleParticipant,
  onSelectAll,
  onClearAll,
  onOpenMoreShared,
}: MainScreenProps) {
  const categories = useMyCategories(me);
  const paidLabel = paidByLabel(draft.payers, members, me);

  function chooseMode(mode: SplitMode) {
    update((d) => ({
      mode,
      items: mode === 'by_item' && d.items.length === 0 ? [newItem()] : d.items,
    }));
  }

  return (
    <>
      {/* 1. Total amount */}
      <div className="flex flex-col gap-1.5">
        <Card
          className={cn('flex flex-col items-center gap-1 py-3', errors.total && 'border-rejected')}
        >
          <label htmlFor="total" className="text-small text-muted">
            Total amount
          </label>
          <div
            onClick={() => totalRef.current?.focus()}
            className="flex w-full cursor-text items-baseline justify-center gap-2"
          >
            <span aria-hidden="true" className="shrink-0 text-title font-semibold text-muted">
              Rs
            </span>
            <div className="inline-grid max-w-[calc(100%-3rem)] items-baseline">
              <span
                aria-hidden="true"
                className="invisible col-start-1 row-start-1 text-[34px] leading-[42px] font-bold whitespace-pre"
              >
                {draft.total || '0'}
              </span>
              <input
                ref={totalRef}
                id="total"
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                aria-invalid={Boolean(errors.total)}
                value={draft.total}
                onChange={(e) => update({ total: e.target.value })}
                className="col-start-1 row-start-1 w-full min-w-[1ch] bg-transparent text-[34px] leading-[42px] font-bold text-ink outline-none placeholder:text-line"
              />
            </div>
          </div>
          <p className="text-caption text-muted">Whole rupees</p>
        </Card>
        {errors.total && (
          <p role="alert" className="text-small font-medium text-rejected">
            {errors.total}
          </p>
        )}
      </div>

      {/* 2. Title */}
      <Input
        ref={titleRef}
        label="Title"
        placeholder="e.g. Dinner at Savour"
        maxLength={80}
        value={draft.title}
        error={errors.title}
        onChange={(e) => update({ title: e.target.value })}
      />

      {/* 3. Category */}
      <div ref={categoryRef} tabIndex={-1} className="flex flex-col gap-2 outline-none">
        <QueryBoundary
          query={categories}
          loadingLabel="Loading categories…"
          errorTitle="Couldn't load categories"
        >
          {(list) => (
            <ChoiceChips
              label="Category"
              scrollable
              options={list.map((c) => ({ value: c.id, label: c.name }))}
              value={draft.categoryId ?? ''}
              onChange={(categoryId) => update({ categoryId })}
              trailing={
                <button
                  type="button"
                  onClick={onOpenAddCategory}
                  className="min-h-11 shrink-0 rounded-full border border-dashed border-primary px-4 text-small font-medium whitespace-nowrap text-primary"
                >
                  + Add new
                </button>
              }
            />
          )}
        </QueryBoundary>
        {errors.category && (
          <p role="alert" className="text-small font-medium text-rejected">
            {errors.category}
          </p>
        )}
      </div>

      {/* 4. Paid by */}
      <div className="flex flex-col gap-1.5">
        <span className="text-label font-semibold text-ink">Paid by</span>
        <button
          ref={payersRef}
          type="button"
          onClick={onOpenPaidBy}
          aria-label={`Paid by: ${paidLabel}`}
          className={cn(
            'flex min-h-12 w-full items-center justify-between gap-3 rounded-control border bg-card px-4 py-3 text-left shadow-card hover:bg-bg',
            errors.payers ? 'border-rejected' : 'border-line',
          )}
        >
          <span className="min-w-0 truncate text-body font-medium text-ink">{paidLabel}</span>
          <Icon name="chevronRight" size={18} className="shrink-0 text-muted" />
        </button>
        {errors.payers && (
          <p role="alert" className="text-small font-medium text-rejected">
            {errors.payers}
          </p>
        )}
      </div>

      {/* 5. Shared by */}
      <div ref={participantsRef} tabIndex={-1} className="outline-none">
        <SharedBySection
          draft={draft}
          members={members}
          me={me}
          error={errors.participants}
          onToggleMember={onToggleParticipant}
          onSelectAll={onSelectAll}
          onClearAll={onClearAll}
          onOpenMore={onOpenMoreShared}
          moreButtonRef={moreFacesRef}
        />
      </div>

      {/* Legacy Extras (only when editing an old bill that had tax, service charge or tip) */}
      {showLegacyExtras && (
        <div ref={extrasRef} tabIndex={-1} className="flex flex-col gap-2 outline-none">
          <span className="text-label font-semibold text-ink">Extras on this bill</span>
          <Card className="flex flex-col gap-3">
            <Input
              label="Tax (GST)"
              prefix="Rs"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={draft.tax}
              onChange={(e) => update({ tax: e.target.value })}
            />
            <Input
              label="Service charge"
              prefix="Rs"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={draft.service}
              onChange={(e) => update({ service: e.target.value })}
            />
            <Input
              label="Tip"
              prefix="Rs"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={draft.tip}
              onChange={(e) => update({ tip: e.target.value })}
            />
          </Card>
          {errors.extras && (
            <p role="alert" className="text-small font-medium text-rejected">
              {errors.extras}
            </p>
          )}
        </div>
      )}

      {/* 6. Split */}
      <div ref={splitRef} tabIndex={-1} className="flex flex-col gap-3 outline-none">
        <span className="text-label font-semibold text-ink">Split</span>
        <div
          role="radiogroup"
          aria-label="Split mode"
          className="grid grid-cols-3 gap-1 rounded-control bg-track p-1"
        >
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={draft.mode === m.value}
              onClick={() => chooseMode(m.value)}
              className={cn(
                'min-h-11 rounded-[10px] text-small font-medium',
                draft.mode === m.value ? 'bg-card text-primary shadow-card' : 'text-muted',
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
        {draft.mode === 'by_item' && (
          <ItemsEditor draft={draft} update={update} members={members} />
        )}
        {draft.mode === 'custom' && (
          <CustomEditor draft={draft} update={update} members={members} me={me} />
        )}
        {errors.split && (
          <p role="alert" className="text-small font-medium text-rejected">
            {errors.split}
          </p>
        )}
      </div>

      {/* 7. Date */}
      <Input
        ref={dateRef}
        label="Date"
        type="date"
        max={todayLocal()}
        value={draft.date}
        error={errors.date}
        onChange={(e) => update({ date: e.target.value })}
      />
    </>
  );
}

const memberName = (members: readonly WizardMember[], id: string) =>
  members.find((m) => m.id === id)?.name ?? 'Member';

function ItemsEditor({
  draft,
  update,
  members,
}: {
  draft: Draft;
  update: MainScreenProps['update'];
  members: readonly WizardMember[];
}) {
  const subtotal = subtotalOf(draft) ?? 0;
  const extras = extrasOf(draft) ?? 0;
  const added = draft.items.reduce((s, i) => s + (parseRupees(i.price) ?? 0), 0);
  const anyItemHasPrice = draft.items.some((i) => (parseRupees(i.price) ?? 0) > 0);
  const left = subtotal - added;

  const setItem = (key: string, change: Partial<DraftItem>) =>
    update((d) => ({ items: d.items.map((i) => (i.key === key ? { ...i, ...change } : i)) }));

  return (
    <section aria-label="Items" className="flex flex-col gap-3">
      {subtotal > 0 && (
        <p role="status" className="text-small text-muted">
          Items must add up to <span className="font-semibold text-ink">{formatRs(subtotal)}</span>
          {extras > 0 ? ' (the bill before extras)' : ''}. Added so far: {formatRs(added)}
          {added !== subtotal && ` (${formatRs(Math.abs(left))} ${left > 0 ? 'left' : 'too much'})`}
          .
        </p>
      )}
      {draft.items.map((item, n) => (
        <Card key={item.key} className="flex flex-col gap-3">
          <div className="flex items-end gap-2">
            <Input
              label={`Item ${n + 1}`}
              placeholder="e.g. Pizza"
              maxLength={60}
              value={item.name}
              onChange={(e) => setItem(item.key, { name: e.target.value })}
            />
            <SmallAmountInput
              label={`Price of item ${n + 1}`}
              value={item.price}
              placeholder="0"
              className="w-28"
              onChange={(e) => setItem(item.key, { price: e.target.value })}
            />
            {draft.items.length > 1 && (
              <IconButton
                icon="close"
                label={`Remove item ${n + 1}`}
                onClick={() =>
                  update((d) => ({ items: d.items.filter((i) => i.key !== item.key) }))
                }
              />
            )}
          </div>
          <ItemSharedBy
            n={n}
            item={item}
            participants={draft.participants}
            members={members}
            onChange={(change) => setItem(item.key, change)}
          />
        </Card>
      ))}
      {anyItemHasPrice && subtotal > 0 && left > 0 && (
        <div className="flex flex-col gap-2 rounded-control bg-track px-3.5 py-3">
          <p className="text-small text-muted">
            {formatRs(left)} left. Add another item, or add it as tax and service.
          </p>
          <Button
            type="button"
            variant="secondary"
            fullWidth
            onClick={() =>
              update((d) => ({
                items: [
                  ...d.items,
                  newItem({ name: 'Tax and service', price: String(left), everyone: true }),
                ],
              }))
            }
          >
            Add {formatRs(left)} as tax and service
          </Button>
        </div>
      )}
      <Button
        variant="secondary"
        icon="add"
        fullWidth
        onClick={() => update((d) => ({ items: [...d.items, newItem()] }))}
        disabled={draft.items.length >= 100}
      >
        Add item
      </Button>
    </section>
  );
}

function ItemSharedBy({
  n,
  item,
  participants,
  members,
  onChange,
}: {
  n: number;
  item: DraftItem;
  participants: string[];
  members: readonly WizardMember[];
  onChange: (change: Partial<DraftItem>) => void;
}) {
  const label = item.name.trim() || `item ${n + 1}`;
  const picked = participants.filter((u) => item.sharers.includes(u));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <span className="shrink-0 text-small font-medium text-muted">Shared by</span>
        <div
          role="radiogroup"
          aria-label={`Who shared ${label}`}
          className="grid flex-1 grid-cols-2 gap-1 rounded-control bg-track p-1"
        >
          {(
            [
              [true, 'Everyone'],
              [false, 'Only some'],
            ] as const
          ).map(([everyone, text]) => (
            <button
              key={text}
              type="button"
              role="radio"
              aria-checked={item.everyone === everyone}
              onClick={() => onChange({ everyone })}
              className={cn(
                'min-h-11 rounded-[10px] text-small font-medium',
                item.everyone === everyone ? 'bg-card text-primary shadow-card' : 'text-muted',
              )}
            >
              {text}
            </button>
          ))}
        </div>
      </div>
      {item.everyone ? (
        <p className="text-small text-muted">
          Split among all {participants.length} {participants.length === 1 ? 'person' : 'people'} on
          this bill.
        </p>
      ) : (
        <>
          <p className="text-small text-muted">
            {picked.length === 0
              ? 'Tap the people who shared it.'
              : `Split among ${picked.length} ${picked.length === 1 ? 'person' : 'people'}.`}
          </p>
          <div
            role="group"
            aria-label={`People who shared ${label}`}
            className="flex flex-wrap gap-2"
          >
            {participants.map((u) => {
              const on = item.sharers.includes(u);
              return (
                <button
                  key={u}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    onChange({
                      sharers: on
                        ? item.sharers.filter((x) => x !== u)
                        : participants.filter((x) => x === u || item.sharers.includes(x)),
                    })
                  }
                  className={cn(
                    'min-h-11 rounded-full border px-3 text-small font-medium',
                    on
                      ? 'border-primary bg-primary-tint text-primary'
                      : 'border-line bg-card text-muted',
                  )}
                >
                  {on ? '✓ ' : ''}
                  {memberName(members, u)}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function CustomEditor({
  draft,
  update,
  members,
  me,
}: {
  draft: Draft;
  update: MainScreenProps['update'];
  members: readonly WizardMember[];
  me: string;
}) {
  const subtotal = subtotalOf(draft) ?? 0;
  const extras = extrasOf(draft) ?? 0;
  const assigned = draft.participants.reduce(
    (s, u) => s + (parseRupees(draft.custom[u] ?? '') ?? 0),
    0,
  );
  return (
    <section aria-label="Custom amounts" className="flex flex-col gap-3">
      {subtotal > 0 && (
        <p role="status" className="text-small text-muted">
          Amounts must add up to{' '}
          <span className="font-semibold text-ink">{formatRs(subtotal)}</span>
          {extras > 0 ? ' (the bill before extras)' : ''}. Assigned: {formatRs(assigned)}.
        </p>
      )}
      <ListCard>
        {draft.participants.map((u) => {
          const m = members.find((x) => x.id === u);
          const name = m?.name ?? 'Member';
          return (
            <li key={u} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-heading font-medium">
                  {name}
                  {u === me && ' (You)'}
                </p>
                {m?.left && <p className="text-caption text-muted">Left the group</p>}
              </div>
              <SmallAmountInput
                label={`Amount for ${name}`}
                placeholder="0"
                value={draft.custom[u] ?? ''}
                onChange={(e) => update((d) => ({ custom: { ...d.custom, [u]: e.target.value } }))}
              />
            </li>
          );
        })}
      </ListCard>
    </section>
  );
}

// ---------------------------------------------------------------- Review screen

function ReviewScreen({
  draft,
  members,
  me,
  headingRef,
}: {
  draft: Draft;
  members: readonly WizardMember[];
  me: string;
  headingRef: React.RefObject<HTMLHeadingElement>;
}) {
  const categories = useMyCategories(me);
  const category = categories.data?.find((c) => c.id === draft.categoryId);
  const input = toSplitInput(draft);
  const errors = validateDraft(draft);
  const result = input && !firstErrorField(errors) ? computeSplit(input) : null;
  const total = totalOf(draft) ?? 0;
  const funders = draft.payers.map((p) => p.userId);
  const amounts = payerAmounts(draft);
  const paidBy = amounts
    .map(
      (p) =>
        `${memberName(members, p.userId)}${amounts.length > 1 ? ` (${formatRs(p.amount ?? 0)})` : ''}`,
    )
    .join(', ');
  const extraTo = funders.map((u) => memberName(members, u)).join(' and ');

  return (
    <>
      <h2 ref={headingRef} tabIndex={-1} className="sr-only">
        Review expense
      </h2>
      <Card className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-small text-muted">{draft.title.trim()}</p>
          <p className="text-display font-bold">{formatRs(total)}</p>
          <p className="text-small text-muted">
            Paid by {paidBy} • {formatDate(draft.date)}
          </p>
        </div>
        <CategoryIcon icon={category?.icon} size="lg" />
      </Card>
      <p className="text-small text-muted">
        {draft.mode === 'equal'
          ? 'Split equally'
          : draft.mode === 'by_item'
            ? 'Split by item'
            : 'Custom amounts'}
        {(extrasOf(draft) ?? 0) > 0 &&
          `, extras of ${formatRs(extrasOf(draft) ?? 0)} split equally`}
        .
      </p>
      <section aria-labelledby="shares-heading" className="flex flex-col gap-2">
        <h2 id="shares-heading" className="text-heading font-semibold">
          Each person&apos;s share
        </h2>
        {result ? (
          <ListCard>
            {result.shares.map((s) => {
              const paid = funders.includes(s.userId);
              const owesMe = s.userId === me && !paid;
              return (
                <li key={s.userId} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-heading font-medium">
                      {memberName(members, s.userId)}
                      {s.userId === me && ' (You)'}
                      {paid && ' (Paid)'}
                    </p>
                    {s.rounding !== 'exact' && (
                      <p className="text-caption text-muted">
                        Rounded {s.rounding} from Rs{' '}
                        {formatExact(s.exactNumerator, s.exactDenominator)}
                      </p>
                    )}
                  </div>
                  <span className={cn('shrink-0 text-heading font-semibold', owesMe && 'text-owe')}>
                    {formatRs(s.amount)}
                  </span>
                </li>
              );
            })}
          </ListCard>
        ) : (
          <FormMessage>Go back and fix the split before saving.</FormMessage>
        )}
      </section>
      {result && result.extraToFunders > 0 && (
        <InfoNote>
          Rounding up adds {formatRs(result.extraToFunders)} in total, which goes to {extraTo}.
        </InfoNote>
      )}
    </>
  );
}
