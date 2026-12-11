import { Outlet } from 'react-router-dom';
import { OfflineBanner } from '@/components/ui';
import { useOnline } from '@/lib/useOnline';

/** Mobile-width column used by every screen, with the offline banner on top. */
export function AppLayout() {
  const online = useOnline();
  return (
    <div className="mx-auto flex min-h-dvh max-w-app flex-col bg-bg">
      {!online && <OfflineBanner />}
      <Outlet />
    </div>
  );
}
