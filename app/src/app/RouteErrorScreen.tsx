import { useEffect, useState } from 'react';
import { useRouteError } from 'react-router-dom';
import { ErrorState, LoadingState } from '@/components/ui';
import {
  canReloadForNewVersion,
  isStaleVersionError,
  reloadForNewVersion,
} from '@/lib/staleVersion';

/**
 * Shown instead of React Router's developer error page when a screen crashes.
 * If the crash is an old version asking for files a new deploy removed, it reloads by itself.
 */
export function RouteErrorScreen() {
  const error = useRouteError();
  const stale = isStaleVersionError(error);
  // decided once, before the reload is recorded, so the screen doesn't flip after the effect
  const [reloading] = useState(() => stale && canReloadForNewVersion());

  useEffect(() => {
    if (reloading) reloadForNewVersion();
  }, [reloading]);

  if (reloading) return <LoadingState label="Getting the latest version of Evenly…" />;

  return (
    <main className="mx-auto flex min-h-dvh max-w-app flex-col justify-center bg-bg px-4">
      <ErrorState
        title={stale ? 'Evenly was updated' : 'Something went wrong'}
        description={
          stale
            ? "This screen couldn't load because a newer version is out. Reload to get it."
            : 'This screen hit a problem. Reload to try again. Your data is safe.'
        }
        onRetry={() => window.location.reload()}
      />
    </main>
  );
}
