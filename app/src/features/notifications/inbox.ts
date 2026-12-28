import type { IconName } from '@/components/ui/Icon';
import type { AppNotification, NotificationType } from './types';

const PEOPLE_URL = /^\/people\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The screen a notification opens. Only links inside this app's group screens, exact
 * /people/<uuid> screens, or exact Home ('/') are followed, so a stored url can never send the
 * user somewhere else. Falls back to the group, then Home.
 */
export function notificationLink(n: Pick<AppNotification, 'data'>): string {
  const { url, group_id } = n.data ?? {};
  if (
    typeof url === 'string' &&
    (url === '/' ||
      /^\/groups\/[0-9a-f-]{36}(\/[A-Za-z0-9/_-]*)?(\?[A-Za-z0-9=&_-]*)?$/.test(url) ||
      PEOPLE_URL.test(url))
  ) {
    return url;
  }
  if (typeof group_id === 'string' && /^[0-9a-f-]{36}$/.test(group_id))
    return `/groups/${group_id}`;
  return '/';
}

/** "Just now", "10 mins ago", "1 hour ago", "Yesterday", "3 days ago", then the date. */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return '';
  const mins = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return mins === 1 ? '1 min ago' : `${mins} mins ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
    .format(then)
    .replace(/Sept/, 'Sep');
}

type Look = { icon: IconName; tone: 'primary' | 'muted' | 'accent' | 'rejected' | 'owed' };

const looks: Record<NotificationType, Look> = {
  member_joined: { icon: 'group', tone: 'muted' },
  expense_added: { icon: 'factCheck', tone: 'primary' },
  change_requested: { icon: 'factCheck', tone: 'accent' },
  change_approved: { icon: 'check', tone: 'owed' },
  change_rejected: { icon: 'close', tone: 'rejected' },
  payment_sent: { icon: 'wallet', tone: 'primary' },
  payment_confirmed: { icon: 'check', tone: 'owed' },
  payment_rejected: { icon: 'close', tone: 'rejected' },
  balance_overdue: { icon: 'info', tone: 'accent' },
  settlement_sent: { icon: 'wallet', tone: 'primary' },
  settlement_confirmed: { icon: 'check', tone: 'owed' },
  settlement_rejected: { icon: 'close', tone: 'rejected' },
  settlement_outdated: { icon: 'info', tone: 'accent' },
  member_added: { icon: 'group', tone: 'primary' },
  members_added_summary: { icon: 'group', tone: 'muted' },
  member_removed: { icon: 'group', tone: 'rejected' },
  member_declined_group: { icon: 'group', tone: 'muted' },
  share_changed: { icon: 'factCheck', tone: 'accent' },
};

/** Icon for a row; unknown types (added later) get a neutral look. */
export function notificationLook(type: string): Look {
  return looks[type as NotificationType] ?? { icon: 'inbox', tone: 'muted' };
}
