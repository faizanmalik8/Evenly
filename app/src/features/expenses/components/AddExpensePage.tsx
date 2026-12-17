import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  Card,
  ChoiceChips,
  FormMessage,
  IconButton,
  Input,
  QueryBoundary,
  Sheet,
} from '@/components/ui';
import { GroupNotFound } from '@/features/groups/components/GroupReadyPage';
import { useGroup } from '@/features/groups/hooks';
import type { Group } from '@/features/groups/types';
import { useUserId } from '@/features/profile/hooks';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/dates';
import { formatRs, parseRupees } from '@/lib/money';
import { describeError } from '@/lib/queryClient';
import { computeSplit, formatExact, type SplitMode } from '@/lib/split';
import { useGoBack } from '@/lib/useGoBack';
import {
  extrasOf,
  newDraft,
  payerAmounts,
  STEPS,
  stepProblem,
  subtotalOf,
  todayLocal,
  toNewExpense,
  toSplitInput,
  totalOf,
  type Draft,
  type DraftItem,
} from '../draft';
import { useAddCategory, useCreateExpense, useMyCategories } from '../hooks';
import { CategoryIcon, InfoNote, ListCard, PersonCheckRow, SmallAmountInput } from './parts';

type Member = { id: string; name: string };
type StepProps = {
  draft: Draft;
  update: (change: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => void;
  members: Member[];
  me: string;
};

const NEXT_LABEL = [
  'Next: Who paid',
  'Next: Who shared',
  'Next: Extras',
  'Next: Split mode',
  'Next: Review',
  'Save expense',
];

/**
 * Figma "Add expense" 1-6. Extras come before Split mode (Figma has them the other way round)
 * so the by-item and custom screens know exactly what the items must add up to.
 */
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
  const navigate = useNavigate();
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
      onSave={(draft) =>
        create.mutate(toNewExpense(draft, group.id), {
          onSuccess: () => void navigate(`/groups/${group.id}`, { replace: true }),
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
  saveLabel: string;
  cancelLabel: string;
  saving: boolean;
  saveError: unknown;
  onSave: (draft: Draft) => void;
  onDraftChange: () => void;
  /** Shown above the Save button on the review step. */
  saveNote?: ReactNode;
};

/** The six Add expense steps, also used to edit a bill. */
export function ExpenseWizard({
  group,
  me,
  initial,
  saveLabel,
  cancelLabel,
  saving,
  saveError,
  onSave,
  onDraftChange,
  saveNote,
}: WizardProps) {
  const goBack = useGoBack(`/groups/${group.id}`);
  const members = useMemo<Member[]>(
    () => group.members.map((m) => ({ id: m.user_id, name: m.profile?.full_name ?? 'Member' })),
    [group.members],
  );
  const [draft, setDraft] = useState(
    () =>
      initial ??
      newDraft(
        me,
        members.map((m) => m.id),
      ),
  );
  const [index, setIndex] = useState(0);
  const [showProblem, setShowProblem] = useState(false);
  const topRef = useRef<HTMLHeadingElement>(null);

  const step = STEPS[index] ?? 'details';
  const problem = stepProblem(step, draft);
  const update: StepProps['update'] = (change) => {
    setDraft((d) => ({ ...d, ...(typeof change === 'function' ? change(d) : change) }));
    onDraftChange();
  };

  useEffect(() => {
    window.scrollTo({ top: 0 });
    topRef.current?.focus();
  }, [index]);

  function next() {
    if (problem) {
      setShowProblem(true);
      return;
    }
    setShowProblem(false);
    if (step === 'review') {
      onSave(draft);
    } else {
      setIndex(index + 1);
    }
  }

  function back() {
    setShowProblem(false);
    if (index === 0) goBack();
    else setIndex(index - 1);
  }

  const props: StepProps = { draft, update, members, me };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="px-4 pt-4">
        <div className="relative flex items-center justify-center">
          <IconButton
            icon={index === 0 ? 'close' : 'arrowBack'}
            label={index === 0 ? cancelLabel : 'Previous step'}
            onClick={back}
            className="absolute left-0"
          />
          <p className="text-small font-medium text-muted">
            Step {index + 1} of {STEPS.length}
          </p>
        </div>
        <div
          className="mt-4 h-1.5 rounded-full bg-track"
          role="progressbar"
          aria-label="Add expense progress"
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-valuenow={index + 1}
        >
          <div
            className="h-full rounded-full bg-primary transition-[width]"
            style={{ width: `${((index + 1) / STEPS.length) * 100}%` }}
          />
        </div>
      </header>

      <main className="flex flex-1 flex-col gap-4 px-4 pt-5 pb-4">
        {step === 'details' && <DetailsStep {...props} headingRef={topRef} />}
        {step === 'paid' && <PaidStep {...props} headingRef={topRef} />}
        {step === 'shared' && <SharedStep {...props} headingRef={topRef} />}
        {step === 'extras' && <ExtrasStep {...props} headingRef={topRef} />}
        {step === 'split' && <SplitStep {...props} headingRef={topRef} />}
        {step === 'review' && <ReviewStep {...props} headingRef={topRef} />}
      </main>

      <footer className="sticky bottom-0 flex flex-col gap-3 bg-bg px-4 pt-2 pb-[max(24px,env(safe-area-inset-bottom))]">
        {showProblem && problem && <FormMessage>{problem}</FormMessage>}
        {step === 'review' && saveNote}
        {saveError != null && <FormMessage>{describeError(saveError)}</FormMessage>}
        <Button fullWidth onClick={next} loading={saving}>
          {step === 'review' ? saveLabel : NEXT_LABEL[index]}
        </Button>
      </footer>
    </div>
  );
}

type HeadingProps = { headingRef: RefObject<HTMLHeadingElement> };

function StepTitle({
  headingRef,
  title,
  subtitle,
  aside,
}: HeadingProps & { title: string; subtitle?: string; aside?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div>
        <h1 ref={headingRef} tabIndex={-1} className="text-display font-bold outline-none">
          {title}
        </h1>
        {subtitle && <p className="mt-0.5 text-small text-muted">{subtitle}</p>}
      </div>
      {aside}
    </div>
  );
}

const nameOf = (members: Member[], id: string) =>
  members.find((m) => m.id === id)?.name ?? 'Member';

// ------------------------------------------------------------------ 1. details

function DetailsStep({ draft, update, me, headingRef }: StepProps & HeadingProps) {
  const categories = useMyCategories(me);
  const [adding, setAdding] = useState(false);

  return (
    <>
      <StepTitle headingRef={headingRef} title="Expense details" />
      <Card className="flex flex-col items-center gap-1 py-5">
        <label htmlFor="total" className="text-small text-muted">
          Total amount
        </label>
        <div className="flex items-baseline justify-center gap-3">
          <span aria-hidden="true" className="text-title font-semibold text-muted">
            Rs
          </span>
          <input
            id="total"
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            value={draft.total}
            onChange={(e) => update({ total: e.target.value })}
            className="w-48 bg-transparent text-[36px] leading-[44px] font-bold text-ink outline-none placeholder:text-line"
          />
        </div>
        <p className="text-caption text-muted">
          Whole rupees, including tax, service charge and tip
        </p>
      </Card>
      <Input
        label="Title"
        placeholder="e.g. Dinner at Savour"
        maxLength={80}
        value={draft.title}
        onChange={(e) => update({ title: e.target.value })}
      />
      <QueryBoundary
        query={categories}
        loadingLabel="Loading categories…"
        errorTitle="Couldn't load categories"
      >
        {(list) => (
          <div className="flex flex-col gap-2">
            <ChoiceChips
              label="Category"
              options={list.map((c) => ({ value: c.id, label: c.name }))}
              value={draft.categoryId ?? ''}
              onChange={(categoryId) => update({ categoryId })}
            />
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="min-h-11 self-start rounded-full border border-dashed border-primary px-4 text-small font-medium text-primary"
            >
              + Add new
            </button>
          </div>
        )}
      </QueryBoundary>
      <Input
        label="Date"
        type="date"
        max={todayLocal()}
        value={draft.date}
        onChange={(e) => update({ date: e.target.value })}
      />
      <AddCategorySheet
        open={adding}
        me={me}
        onClose={() => setAdding(false)}
        onAdded={(categoryId) => {
          update({ categoryId });
          setAdding(false);
        }}
      />
    </>
  );
}

function AddCategorySheet({
  open,
  me,
  onClose,
  onAdded,
}: {
  open: boolean;
  me: string;
  onClose: () => void;
  onAdded: (id: string) => void;
}) {
  const add = useAddCategory(me);
  const [name, setName] = useState('');
  const clean = name.trim();
  const tooLong = clean.length > 30;

  return (
    <Sheet
      open={open}
      onClose={() => {
        add.reset();
        setName('');
        onClose();
      }}
      title="New category"
      description="Only you see it in your list. Members of a group see it on expenses that use it."
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!clean || tooLong) return;
          add.mutate(clean, {
            onSuccess: (id) => {
              setName('');
              onAdded(id);
            },
          });
        }}
      >
        <Input
          label="Name"
          placeholder="e.g. Biryani"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={tooLong ? 'Use at most 30 characters' : undefined}
        />
        {add.isError && <FormMessage>{describeError(add.error)}</FormMessage>}
        <Button type="submit" fullWidth loading={add.isPending} disabled={!clean || tooLong}>
          Add category
        </Button>
      </form>
    </Sheet>
  );
}

