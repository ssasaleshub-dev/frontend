import reminderToneService from '../services/api/reminderToneService';
import { playIPhoneNotificationSound } from './appleSound';

/** Remembers the chosen tone so a reminder can play instantly, without waiting on the network. */
const CACHE_KEY = 'ssa_reminder_tone_url';
/** A reminder sound should be short, even if a whole song was uploaded. */
const MAX_PLAY_MS = 15000;

let current: HTMLAudioElement | null = null;
let stopTimer: ReturnType<typeof setTimeout> | null = null;

export function cacheReminderToneUrl(url: string | null | undefined): void {
  try {
    if (url) localStorage.setItem(CACHE_KEY, url);
    else localStorage.removeItem(CACHE_KEY);
  } catch {
    // storage unavailable
  }
}

/** Re-reads this user's tone from the server (after sign-in and after changes). */
export async function refreshReminderTone(): Promise<void> {
  try {
    const pref = await reminderToneService.getPreference();
    cacheReminderToneUrl(pref?.tone?.url);
  } catch {
    // keep whatever was cached
  }
}

export function stopTone(): void {
  if (stopTimer) clearTimeout(stopTimer);
  stopTimer = null;
  if (current) {
    current.pause();
    current = null;
  }
}

/** Plays an audio URL, replacing anything already playing. */
export function playTone(url: string, onEnd?: () => void): Promise<void> {
  stopTone();
  const audio = new Audio(url);
  current = audio;
  const finish = () => {
    if (current === audio) stopTone();
    onEnd?.();
  };
  audio.onended = finish;
  stopTimer = setTimeout(finish, MAX_PLAY_MS);
  return audio.play();
}

/** The sound for a due reminder: the chosen tone, or the built-in chime if none can play. */
export function playReminderSound(): void {
  let url: string | null = null;
  try {
    url = localStorage.getItem(CACHE_KEY);
  } catch {
    url = null;
  }
  if (!url) {
    playIPhoneNotificationSound();
    return;
  }
  playTone(url).catch((err) => {
    // AbortError: a second reminder restarted the sound, so something is already playing.
    if (err?.name !== 'AbortError') playIPhoneNotificationSound();
  });
  // The admin may have changed or removed this tone; pick that up for next time.
  void refreshReminderTone();
}
