import { Suspense, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { LoadingState, OfflineBanner } from '@/components/ui';
import { useOnline } from '@/lib/useOnline';
import { preloadScreens } from './lazyScreen';
import { UpdateBanner } from './UpdateBanner';

/** Mobile-width column used by every screen, with the offline banner on top. */
export function AppLayout() {
  const online = useOnline();
  useEffect(() => preloadScreens(), []);
  return (
    <div className="mx-auto flex min-h-dvh max-w-app flex-col bg-bg">
      {!online && <OfflineBanner />}
      <UpdateBanner />
      <Suspense fallback={<LoadingState />}>
        <Outlet />
      </Suspense>
    </div>
  );
}
