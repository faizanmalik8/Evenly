import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { IconButton } from './IconButton';

type AppHeaderProps = {
  title: string;
  /** Small line above the title (Figma Home: "Assalam-o-Alaikum,"). Uses the large 24px title. */
  eyebrow?: string;
  /** Shows the round back button (Figma "Go back"). */
  onBack?: () => void;
  /** Right-hand slot: avatar, a pill action, etc. */
  action?: ReactNode;
  className?: string;
};

/**
 * Two Figma header styles:
 * - with eyebrow: greeting header, 24px bold title (Home)
 * - otherwise: back button + 20px bold title (Group, Pay, ...)
 */
export function AppHeader({ title, eyebrow, onBack, action, className }: AppHeaderProps) {
  return (
    <header
      className={cn(
        'flex items-center justify-between gap-3 px-4 pt-4 pb-3',
        eyebrow && 'pt-5',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {onBack && <IconButton icon="arrowBack" label="Go back" onClick={onBack} />}
        {eyebrow ? (
          <div className="min-w-0">
            <p className="text-small text-muted">{eyebrow}</p>
            <h1 className="truncate text-display font-bold">{title}</h1>
          </div>
        ) : (
          <h1 className="truncate text-title font-bold">{title}</h1>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}
