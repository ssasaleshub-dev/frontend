import { Capacitor, registerPlugin } from '@capacitor/core';

const AppStart = registerPlugin<{ ready(): Promise<void> }>('AppStart');

/**
 * Android app: the phone's own start logo stays until the first page is really there,
 * so nobody sees a white screen or a second logo.
 */
export function openWhenFirstPageIsReady(): void {
  if (!Capacitor.isNativePlatform()) return;
  const startedAt = Date.now();
  let pageSince = 0;
  const check = () => {
    const root = document.getElementById('root');
    const pageIsThere = !!root?.childElementCount && !root.querySelector('.ssa-loader-root, [data-page-loading]');
    if (pageIsThere && !pageSince) pageSince = Date.now();
    // Saved leads replace the grey boxes within a moment; wait for that, but not for a slow server
    const stillGrey = !!root?.querySelector('.animate-pulse, [class*="skeleton"]');
    const done = pageIsThere && (!stillGrey || Date.now() - pageSince > 700);
    if (done || Date.now() - startedAt > 6000) {
      AppStart.ready().catch(() => {});
      return;
    }
    window.setTimeout(check, 30);
  };
  check();
}
