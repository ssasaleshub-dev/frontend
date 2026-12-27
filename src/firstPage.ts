import { Capacitor } from '@capacitor/core';

/**
 * Android app: the page the person is waiting for gets the internet connection first.
 * Everything else (chat connection, attendance, bell ...) waits here until that page has its data.
 * In a browser nothing waits.
 */
const LONGEST_WAIT_MS = 4000;

const waiting = new Set<() => void>();
let held = false;
let timer: number | undefined;

/** Call when the app opens or somebody signs in. */
export function holdBackgroundWork(): void {
  if (!Capacitor.isNativePlatform()) return;
  held = true;
  window.clearTimeout(timer);
  timer = window.setTimeout(firstPageHasData, LONGEST_WAIT_MS);
}

/** Call when the first page has its data, or could not get it. */
export function firstPageHasData(): void {
  if (!held) return;
  held = false;
  window.clearTimeout(timer);
  const work = [...waiting];
  waiting.clear();
  work.forEach((run) => run());
}

/** Runs now, or right after the first page has its data. Returns a function that cancels it. */
export function afterFirstPage(run: () => void): () => void {
  if (!held) {
    run();
    return () => {};
  }
  waiting.add(run);
  return () => {
    waiting.delete(run);
  };
}