// ----------------------------------------------------------------- 2. who paid

function PaidStep({ draft, update, members, me, headingRef }: StepProps & HeadingProps) {
  const total = totalOf(draft) ?? 0;
  const amounts = payerAmounts(draft);
  const assigned = amounts.reduce((s, p) => s + (p.amount ?? 0), 0);
  const several = draft.payers.length > 1;

  function toggle(id: string) {
    update((d) => {
      const has = d.payers.some((p) => p.userId === id);
      if (has) return { payers: d.payers.filter((p) => p.userId !== id) };
      // Going from one funder to two: the first keeps the whole bill until edited.
      const first =
        d.payers.length === 1 && d.payers[0] ? [{ ...d.payers[0], amount: d.total }] : d.payers;
      return { payers: [...first, { userId: id, amount: '' }] };
    });
  }

  return (
    <>
      <StepTitle
        headingRef={headingRef}
        title="Who paid?"
        subtitle={`Total: ${formatRs(total)} • Select one or more payers`}
      />
      <ListCard>
        {members.map((m) => {
          const payer = draft.payers.find((p) => p.userId === m.id);
          return (
            <PersonCheckRow
              key={m.id}
              userId={m.id}
              name={m.name}
              isMe={m.id === me}
              checked={!!payer}
              onToggle={() => toggle(m.id)}
            >
              {payer && several ? (
                <SmallAmountInput
                  label={`Amount ${m.name} paid`}
                  value={payer.amount}
                  invalid={payer.amount !== '' && (parseRupees(payer.amount) ?? 0) <= 0}
                  onChange={(e) =>
                    update((d) => ({
                      payers: d.payers.map((p) =>
                        p.userId === m.id ? { ...p, amount: e.target.value } : p,
                      ),
                    }))
                  }
                />
              ) : (
                <span
                  className={cn(
                    'shrink-0 text-body',
                    payer ? 'font-semibold text-ink' : 'text-muted',
                  )}
                >
                  {formatRs(payer ? total : 0)}
                </span>
              )}
            </PersonCheckRow>
          );
        })}
      </ListCard>
      {several && (
        <p role="status" className="text-small text-muted">
          {assigned === total
            ? 'The amounts add up to the total.'
            : assigned < total
              ? `${formatRs(total - assigned)} still to assign.`
              : `${formatRs(assigned - total)} more than the total.`}
        </p>
      )}
    </>
  );
}

