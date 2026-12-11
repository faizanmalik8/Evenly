import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Icon, type IconName } from './Icon';

type EmptyStateProps = {
  title: string;
  description?: string;
  /** An illustration image (Figma uses a 64px two-colour drawing) or an icon name. */
  illustration?: string;
  icon?: IconName;
  /** Buttons, stacked full width (Figma: Create group, Join group). */
  actions?: ReactNode;
  className?: string;
};

/** Figma "Empty — No groups": 112px tint circle, 24px bold title, 14px muted text, full-width buttons. */
export function EmptyState({
  title,
  description,
  illustration,
  icon,
  actions,
  className,
}: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-6 px-4 py-12 text-center', className)}>
      <div className="flex size-28 items-center justify-center rounded-full bg-primary-tint text-primary">
        {illustration ? (
          <img src={illustration} alt="" width={64} height={64} />
        ) : icon ? (
          <Icon name={icon} size={48} />
        ) : null}
      </div>
      <div className="flex max-w-80 flex-col gap-2">
        <h2 className="text-display font-bold">{title}</h2>
        {description && <p className="text-body text-muted">{description}</p>}
      </div>
      {actions && <div className="flex w-full flex-col gap-3">{actions}</div>}
    </div>
  );
}
