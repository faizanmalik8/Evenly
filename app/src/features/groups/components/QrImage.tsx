import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';

/** Draws a QR for `value` in the browser (no image is stored). Library loaded on demand. */
export function QrImage({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  // The result remembers which value it was drawn for, so a new value shows loading at once.
  const [drawn, setDrawn] = useState<{ value: string; src: string | null }>({
    value: '',
    src: null,
  });
  const src = drawn.value === value ? drawn.src : null;
  const failed = drawn.value === value && drawn.src === null;

  useEffect(() => {
    let cancelled = false;
    import('qrcode')
      .then((QR) =>
        QR.toString(value, {
          type: 'svg',
          margin: 0,
          errorCorrectionLevel: 'M',
          color: { dark: '#0F172A', light: '#FFFFFF' },
        }),
      )
      .then((svg) => {
        if (!cancelled)
          setDrawn({ value, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` });
      })
      .catch(() => {
        if (!cancelled) setDrawn({ value, src: null });
      });
    return () => {
      cancelled = true;
    };
  }, [value]);

  return (
    <div
      className={cn(
        'flex size-44 items-center justify-center rounded-card border border-line bg-bg p-3',
        className,
      )}
    >
      {src ? (
        <img src={src} alt={label} className="size-full rounded-md bg-white" />
      ) : failed ? (
        <p className="text-center text-small text-muted">
          Couldn't draw the QR code. Use the ID below.
        </p>
      ) : (
        <span role="status" className="size-full animate-pulse rounded-md bg-line/60">
          <span className="sr-only">Drawing QR code…</span>
        </span>
      )}
    </div>
  );
}
