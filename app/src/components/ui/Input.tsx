import { forwardRef, useId, useState, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from './Icon';

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  label: string;
  hint?: string;
  error?: string;
  /** Fixed text in front of the value, e.g. "+92" for phone numbers. Not part of the value. */
  prefix?: string;
};

/**
 * Figma: label 12px semibold above, 48px box, 12px radius, #E2E8F0 border, 14px text.
 * Password inputs get a show/hide button (eye icon, right side).
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, prefix, id, type = 'text', className, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const isPassword = type === 'password';
  const [visible, setVisible] = useState(false);

  return (
    <div className={cn('flex w-full flex-col gap-2', className)}>
      <label htmlFor={inputId} className="text-label font-semibold text-ink">
        {label}
      </label>
      <div className="relative">
        {prefix && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 border-r border-line pr-3 text-body font-semibold text-ink"
          >
            {prefix}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          type={isPassword && visible ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={[errorId, hintId].filter(Boolean).join(' ') || undefined}
          aria-label={prefix ? `${label} (after ${prefix})` : undefined}
          className={cn(
            'h-12 w-full rounded-control border bg-card px-4 text-body text-ink placeholder:text-muted/70',
            'focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none',
            'disabled:bg-bg disabled:text-muted',
            error ? 'border-rejected' : 'border-line',
            isPassword && 'pr-12',
            prefix && 'pl-[4.25rem]',
          )}
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            className={cn(
              'absolute top-1/2 right-1 flex size-11 -translate-y-1/2 items-center justify-center rounded-control',
              visible ? 'text-primary' : 'text-muted',
            )}
          >
            <Icon name="visibility" size={20} />
          </button>
        )}
      </div>
      {error ? (
        <p id={errorId} className="text-label text-rejected">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-label font-normal text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
