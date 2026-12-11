import { cn } from '@/lib/cn';
import { avatarColour, initialsOf } from './avatarUtils';

type AvatarProps = {
  name: string;
  /** Used for the colour; defaults to the name. Pass the user id when you have it. */
  seed?: string;
  src?: string | null;
  /** md: 40px (header). sm: 28px (stacks). lg: 64px (profile). */
  size?: 'sm' | 'md' | 'lg';
  className?: string;
};

const sizes = {
  sm: 'size-7 border-2 border-white text-caption font-medium',
  md: 'size-10 border border-primary-border text-label font-semibold',
  lg: 'size-16 border border-primary-border text-heading font-semibold',
};

export function Avatar({ name, seed, src, size = 'md', className }: AvatarProps) {
  const colour = size === 'md' || size === 'lg' ? 'bg-primary-tint' : avatarColour(seed ?? name);
  return (
    <span
      role="img"
      aria-label={name}
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full text-ink',
        sizes[size],
        colour,
        className,
      )}
    >
      {src ? (
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        <span aria-hidden="true">{initialsOf(name)}</span>
      )}
    </span>
  );
}

type AvatarStackProps = {
  people: Array<{ id: string; name: string; src?: string | null }>;
  /** How many avatars to show before "+N". Figma shows 4. */
  max?: number;
  className?: string;
};

export function AvatarStack({ people, max = 4, className }: AvatarStackProps) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <div className={cn('flex items-center', className)} aria-label={`${people.length} members`}>
      {shown.map((p, i) => (
        <Avatar
          key={p.id}
          name={p.name}
          seed={p.id}
          src={p.src}
          size="sm"
          className={i > 0 ? '-ml-2' : undefined}
        />
      ))}
      {extra > 0 && (
        <span
          aria-hidden="true"
          className="-ml-2 inline-flex size-7 items-center justify-center rounded-full border-2 border-white bg-avatar-indigo text-caption font-medium text-ink"
        >
          +{extra}
        </span>
      )}
    </div>
  );
}
