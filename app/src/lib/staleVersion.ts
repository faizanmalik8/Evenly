/**
 * After a new version is deployed, a page still running the old version asks for screen files
 * (like ExpenseDetailPage-CGg8uT1I.js) that no longer exist, and the browser says
 * "Failed to fetch dynamically imported module". Reloading gets the new version.
 * We reload at most once a minute, so a real outage can't cause a reload loop.
 */
const KEY = 'evenly:stale-reload-at';
const WAIT_MS = 60_000;

export function isStaleVersionError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError|Loading chunk \S+ failed/i.test(
    text,
  );
}

/** True when we haven't already reloaded for a new version in the last minute. */
export function canReloadForNewVersion(
  storage: Pick<Storage, 'getItem'> = window.sessionStorage,
  now = Date.now(),
): boolean {
  try {
    return now - Number(storage.getItem(KEY) ?? 0) >= WAIT_MS;
  } catch {
    return true;
  }
}

/** Reloads to get the new version. False when we already tried in the last minute. */
export function reloadForNewVersion(
  storage: Pick<Storage, 'getItem' | 'setItem'> = window.sessionStorage,
  now = Date.now(),
  reload: () => void = () => window.location.reload(),
): boolean {
  let last = 0;
  try {
    last = Number(storage.getItem(KEY) ?? 0);
  } catch {
    // storage blocked (private mode): still reload, the 1-minute guard just can't apply
  }
  if (now - last < WAIT_MS) return false;
  try {
    storage.setItem(KEY, String(now));
  } catch {
    // ignore
  }
  reload();
  return true;
}
