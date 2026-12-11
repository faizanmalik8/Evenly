import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { Icon, type IconName } from './Icon';

type PillActionProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: IconName;
  children: string;
};

/** Figma header pill (e.g. "Share QR / ID"): tint background, teal 12px text. Tap area grows to 44px. */
export function PillAction({
  icon,
  className,
  children,
  type = 'button',
  ...rest
}: PillActionProps) {
  return (
    <button
      type={type}
      className={cn(
        'tap-target inline-flex items-center gap-1 rounded-full bg-primary-tint px-3 py-2 text-label font-semibold text-primary hover:bg-[#b5f5e6]',
        className,
      )}
      {...rest}
    >
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}
