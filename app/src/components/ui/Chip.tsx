import { cn } from '@/lib/cn';

import { chipLabels, type ChipStatus } from './chipLabels';

const tones: Record<ChipStatus, string> = {
  pending: 'bg-pending-bg text-pending',
  waiting: 'bg-waiting-bg text-waiting',
  confirmed: 'bg-confirmed-bg text-confirmed',
  rejected: 'bg-rejected-bg text-rejected',
};

type ChipProps = {
  status: ChipStatus;
  /** Override the word, e.g. Figma's short "Waiting" on cards. A word is always required. */
  label?: string;
  className?: string;
};

/** Figma: pill, 12px semibold, 12px x 4px padding. */
export function Chip({ status, label, className }: ChipProps) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full px-3 py-1 text-label font-semibold whitespace-nowrap',
        tones[status],
        className,
      )}
    >
      {label ?? chipLabels[status]}
    </span>
  );
}
