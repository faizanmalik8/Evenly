import { useId, type KeyboardEvent } from 'react';
import { cn } from '@/lib/cn';

type Choice<T extends string> = { value: T; label: string };

type ChoiceChipsProps<T extends string> = {
  label: string;
  options: Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
};

/**
 * Figma "Type" picker on Add payment method: pills that wrap; the chosen one is teal tint
 * with a teal border. A radio group, so keyboard arrows move the choice.
 */
export function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: ChoiceChipsProps<T>) {
  const labelId = useId();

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
      const buttons = e.currentTarget.parentElement?.querySelectorAll('button');
      buttons?.[(index + step + options.length) % options.length]?.focus();
    }
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <span id={labelId} className="text-label font-semibold text-ink">
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-2">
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
                'tap-target min-h-9 rounded-full border px-4 text-small font-medium transition-colors',
                selected
                  ? 'border-primary bg-primary-tint text-ink'
                  : 'border-line bg-card text-ink hover:bg-bg',
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
