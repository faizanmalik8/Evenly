import { useEffect, useState } from 'react';
import { Icon } from '@/components/ui';
import { copyText } from '@/lib/share';
import { formatJoinCode, joinLink } from '../joinCode';
import { QrImage } from './QrImage';

/** Figma "Create group — Success" / "Group code" sheet: QR, then the Group ID row with Copy. */
export function GroupCodeCard({ code, groupName }: { code: string; groupName: string }) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  return (
    <div className="flex flex-col items-center gap-4">
      <QrImage value={joinLink(code)} label={`QR code to join ${groupName}`} />
      <div className="flex w-full items-center justify-between gap-3 rounded-control border border-line bg-bg px-4 py-3">
        <div className="min-w-0">
          <p className="text-label font-normal text-muted">Group ID</p>
          <p className="font-mono text-body font-semibold tracking-wider text-ink">
            {formatJoinCode(code)}
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            void copyText(formatJoinCode(code)).then((ok) => setCopied(ok ? 'yes' : 'failed'))
          }
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control border border-line bg-card px-3 text-small font-semibold text-primary"
        >
          <Icon name="copy" size={18} />
          {copied === 'yes' ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p role="status" className="sr-only">
        {copied === 'yes' ? 'Group ID copied' : copied === 'failed' ? "Couldn't copy" : ''}
      </p>
      {copied === 'failed' && (
        <p className="text-small text-rejected">
          Couldn't copy. Select the ID and copy it yourself.
        </p>
      )}
    </div>
  );
}
