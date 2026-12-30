import { useMemo, useState } from 'react';
import { Avatar, Button, Icon, Input, Sheet } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatRs, parseRupees } from '@/lib/money';
import type { Draft } from '../draft';
import { ListCard, PersonCheckRow, SmallAmountInput } from './parts';

export type WizardMember = {
  id: string;
  /** Display name (nickname if set, else real name). */
  name: string;
  /** Always the real full name (used for accessible labels / avatars). */
  realName: string;
  /** True when editing an old bill and this member has since left the group. */
  left?: boolean;
};

type PaidBySheetProps = {
  open: boolean;
  onClose: () => void;
  onApply: (payers: Draft['payers']) => void;
  payers: Draft['payers'];
  totalText: string;
  totalAmount: number | null;
  members: readonly WizardMember[];
  me: string;
};

/**
 * Bottom sheet for choosing who paid.
 * - Single-payer mode: tapping one person selects only them and closes immediately.
 * - "Several people paid": switches to multi-select with an amount per payer, remaining text, and Done.
 * - More than 8 members: shows a search box without losing selections.
 * - X, Escape, backdrop tap, or phone Back calls onClose and cancels all changes.
 */
export function PaidBySheet(props: PaidBySheetProps) {
  if (!props.open) return null;
  return <PaidBySheetContent {...props} />;
}

function PaidBySheetContent({
  open,
  onClose,
  onApply,
  payers,
  totalText,
  totalAmount,
  members,
  me,
}: PaidBySheetProps) {
  const [working, setWorking] = useState<Draft['payers']>(() => payers.map((p) => ({ ...p })));
  const [several, setSeveral] = useState(() => payers.length > 1);
  const [query, setQuery] = useState('');

  const showSearch = members.length > 8;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) => m.name.toLowerCase().includes(q) || m.realName.toLowerCase().includes(q),
    );
  }, [members, query]);

  const total = totalAmount ?? 0;
  const assigned = working.reduce((s, p) => s + (parseRupees(p.amount) ?? 0), 0);

  function pickSingle(userId: string) {
    onApply([{ userId, amount: '' }]);
  }

  function startSeveral() {
    setSeveral(true);
    setWorking((prev) => {
      if (prev.length === 1 && prev[0]) {
        return [{ userId: prev[0].userId, amount: prev[0].amount || totalText }];
      }
      return prev;
    });
  }

  function toggleMulti(userId: string) {
    setWorking((prev) => {
      const exists = prev.some((p) => p.userId === userId);
      if (exists) return prev.filter((p) => p.userId !== userId);
      return [...prev, { userId, amount: '' }];
    });
  }

  function setAmount(userId: string, amount: string) {
    setWorking((prev) => prev.map((p) => (p.userId === userId ? { ...p, amount } : p)));
  }

  function applyMulti() {
    if (working.length === 1 && working[0]) {
      onApply([{ userId: working[0].userId, amount: '' }]);
    } else {
      onApply(working);
    }
  }

  const header = showSearch ? (
    <Input
      label="Search members"
      placeholder="Search by name"
      value={query}
      onChange={(e) => setQuery(e.target.value)}
    />
  ) : undefined;

  const footer = several ? (
    <div className="flex flex-col gap-2.5">
      {total > 0 && (
        <p role="status" className="text-small text-muted">
          {assigned === total
            ? 'The amounts add up to the total.'
            : assigned < total
              ? `${formatRs(total - assigned)} still to assign`
              : `${formatRs(assigned - total)} more than the total`}
        </p>
      )}
      <Button fullWidth onClick={applyMulti} disabled={working.length === 0}>
        Done
      </Button>
    </div>
  ) : (
    <Button fullWidth variant="secondary" onClick={startSeveral}>
      Several people paid
    </Button>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Who paid?"
      description={total > 0 ? `Total: ${formatRs(total)}` : undefined}
      header={header}
      footer={footer}
    >
      {filtered.length === 0 ? (
        <p className="py-4 text-center text-small text-muted">No matching members</p>
      ) : several ? (
        <ListCard>
          {filtered.map((m) => {
            const payer = working.find((p) => p.userId === m.id);
            return (
              <PersonCheckRow
                key={m.id}
                userId={m.id}
                name={m.id === me ? 'You' : m.left ? `${m.name} · Left the group` : m.name}
                avatarName={m.realName}
                isMe={false}
                checked={!!payer}
                onToggle={() => toggleMulti(m.id)}
              >
                {payer && (
                  <SmallAmountInput
                    label={`Amount ${m.name} paid`}
                    value={payer.amount}
                    invalid={payer.amount !== '' && (parseRupees(payer.amount) ?? 0) <= 0}
                    onChange={(e) => setAmount(m.id, e.target.value)}
                  />
                )}
              </PersonCheckRow>
            );
          })}
        </ListCard>
      ) : (
        <ListCard>
          {filtered.map((m) => {
            const selected = working.length === 1 && working[0]?.userId === m.id;
            return (
              <li key={m.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => pickSingle(m.id)}
                  className={cn(
                    'flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-bg',
                    selected && 'bg-primary-tint/50',
                  )}
                >
                  <Avatar
                    name={m.realName}
                    seed={m.id}
                    size="sm"
                    className="size-10 shrink-0 border-0 text-label font-semibold"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-heading font-medium text-ink">
                      {m.id === me ? `${m.name} (You)` : m.name}
                    </p>
                    {m.left && <p className="text-caption text-muted">Left the group</p>}
                  </div>
                  {selected && (
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-white">
                      <Icon name="check" size={14} />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ListCard>
      )}
    </Sheet>
  );
}
