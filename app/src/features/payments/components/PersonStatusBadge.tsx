import { cn } from '@/lib/cn';
import { formatRs } from '@/lib/money';
import type { PersonStatus } from '../settlements';

const PERSON_STATUS_LOOK: Record<PersonStatus['kind'], string> = {
  owe: 'bg-pending-bg text-pending',
  waiting: 'bg-waiting-bg text-waiting',
  owed: 'bg-confirmed-bg text-confirmed',
  even: 'bg-primary-tint text-primary',
  settled: 'bg-track text-muted',
};

/** Plain-English balance label shared by Home and the People tab. */
function personStatusWord(status: PersonStatus): string {
  if (status.kind === 'owe') return `You owe ${formatRs(status.amount)}`;
  if (status.kind === 'owed') return `Owes you ${formatRs(status.amount)}`;
  if (status.kind === 'even') return 'Even, settle up';
  if (status.kind === 'waiting') return 'Waiting';
  return 'All settled';
}

/** Shared balance status chip for a person row (always shows status in words, never colour alone). */
export function PersonStatusBadge({
  status,
  className,
}: {
  status: PersonStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-3 py-1 text-label font-semibold whitespace-nowrap',
        PERSON_STATUS_LOOK[status.kind],
        className,
      )}
    >
      {personStatusWord(status)}
    </span>
  );
}
