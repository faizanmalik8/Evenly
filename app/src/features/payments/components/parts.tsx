import { useEffect, useState } from 'react';
import { Avatar } from '@/components/ui';
import { cn } from '@/lib/cn';
import { copyText } from '@/lib/share';
import type { PaymentStatus, SettlementStatus } from '../types';

const PAYMENT_LOOK: Record<PaymentStatus, { word: string; className: string }> = {
  pending: { word: 'Waiting', className: 'bg-waiting-bg text-waiting' },
  confirmed: { word: 'Payment accepted', className: 'bg-confirmed-bg text-confirmed' },
  rejected: { word: 'Rejected', className: 'bg-rejected-bg text-rejected' },
  cancelled: { word: 'Cancelled', className: 'bg-track text-muted' },
};

const SETTLEMENT_LOOK: Record<SettlementStatus, { word: string; className: string }> = {
  pending: { word: 'Waiting', className: 'bg-waiting-bg text-waiting' },
  confirmed: { word: 'Confirmed', className: 'bg-confirmed-bg text-confirmed' },
  rejected: { word: 'Rejected', className: 'bg-rejected-bg text-rejected' },
  cancelled: { word: 'Cancelled', className: 'bg-track text-muted' },
  outdated: { word: 'Outdated', className: 'bg-pending-bg text-pending' },
};

/** A payment's status as a word on a tinted pill (never colour alone). */
export function PaymentChip({ status }: { status: PaymentStatus }) {
  const look = PAYMENT_LOOK[status];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full px-3 py-1 text-label font-semibold whitespace-nowrap',
        look.className,
      )}
    >
      {look.word}
    </span>
  );
}

/** A total settlement's status as a word on a tinted pill (never colour alone). */
export function SettlementChip({ status }: { status: SettlementStatus }) {
  const look = SETTLEMENT_LOOK[status];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full px-3 py-1 text-label font-semibold whitespace-nowrap',
        look.className,
      )}
    >
      {look.word}
    </span>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'copied' | 'failed' | null>(null);
  useEffect(() => {
    if (!state) return;
    const t = setTimeout(() => setState(null), 2000);
    return () => clearTimeout(t);
  }, [state]);
  return (
    <button
      type="button"
      aria-label={state ? undefined : `Copy ${label}`}
      onClick={() => void copyText(text).then((ok) => setState(ok ? 'copied' : 'failed'))}
      className="min-h-11 shrink-0 rounded-control border border-primary-border bg-primary-tint px-3 text-small font-semibold text-primary"
    >
      <span aria-live="polite">
        {state === 'copied' ? 'Copied' : state === 'failed' ? "Couldn't copy" : 'Copy'}
      </span>
    </button>
  );
}

export function PersonAvatar({ id, name }: { id: string; name: string }) {
  return (
    <span aria-hidden="true">
      <Avatar
        name={name}
        seed={id}
        size="sm"
        className="size-10 border-0 text-label font-semibold"
      />
    </span>
  );
}