// --------------------------------------------------------------- 3. who shared

function SharedStep({ draft, update, members, me, headingRef }: StepProps & HeadingProps) {
  function toggle(id: string) {
    update((d) => {
      const on = d.participants.includes(id);
      const participants = members
        .map((m) => m.id)
        .filter((u) => (u === id ? !on : d.participants.includes(u)));
      // Someone taken off the bill is also taken off its items and custom amounts.
      const items = d.items.map((i) => ({
        ...i,
        sharers: i.sharers.filter((u) => participants.includes(u)),
      }));
      const custom = Object.fromEntries(
        Object.entries(d.custom).filter(([u]) => participants.includes(u)),
      );
      return { participants, items, custom };
    });
  }

  return (
    <>
      <StepTitle
        headingRef={headingRef}
        title="Who shared?"
        subtitle="Everyone is selected by default"
        aside={
          <span className="shrink-0 rounded-full bg-primary-tint px-2.5 py-1 text-caption font-semibold text-primary">
            {draft.participants.length} selected
          </span>
        }
      />
      <ListCard>
        {members.map((m) => (
          <PersonCheckRow
            key={m.id}
            userId={m.id}
            name={m.name}
            isMe={m.id === me}
            checked={draft.participants.includes(m.id)}
            onToggle={() => toggle(m.id)}
            checkboxSide="end"
          />
        ))}
      </ListCard>
      <p className="text-small text-muted">
        Only current members can be added. People who join later don't share earlier bills.
      </p>
    </>
  );
}

