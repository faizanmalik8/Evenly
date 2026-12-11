import { cn } from '@/lib/cn';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';

type ErrorStateProps = {
  title?: string;
  description?: string;
  icon?: IconName;
  /** Every error state offers a retry. */
  onRetry: () => void;
  retrying?: boolean;
  className?: string;
};

/** Figma "Error — No internet": 96px white circle with icon, 24px bold title, muted text, Retry. */
export function ErrorState({
  title = 'Something went wrong',
  description = "We couldn't load this right now. Please try again.",
  icon = 'cloudOff',
  onRetry,
  retrying = false,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn('flex flex-col items-center gap-6 px-4 py-12 text-center', className)}
    >
      <div className="flex size-24 items-center justify-center rounded-full border border-line bg-card text-muted">
        <Icon name={icon} size={44} />
      </div>
      <div className="flex max-w-80 flex-col gap-2">
        <h2 className="text-display font-bold">{title}</h2>
        <p className="text-body text-muted">{description}</p>
      </div>
      <Button fullWidth onClick={onRetry} loading={retrying}>
        Retry
      </Button>
    </div>
  );
}

/** Figma offline banner: red tint strip at the top of the screen. */
export function OfflineBanner({ className }: { className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        'flex items-center justify-center gap-2 bg-rejected-bg px-4 py-3 text-label font-semibold text-rejected',
        className,
      )}
    >
      <Icon name="wifiOff" size={18} />
      <span>You're offline. Check your internet connection.</span>
    </div>
  );
}
