import axiosClient from './api/axiosClient';

/**
 * Each person's own app settings (appearance, board layout ...) live in the database, so they follow
 * the user to any phone or computer. The browser keeps a copy so the screen looks right straight away.
 */

const timers: Record<string, ReturnType<typeof setTimeout>> = {};
let signedIn = false;
let loaded = false;

/** True once the account's settings have really been read (not when the server could not be reached). */
export const userSettingsLoaded = () => loaded;

export async function loadUserSettings(): Promise<Record<string, any>> {
  signedIn = true;
  loaded = false;
  try {
    const all = await axiosClient.get('/api/user-settings');
    loaded = true;
    return all && typeof all === 'object' ? (all as Record<string, any>) : {};
  } catch {
    return {};
  }
}

/** Saves one setting to the user's account a moment after the last change. */
export function saveUserSetting(key: string, value: unknown): void {
  if (!signedIn) return;
  clearTimeout(timers[key]);
  timers[key] = setTimeout(() => {
    axiosClient.put(`/api/user-settings/${key}`, { value }).catch(() => {
      // Offline or server busy: the copy on this device still works and is sent with the next change
    });
  }, 500);
}

export function stopUserSettingsSync(): void {
  signedIn = false;
  loaded = false;
  Object.values(timers).forEach(clearTimeout);
}
