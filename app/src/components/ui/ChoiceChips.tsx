import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Choice<T extends string> = { value: T; label: string };

type ChoiceChipsProps<T extends string> = {
  label: string;
  options: Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Render in a single horizontally scrollable row (44px+ chips) instead of wrapping. */
  scrollable?: boolean;
  /** Optional trailing action placed at the end of the row (e.g. "+ Add new"). */
  trailing?: ReactNode;
  className?: string;
};

/**
 * Figma "Type" picker on Add payment method: pills that wrap; the chosen one is teal tint
 * with a teal border. A radio group, so keyboard arrows move the choice.
 * Pass `scrollable` for a single horizontal scroll row with 44px+ chips.
 */
export function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
  scrollable = false,
  trailing,
  className,
}: ChoiceChipsProps<T>) {
  const labelId = useId();
  const groupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!scrollable || !value) return;
    const selected = groupRef.current?.querySelector<HTMLButtonElement>(
      'button[role="radio"][aria-checked="true"]',
    );
    selected?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [scrollable, value, options.length]);

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const next = options[(index + step + options.length) % options.length];
    if (next) {
      onChange(next.value);
      const buttons = groupRef.current?.querySelectorAll<HTMLButtonElement>('button[role="radio"]');
      buttons?.[(index + step + options.length) % options.length]?.focus();
    }
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <span id={labelId} className="text-label font-semibold text-ink">
        {label}
      </span>
      <div
        ref={groupRef}
        role="radiogroup"
        aria-labelledby={labelId}
        className={cn(
          'flex gap-2',
          scrollable
            ? '-mx-4 [scrollbar-width:none] flex-nowrap items-center overflow-x-auto px-4 [&::-webkit-scrollbar]:hidden'
            : 'flex-wrap',
        )}
      >
        {options.map((o, i) => {
          const selected = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(o.value)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cn(
                'tap-target rounded-full border px-4 text-small font-medium transition-colors',
                scrollable ? 'min-h-11 shrink-0 whitespace-nowrap' : 'min-h-9',
                selected
                  ? 'border-primary bg-primary-tint text-ink'
                  : 'border-line bg-card text-ink hover:bg-bg',
              )}
            >
              {o.label}
            </button>
          );
        })}
        {trailing}
      </div>
    </div>
  );
}
