import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { Icon, type IconName } from './Icon';

type ListRowProps = {
  label: string;
  icon?: IconName;
  /** A link row (Figma Profile rows) when `to` is set, otherwise a button row. */
  to?: string;
  onClick?: () => void;
  trailing?: ReactNode;
  className?: string;
};

const rowClass =
  'flex min-h-[54px] w-full items-center gap-3 px-4 text-left text-heading font-medium text-ink hover:bg-bg';

/** Figma Profile navigation row: 22px teal icon, 16px label, grey chevron. Use inside ListGroup. */
export function ListRow({ label, icon, to, onClick, trailing, className }: ListRowProps) {
  const content = (
    <>
      {icon && <Icon name={icon} size={22} className="shrink-0 text-primary" />}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing ?? <Icon name="chevronRight" size={20} className="shrink-0 text-muted" />}
    </>
  );
  return to ? (
    <Link to={to} className={cn(rowClass, className)}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cn(rowClass, className)}>
      {content}
    </button>
  );
}

/** White card holding rows, split by hairlines (Figma "Section - Navigation rows"). */
export function ListGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'overflow-hidden rounded-card border border-line bg-card shadow-card',
        '[&>*+*]:border-t [&>*+*]:border-line',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** A form-level message (e.g. a failed save). Status is in words, not only colour. */
export function FormMessage({
  tone = 'error',
  children,
}: {
  tone?: 'error' | 'success';
  children: ReactNode;
}) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-control px-4 py-3 text-small',
        tone === 'error' ? 'bg-rejected-bg text-rejected' : 'bg-confirmed-bg text-confirmed',
      )}
    >
      {children}
    </p>
  );
}
