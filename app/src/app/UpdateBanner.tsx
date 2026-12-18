import { useSyncExternalStore } from 'react';
import { appUpdate } from '@/lib/appUpdate';

/** "New version ready" bar, shown when the update couldn't be applied at a quiet moment. */
export function UpdateBanner() {
  const ready = useSyncExternalStore(appUpdate.subscribe, appUpdate.isReady, () => false);
  if (!ready) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 bg-primary-tint px-4 py-2 text-small font-medium text-ink"
    >
      <span>A new version of Evenly is ready.</span>
      <button
        type="button"
        onClick={appUpdate.applyNow}
        className="min-h-11 shrink-0 rounded-full bg-primary px-4 text-small font-semibold text-white"
      >
        Update
      </button>
    </div>
  );
}
