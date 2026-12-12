import { useId } from 'react';
import { cn } from '@/lib/cn';

type SwitchProps = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
  disabled?: boolean;
  className?: string;
};

/** Figma "Set as default": 16px semibold label left, teal toggle right. Whole row is the tap target. */
export function Switch({ label, checked, onChange, hint, disabled, className }: SwitchProps) {
  const hintId = useId();
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={hint ? hintId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="flex min-h-11 w-full items-center justify-between gap-3 text-left disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="text-heading font-semibold text-ink">{label}</span>
        <span
          aria-hidden="true"
          className={cn(
            'relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors',
            checked ? 'bg-primary' : 'bg-line',
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform',
              checked ? 'translate-x-[22px]' : 'translate-x-0.5',
            )}
          />
        </span>
      </button>
      {hint && (
        <p id={hintId} className="text-label font-normal text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