// ------------------------------------------------------------------- 4. extras

function ExtrasStep({ draft, update, headingRef }: StepProps & HeadingProps) {
  const subtotal = subtotalOf(draft);
  const field = (key: 'tax' | 'service' | 'tip', label: string) => (
    <Input
      label={label}
      prefix="Rs"
      inputMode="numeric"
      autoComplete="off"
      placeholder="0"
      value={draft[key]}
      onChange={(e) => update({ [key]: e.target.value })}
    />
  );
  return (
    <>
      <StepTitle
        headingRef={headingRef}
        title="Extras"
        subtitle="Add tax, service charge, or tip if included on the bill."
      />
      <Card className="flex flex-col gap-4">
        {field('tax', 'Tax (GST)')}
        {field('service', 'Service charge')}
        {field('tip', 'Tip')}
      </Card>
      <InfoNote>Split equally among everyone who shared.</InfoNote>
      {subtotal !== null && subtotal > 0 && (
        <p className="text-small text-muted">
          Bill before extras: <span className="font-semibold text-ink">{formatRs(subtotal)}</span>
        </p>
      )}
    </>
  );
}

// --------------------------------------------------------------- 5. split mode

const MODES: { value: SplitMode; label: string }[] = [
  { value: 'equal', label: 'Equal' },
  { value: 'by_item', label: 'By item' },
  { value: 'custom', label: 'Custom' },
];

let itemCounter = 0;
/** A new item is shared by everyone on the bill until the user picks "Only some". */
const newItem = (): DraftItem => ({
  key: `item-${++itemCounter}`,
  name: '',
  price: '',
  everyone: true,
  sharers: [],
});

function SplitStep(props: StepProps & HeadingProps) {
  const { draft, update, headingRef } = props;
  const total = totalOf(draft) ?? 0;

  function choose(mode: SplitMode) {
    update((d) => ({
      mode,
      items: mode === 'by_item' && d.items.length === 0 ? [newItem()] : d.items,
    }));
  }

  return (
    <>
      <StepTitle
        headingRef={headingRef}
        title="Split mode"
        subtitle={`${draft.title.trim()} • ${formatRs(total)}`}
      />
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
            onClick={() => choose(m.value)}
            className={cn(
              'min-h-11 rounded-[10px] text-small font-medium',
              draft.mode === m.value ? 'bg-card text-primary shadow-card' : 'text-muted',
            )}
          >
            {m.label}
          </button>
        ))}
      </div>
      {draft.mode === 'by_item' && <ItemsEditor {...props} />}
      {draft.mode === 'custom' && <CustomEditor {...props} />}
      <SharePreview {...props} />
    </>
  );
}

