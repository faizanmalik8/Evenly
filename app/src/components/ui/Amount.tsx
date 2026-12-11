import { cn } from '@/lib/cn';
import { formatRs, type Rupees } from '@/lib/money';

export type AmountTone = 'owe' | 'owed' | 'neutral';
export type AmountSize = 'lg' | 'md' | 'sm';

const toneClass: Record<AmountTone, string> = {
  owe: 'text-owe',
  owed: 'text-owed',
  neutral: 'text-ink',
};

const defaultLabel: Record<AmountTone, string | undefined> = {
  owe: 'You owe',
  owed: 'You are owed',
  neutral: undefined,
};

const sizeClass: Record<AmountSize, string> = {
  lg: 'text-title font-bold', // Figma summary cards: 20 bold
  md: 'text-heading font-semibold', // Figma group cards: 16 semibold
  sm: 'text-body font-semibold',
};

type AmountProps = {
  /** Whole rupees. Pass the absolute value; direction comes from `tone`. */
  value: Rupees;
  tone?: AmountTone;
  size?: AmountSize;
  /** Word shown with the colour. Defaults to "You owe" / "You are owed". Pass null to hide when the context already says it. */
  label?: string | null;
  align?: 'start' | 'end';
  className?: string;
};

/** Shows "Rs 1,200" with direction as colour AND a word. */
export function Amount({
  value,
  tone = 'neutral',
  size = 'md',
  label,
  align = 'start',
  className,
}: AmountProps) {
  const word = label === null ? undefined : (label ?? defaultLabel[tone]);
  return (
    <div
      className={cn(
        'flex flex-col',
        align === 'end' ? 'items-end text-right' : 'items-start',
        toneClass[tone],
        className,
      )}
    >
      {word && <span className="text-caption font-medium">{word}</span>}
      <span className={cn('tabular-nums', sizeClass[size])}>{formatRs(Math.abs(value))}</span>
    </div>
  );
}
