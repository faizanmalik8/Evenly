import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button, Card, FormMessage, Icon } from '@/components/ui';
import { describeError } from '@/lib/queryClient';
import { currentPushState, enablePush } from '../push';
import type { PushState } from '../pushState';

/**
 * Inbox card for push (F1). Browsers only allow the permission prompt after a tap, so push is
 * turned on here with a button. Hidden when push is on, not set up, or not possible here.
 */
export function PushCard({ initial }: { initial?: PushState }) {
  const [state, setState] = useState<PushState>(() => initial ?? currentPushState());
  const turnOn = useMutation({ mutationFn: enablePush, onSuccess: setState });

  if (state === 'ios-install') {
    return (
      <Card tone="tint" className="flex gap-3">
        <Icon name="info" className="mt-0.5 shrink-0 text-primary" />
        <p className="text-body">
          To get notifications on iPhone, add Evenly to your Home Screen: tap{' '}
          <span className="font-semibold">Share</span>, then{' '}
          <span className="font-semibold">Add to Home Screen</span>, and open Evenly from there.
        </p>
      </Card>
    );
  }
  if (state === 'denied') {
    return (
      <Card className="flex gap-3">
        <Icon name="info" className="mt-0.5 shrink-0 text-muted" />
        <p className="text-body text-muted">
          Notifications are blocked for Evenly. To get them, allow notifications for this site in
          your browser's settings, then reopen Evenly.
        </p>
      </Card>
    );
  }
  if (state !== 'default') return null;

  return (
    <Card tone="tint" className="flex flex-col gap-3">
      <div>
        <p className="text-heading font-semibold">Get notified on this device</p>
        <p className="text-body text-muted">
          Know when someone adds a bill, pays you, or answers your payment, even when Evenly is
          closed.
        </p>
      </div>
      {turnOn.isError && <FormMessage>{describeError(turnOn.error)}</FormMessage>}
      <Button onClick={() => turnOn.mutate()} disabled={turnOn.isPending}>
        {turnOn.isPending ? 'Turning on…' : 'Turn on notifications'}
      </Button>
    </Card>
  );
}
