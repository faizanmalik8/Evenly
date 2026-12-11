import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { Icon, type IconName } from './Icon';

type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  icon: IconName;
  /** Required: icon-only controls need a spoken name. */
  label: string;
};

/** Figma "Go back": 40px white circle with a border. Tap area grows to 44px. */
export function IconButton({ icon, label, className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cn(
        'tap-target inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-card text-ink hover:bg-bg',
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={20} />
    </button>
  );
}
