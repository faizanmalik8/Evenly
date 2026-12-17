import { useNavigate } from 'react-router-dom';
import { EmptyState, FormMessage, Icon, QueryBoundary } from '@/components/ui';
import { cn } from '@/lib/cn';
import { describeError } from '@/lib/queryClient';
import { useInbox, useMarkRead } from '../hooks';
import { notificationLink, notificationLook, timeAgo } from '../inbox';
import type { AppNotification } from '../types';
import { PushCard } from './PushCard';

const toneClass = {
  primary: 'bg-primary-tint text-primary',
  muted: 'bg-bg text-muted',
  accent: 'bg-pending-bg text-pending',
  rejected: 'bg-rejected-bg text-rejected',
  owed: 'bg-confirmed-bg text-confirmed',
} as const;

/** Figma "Inbox" (F2): every event, newest first; unread ones are tinted with a dot. */
export default function InboxPage() {
  const inbox = useInbox();
  const markRead = useMarkRead();
  const navigate = useNavigate();
  const unread = inbox.data?.filter((n) => !n.is_read).length ?? 0;

  const open = (n: AppNotification) => {
    if (!n.is_read) markRead.mutate([n.id]);
    void navigate(notificationLink(n));
  };

  return (
    <>
      <header className="flex items-center justify-between gap-3 px-4 pt-5 pb-3">
        <h1 className="text-display font-bold">Inbox</h1>
        {unread > 0 && (
          <button
            type="button"
            onClick={() => markRead.mutate(null)}
            disabled={markRead.isPending}
            className="min-h-11 px-1 text-body font-semibold text-primary disabled:opacity-50"
          >
            Mark all read
          </button>
        )}
      </header>
      <main className="flex flex-col gap-3 px-4 pb-8">
        <PushCard />
        {markRead.isError && <FormMessage>{describeError(markRead.error)}</FormMessage>}
        <QueryBoundary
          query={inbox}
          loadingLabel="Loading your inbox…"
          errorTitle="Couldn't load your inbox"
          isEmpty={(list) => list.length === 0}
          empty={
            <EmptyState
              icon="inbox"
              title="Nothing here yet"
              description="New bills, payments and requests in your groups will show up here."
            />
          }
        >
          {(list) => (
            <ul className="flex flex-col gap-3" aria-label="Notifications">
              {list.map((n) => (
                <li key={n.id}>
                  <InboxRow n={n} onOpen={() => open(n)} />
                </li>
              ))}
            </ul>
          )}
        </QueryBoundary>
      </main>
    </>
  );
}

function InboxRow({ n, onOpen }: { n: AppNotification; onOpen: () => void }) {
  const look = notificationLook(n.type);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'flex w-full items-start gap-3 rounded-card border p-4 text-left',
        n.is_read ? 'border-line bg-card shadow-card' : 'border-primary-border bg-primary-tint',
      )}
    >
      <span
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-full',
          n.is_read ? toneClass[look.tone] : 'bg-card text-primary',
        )}
      >
        <Icon name={look.icon} size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-heading font-semibold">{n.title}</span>
        <span className="block text-body text-muted">{n.body}</span>
        <span className="mt-1 block text-caption text-muted">{timeAgo(n.created_at)}</span>
      </span>
      {!n.is_read && (
        <span className="mt-1.5 flex shrink-0 items-center">
          <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
          <span className="sr-only">Unread</span>
        </span>
      )}
    </button>
  );
}