function ItemsEditor({ draft, update, members }: StepProps) {
  const subtotal = subtotalOf(draft) ?? 0;
  const added = draft.items.reduce((s, i) => s + (parseRupees(i.price) ?? 0), 0);
  const setItem = (key: string, change: Partial<DraftItem>) =>
    update((d) => ({ items: d.items.map((i) => (i.key === key ? { ...i, ...change } : i)) }));

  return (
    <section aria-label="Items" className="flex flex-col gap-3">
      <p role="status" className="text-small text-muted">
        Items must add up to <span className="font-semibold text-ink">{formatRs(subtotal)}</span>{' '}
        (the bill before extras). Added so far: {formatRs(added)}
        {added !== subtotal &&
          ` (${formatRs(Math.abs(subtotal - added))} ${added < subtotal ? 'to go' : 'too much'})`}
        .
      </p>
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

/** "Shared by: Everyone / Only some" for one item; under Only some, tap each person. */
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
  members: StepProps['members'];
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
                  {nameOf(members, u)}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function CustomEditor({ draft, update, members, me }: StepProps) {
  const subtotal = subtotalOf(draft) ?? 0;
  const assigned = draft.participants.reduce(
    (s, u) => s + (parseRupees(draft.custom[u] ?? '') ?? 0),
    0,
  );
  return (
    <section aria-label="Custom amounts" className="flex flex-col gap-3">
      <p role="status" className="text-small text-muted">
        Amounts must add up to <span className="font-semibold text-ink">{formatRs(subtotal)}</span>{' '}
        (the bill before extras). Assigned: {formatRs(assigned)}.
      </p>
      <ListCard>
        {draft.participants.map((u) => (
          <li key={u} className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="min-w-0 truncate text-heading font-medium">
              {nameOf(members, u)}
              {u === me && ' (You)'}
            </span>
            <SmallAmountInput
              label={`Amount for ${nameOf(members, u)}`}
              placeholder="0"
              value={draft.custom[u] ?? ''}
              onChange={(e) => update((d) => ({ custom: { ...d.custom, [u]: e.target.value } }))}
            />
          </li>
        ))}
      </ListCard>
    </section>
  );
}

/** Live shares (Figma step 4 list): each person's amount including extras. */
function SharePreview({ draft, members, me }: StepProps) {
  const input = toSplitInput(draft);
  const valid = input && !stepProblem('split', draft);
  const result = valid ? computeSplit(input) : null;
  const extras = extrasOf(draft) ?? 0;
  return (
    <section aria-labelledby="preview-heading" className="flex flex-col gap-2">
      <h2 id="preview-heading" className="text-heading font-semibold">
        Each person's share{extras > 0 ? ' (with extras)' : ''}
      </h2>
      <ListCard>
        {draft.participants.map((u) => {
          const share = result?.shares.find((s) => s.userId === u);
          return (
            <li key={u} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="min-w-0 truncate text-heading font-medium">
                {nameOf(members, u)}
                {u === me && ' (You)'}
              </span>
              <span className="text-heading font-semibold">
                {share ? formatRs(share.amount) : '–'}
              </span>
            </li>
          );
        })}
      </ListCard>
      {!result && <p className="text-small text-muted">Shares appear once the amounts add up.</p>}
    </section>
  );
}

// ------------------------------------------------------------------- 6. review

function ReviewStep({ draft, members, me, headingRef }: StepProps & HeadingProps) {
  const categories = useMyCategories(me);
  const category = categories.data?.find((c) => c.id === draft.categoryId);
  const input = toSplitInput(draft);
  const result = input && !stepProblem('review', draft) ? computeSplit(input) : null;
  const total = totalOf(draft) ?? 0;
  const funders = draft.payers.map((p) => p.userId);
  const amounts = payerAmounts(draft);
  const paidBy = amounts
    .map(
      (p) =>
        `${nameOf(members, p.userId)}${amounts.length > 1 ? ` (${formatRs(p.amount ?? 0)})` : ''}`,
    )
    .join(', ');
  const extraTo = funders.map((u) => nameOf(members, u)).join(' and ');

  return (
    <>
      <h1 ref={headingRef} tabIndex={-1} className="sr-only">
        Review expense
      </h1>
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
          Each person's share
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
                      {nameOf(members, s.userId)}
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
