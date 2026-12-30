import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { Avatar, Icon } from '@/components/ui';
import type { IconName } from '@/components/ui/icons';
import { cn } from '@/lib/cn';

const CATEGORY_ICONS: Record<string, IconName> = {
  food: 'food',
  groceries: 'groceries',
  fuel: 'fuel',
  travel: 'travel',
  hotel: 'hotel',
  shopping: 'shopping',
  entertainment: 'entertainment',
  other: 'other',
};

const CATEGORY_TINTS: Record<string, string> = {
  food: 'bg-primary-tint text-primary',
  fuel: 'bg-pending-bg text-pending',
  hotel: 'bg-waiting-bg text-waiting',
  travel: 'bg-waiting-bg text-waiting',
  groceries: 'bg-confirmed-bg text-confirmed',
  shopping: 'bg-avatar-rose text-rejected',
  entertainment: 'bg-avatar-indigo text-waiting',
};

/** Round tinted category badge (Figma expense cards). Personal categories use the "other" icon. */
export function CategoryIcon({
  icon,
  size = 'md',
}: {
  icon: string | null | undefined;
  size?: 'md' | 'lg';
}) {
  const key = icon && CATEGORY_ICONS[icon] ? icon : 'other';
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full',
        size === 'lg' ? 'size-12' : 'size-10',
        CATEGORY_TINTS[key] ?? 'bg-track text-muted',
      )}
    >
      <Icon name={CATEGORY_ICONS[key] ?? 'other'} size={size === 'lg' ? 24 : 20} />
    </span>
  );
}

/** Figma checkbox: teal filled square with a white tick, or an empty grey square. */
export function CheckBox({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-md border-2',
        checked ? 'border-primary bg-primary text-white' : 'border-line bg-card',
      )}
    >
      {checked && <Icon name="check" size={18} />}
    </span>
  );
}

/** A member row that toggles: avatar, name, a checkbox, and optional content on the right. */
export function PersonCheckRow({
  userId,
  name,
  avatarName,
  isMe,
  checked,
  onToggle,
  checkboxSide = 'start',
  children,
}: {
  userId: string;
  name: string;
  avatarName?: string;
  isMe: boolean;
  checked: boolean;
  onToggle: () => void;
  checkboxSide?: 'start' | 'end';
  children?: ReactNode;
}) {
  const label = `${name}${isMe ? ' (You)' : ''}`;
  return (
    <li className={cn('flex items-center gap-3 px-4 py-3', checked && 'bg-primary-tint/50')}>
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        onClick={onToggle}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
      >
        {checkboxSide === 'start' && <CheckBox checked={checked} />}
        <span aria-hidden="true" className="shrink-0">
          <Avatar
            name={avatarName ?? name}
            seed={userId}
            size="sm"
            className="size-10 border-0 text-label font-semibold"
          />
        </span>
        <span className="min-w-0 flex-1 truncate text-heading font-medium">{label}</span>
        {checkboxSide === 'end' && <CheckBox checked={checked} />}
      </button>
      {children}
    </li>
  );
}

/** Small "Rs ___" box used inside lists (Figma Who paid). Needs an accessible label. */
export const SmallAmountInput = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & { label: string; invalid?: boolean }
>(function SmallAmountInput({ label, invalid, className, ...rest }, ref) {
  const id = useId();
  return (
    <span className={cn('relative block w-32 shrink-0', className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-small text-muted"
      >
        Rs
      </span>
      <input
        ref={ref}
        id={id}
        inputMode="numeric"
        autoComplete="off"
        aria-invalid={invalid || undefined}
        className={cn(
          'h-11 w-full rounded-control border bg-card pr-3 pl-9 text-right text-body font-semibold text-ink',
          'focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none',
          invalid ? 'border-rejected' : 'border-primary',
        )}
        {...rest}
      />
    </span>
  );
});

/** White rounded list card with dividers (Figma member lists). */
export function ListCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <ul
      className={cn(
        'overflow-hidden rounded-card border border-line bg-card shadow-card [&>*+*]:border-t [&>*+*]:border-line',
        className,
      )}
    >
      {children}
    </ul>
  );
}

/** Teal info note (Figma Extras: "Split equally among everyone"). */
export function InfoNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-control bg-primary-tint/70 px-4 py-3 text-small text-ink">
      <Icon name="info" size={18} className="mt-px shrink-0 text-primary" />
      <span>{children}</span>
    </p>
  );
}
