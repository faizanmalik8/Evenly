import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';
import { IconButton } from './IconButton';

type SheetProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** Pinned below the title (e.g. a search box) while children scroll. */
  header?: ReactNode;
  /** Pinned at the bottom (e.g. summary + Done button) while children scroll. */
  footer?: ReactNode;
  children: ReactNode;
};

/**
 * Bottom sheet: dimmed backdrop, white panel with 16px top radius, max-h 85dvh so lists scroll
 * inside while title, optional header and optional footer stay visible with the keyboard open.
 * Closes on backdrop tap and Escape; traps focus inside while open and restores focus on close.
 */
export function Sheet({ open, onClose, title, description, header, footer, children }: SheetProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    panel?.querySelector<HTMLElement>('button, a, input, [tabindex]')?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
      if (e.key === 'Tab' && panel) {
        const items = panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a, input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        const first = items[0];
        const last = items[items.length - 1];
        if (!first || !last) return;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previous?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div aria-hidden="true" className="absolute inset-0 bg-ink/40" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className={cn(
          'relative flex max-h-[85dvh] w-full max-w-app flex-col rounded-t-card bg-card px-4 pt-3 shadow-card',
          'pb-[max(16px,env(safe-area-inset-bottom))]',
        )}
      >
        <div className="shrink-0">
          <div aria-hidden="true" className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" />
          <div className="flex items-start justify-between gap-3">
            <h2 id={titleId} className="pt-2 text-title font-bold">
              {title}
            </h2>
            <IconButton icon="close" label="Close" onClick={onClose} className="border-0 bg-bg" />
          </div>
          {description && (
            <p id={descId} className="mt-1 text-body text-muted">
              {description}
            </p>
          )}
          {header && <div className="mt-3">{header}</div>}
        </div>
        <div className="mt-4 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">{children}</div>
        {footer && <div className="mt-3 shrink-0 border-t border-line pt-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
