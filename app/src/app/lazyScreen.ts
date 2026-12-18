import { lazy, type ComponentType } from 'react';

/**
 * A screen loaded on demand (keeps the first load small) that can also be loaded ahead of
 * time: preloadScreens() fetches every screen's code in the background once the app is up,
 * so moving between screens doesn't wait for a file.
 */
const loaders: (() => Promise<unknown>)[] = [];

export function lazyScreen<T extends ComponentType>(load: () => Promise<{ default: T }>) {
  let promise: Promise<{ default: T }> | null = null;
  const once = () =>
    (promise ??= load().catch((e: unknown) => {
      promise = null; // let a later visit try again
      throw e;
    }));
  loaders.push(once);
  return lazy(once);
}

/** Loads every screen's code, a few at a time, when the browser is idle. */
export function preloadScreens() {
  const idle = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 1_500));
  idle(() => {
    const queue = [...loaders];
    const next = (): Promise<void> | undefined =>
      queue.length
        ? queue
            .shift()?.()
            .catch(() => undefined)
            .then(next)
        : undefined;
    void Promise.all([next(), next(), next()]);
  });
}
