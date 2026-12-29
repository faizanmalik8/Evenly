import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { BottomTabs, LoadingState, type TabKey } from '@/components/ui';
import {
  useInboxLiveUpdates,
  useRefreshPushOnStart,
  useUnreadCount,
} from '@/features/notifications/hooks';
import { useUserId } from '@/features/profile/hooks';

/** Primary bottom tabs (NOTES.md 2026-12-29: People is the second tab). */
const ENABLED_TABS: TabKey[] = ['home', 'people', 'spending', 'inbox', 'profile'];

/** Main tab screens: content above, the bottom tab bar fixed below. */
export function TabsLayout() {
  const me = useUserId();
  const unread = useUnreadCount();
  useInboxLiveUpdates(me);
  useRefreshPushOnStart(me);
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex flex-1 flex-col pb-20">
        <Suspense fallback={<LoadingState />}>
          <Outlet />
        </Suspense>
      </div>
      <BottomTabs
        tabs={ENABLED_TABS}
        hasUnread={(unread.data ?? 0) > 0}
        className="fixed inset-x-0 bottom-0 mx-auto max-w-app"
      />
    </div>
  );
}
