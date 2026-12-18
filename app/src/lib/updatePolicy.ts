/**
 * When a new version of Evenly has been downloaded, is it safe to switch to it right now?
 * Switching reloads the page, so never do it on a screen where someone may be typing
 * (adding a bill, paying, signing up...). On "safe" screens it happens:
 *   - when the app goes to the background (they come back to the new version), or
 *   - within a few seconds of opening or returning to the app (they barely notice).
 * Otherwise the app shows a small "New version ready" bar and they choose.
 */

/** Screens that only show data: Home, tabs, a group's page, a bill's page, the inbox. */
const SAFE_PATH = /^\/(spending|inbox|profile|welcome|groups\/[^/]+(\/expenses\/[^/]+)?)?\/?$/;

export const JUST_OPENED_MS = 8_000;

export function isSafeToReload(pathname: string): boolean {
  return SAFE_PATH.test(pathname) && !/\/(new|edit)$/.test(pathname);
}

export function shouldApplyUpdateNow(state: {
  pathname: string;
  hidden: boolean;
  /** Milliseconds since the app was opened or last came back to the screen. */
  visibleForMs: number;
}): boolean {
  if (!isSafeToReload(state.pathname)) return false;
  return state.hidden || state.visibleForMs <= JUST_OPENED_MS;
}
