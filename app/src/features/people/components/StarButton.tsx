import { Icon } from '@/components/ui';
import { cn } from '@/lib/cn';

/**
 * Accessible star toggle button (44px+ tap target, filled vs outline shape, aria-pressed).
 * Stops click propagation so tapping the star inside a person row does not open the person page.
 */
export function StarButton({
  name,
  isFavorite,
  onToggle,
  disabled,
}: {
  name: string;
  isFavorite: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={isFavorite}
      aria-label={isFavorite ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
      disabled={disabled}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-bg disabled:opacity-50',
        isFavorite ? 'text-accent' : 'text-muted',
      )}
    >
      <Icon name={isFavorite ? 'starFilled' : 'star'} size={20} />
    </button>
  );
}
