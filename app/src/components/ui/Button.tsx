import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Icon, type IconName } from './Icon';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';

const variants: Record<ButtonVariant, string> = {
  // Figma: teal fill, white text (Create group, Create account, Retry)
  primary: 'bg-primary text-white hover:bg-[#0d6b64] active:bg-[#0b5e58]',
  // Figma: orange fill, dark text (Join group). Use sparingly.
  accent: 'bg-accent text-ink hover:bg-[#ea6a10] active:bg-[#dc6410]',
  // White with border, for secondary actions (same shape as inputs)
  secondary: 'bg-card text-ink border border-line hover:bg-bg active:bg-line/60',
  // Text only, teal (Figma "Log in", "Review" links)
  ghost: 'bg-transparent text-primary hover:bg-primary-tint/60',
  // Red fill, white text, for actions that can't be undone (Delete group)
  danger: 'bg-rejected text-white hover:bg-[#991b1b] active:bg-[#7f1d1d]',
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  icon?: IconName;
  loading?: boolean;
  fullWidth?: boolean;
  children: ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    icon,
    loading = false,
    fullWidth = false,
    disabled,
    className,
    children,
    type = 'button',
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex h-[52px] min-w-11 items-center justify-center gap-2 rounded-control px-5 text-button font-semibold transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        fullWidth && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner size={20} /> : icon ? <Icon name={icon} size={20} /> : null}
      <span>{children}</span>
    </button>
  );
});
