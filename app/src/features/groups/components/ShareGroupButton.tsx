import { useState } from 'react';
import { Button, type ButtonVariant } from '@/components/ui/Button';
import { shareOrCopy } from '@/lib/share';
import { formatJoinCode, joinLink } from '../joinCode';

/** Shares the join link (WhatsApp etc.). Without a share sheet it copies the message instead. */
export function ShareGroupButton({
  code,
  groupName,
  variant = 'primary',
}: {
  code: string;
  groupName: string;
  variant?: ButtonVariant;
}) {
  const [note, setNote] = useState<string | null>(null);

  async function share() {
    const result = await shareOrCopy({
      title: `Join ${groupName} on Evenly`,
      text: `Join "${groupName}" on Evenly. Group ID: ${formatJoinCode(code)}`,
      url: joinLink(code),
    });
    setNote(
      result === 'copied'
        ? 'Invite copied. Paste it in WhatsApp or anywhere.'
        : result === 'failed'
          ? "Couldn't share. Copy the Group ID instead."
          : null,
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Button fullWidth variant={variant} icon="share" onClick={() => void share()}>
        Share
      </Button>
      <p role="status" className="text-center text-small text-muted empty:hidden">
        {note}
      </p>
    </div>
  );
}
