import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { BottomTabs, LoadingState, type TabKey } from '@/components/ui';

/** Tabs shown so far. Friends, Spending and Inbox join in their phases (NOTES.md). */
const ENABLED_TABS: TabKey[] = ['home', 'profile'];

/** Main tab screens: content above, the bottom tab bar fixed below. */
export function TabsLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex flex-1 flex-col pb-20">
        <Suspense fallback={<LoadingState />}>
          <Outlet />
        </Suspense>
      </div>
      <BottomTabs tabs={ENABLED_TABS} className="fixed inset-x-0 bottom-0 mx-auto max-w-app" />
    </div>
  );
}
