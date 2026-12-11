import { cn } from '@/lib/cn';

export function Spinner({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block animate-spin rounded-full border-2 border-current border-r-transparent',
        className,
      )}
      style={{ width: size, height: size }}
    />
  );
}

/** Full-area loading state. Always paired with a query that has a timeout, so it cannot spin forever. */
export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center gap-3 py-16 text-primary"
    >
      <Spinner size={32} />
      <span className="text-small text-muted">{label}</span>
    </div>
  );
}
