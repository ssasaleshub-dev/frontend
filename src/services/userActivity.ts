import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { afterFirstPage } from '../firstPage';
import axiosClient from './api/axiosClient';

/* Tells the server who is using the CRM and with which app version, for the Users page */

const EVERY_MS = 2 * 60 * 1000;
const isApp = Capacitor.getPlatform() === 'android';

/** One after the other, so nothing sent before a sign-out can arrive after it */
let queue: Promise<unknown> = Promise.resolve();

function send(path = '') {
  // Read now: signing out clears the saved sign-in before the request really goes out
  const headers = { Authorization: `Bearer ${localStorage.getItem('id_token')}` };
  queue = queue
    .then(async () => {
      const appVersion = isApp ? (await CapacitorApp.getInfo()).version : undefined;
      await axiosClient.post(`/api/user-activity${path}`, { appVersion }, { headers });
    })
    .catch(() => {});
}

/** For as long as somebody is signed in: tells the server at once, then at most every 2 minutes while they use the CRM. */
export function watchUserActivity(): () => void {
  let sentAt = 0;
  const used = () => {
    if (document.hidden || Date.now() - sentAt < EVERY_MS) return;
    sentAt = Date.now();
    send();
  };
  const cancel = afterFirstPage(used);
  window.addEventListener('pointerdown', used, true);
  window.addEventListener('keydown', used, true);
  document.addEventListener('visibilitychange', used);
  return () => {
    cancel();
    window.removeEventListener('pointerdown', used, true);
    window.removeEventListener('keydown', used, true);
    document.removeEventListener('visibilitychange', used);
  };
}

/** Call before the saved sign-in is cleared. */
export function signedOutOfApp(): void {
  if (isApp) send('/app-sign-out');
}
