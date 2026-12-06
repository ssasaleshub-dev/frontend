import reminderToneService from '../services/api/reminderToneService';
import { playIPhoneNotificationSound } from './appleSound';

/** Remembers the chosen tone so a reminder can play instantly, without waiting on the network. */
const CACHE_KEY = 'ssa_reminder_tone_url';
/** A reminder sound should be short, even if a whole song was uploaded. */
const MAX_PLAY_MS = 15000;

let current: HTMLAudioElement | null = null;
let currentOnEnd: (() => void) | null = null;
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
    const prev = current;
    current = null;
    prev.onended = null;
    try {
      prev.pause();
      prev.currentTime = 0;
    } catch {
      // ignore media reset errors
    }
  }
  if (currentOnEnd) {
    const cb = currentOnEnd;
    currentOnEnd = null;
    cb();
  }
}

/** Plays an audio URL, replacing anything already playing. */
export async function playTone(url: string, onEnd?: () => void): Promise<void> {
  stopTone();
  const audio = new Audio(url);
  current = audio;
  currentOnEnd = onEnd || null;
  const finish = () => {
    if (current === audio) {
      stopTone();
    }
  };
  audio.onended = finish;
  stopTimer = setTimeout(finish, MAX_PLAY_MS);
  try {
    await audio.play();
    // If stopTone() or another playTone() ran before audio.play() resolved, halt immediately
    if (current !== audio) {
      audio.pause();
    }
  } catch (err) {
    if (current === audio) {
      stopTone();
    }
    throw err;
  }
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

let alarmActive = false;
let alarmAudio: HTMLAudioElement | null = null;
let alarmTimer: ReturnType<typeof setInterval> | null = null;
let unlockHandler: (() => void) | null = null;
let alarmLimit: ReturnType<typeof setTimeout> | null = null;
/** An unattended desk must not ring forever. The popup stays; only the sound stops. */
const MAX_ALARM_MS = 60 * 1000;

function clearUnlockListener(): void {
  if (unlockHandler && typeof window !== 'undefined') {
    window.removeEventListener('pointerdown', unlockHandler, true);
    window.removeEventListener('keydown', unlockHandler, true);
    unlockHandler = null;
  }
}

/** Stops the continuous modal reminder alarm loop immediately. */
export function stopReminderAlarmLoop(): void {
  alarmActive = false;
  clearUnlockListener();
  if (alarmLimit) {
    clearTimeout(alarmLimit);
    alarmLimit = null;
  }
  if (alarmTimer) {
    clearInterval(alarmTimer);
    alarmTimer = null;
  }
  if (alarmAudio) {
    try {
      alarmAudio.loop = false;
      alarmAudio.pause();
      alarmAudio.currentTime = 0;
    } catch {
      // ignore reset errors
    }
    alarmAudio = null;
  }
}

/**
 * Plays the user's selected reminder tone continuously in a loop (or repeats the built-in chime)
 * until `stopReminderAlarmLoop()` is called manually by clicking a modal button.
 */
export function startReminderAlarmLoop(): void {
  stopReminderAlarmLoop();
  stopTone();
  alarmActive = true;
  alarmLimit = setTimeout(stopReminderAlarmLoop, MAX_ALARM_MS);

  let url: string | null = null;
  try {
    url = localStorage.getItem(CACHE_KEY);
  } catch {
    url = null;
  }

  const startChimeLoop = () => {
    if (!alarmActive) return;
    if (alarmTimer) {
      clearInterval(alarmTimer);
      alarmTimer = null;
    }
    try {
      playIPhoneNotificationSound();
    } catch {}
    alarmTimer = setInterval(() => {
      if (!alarmActive) return;
      try {
        playIPhoneNotificationSound();
      } catch {}
    }, 2600);
  };

  const startCustomAudio = (toneUrl: string) => {
    if (!alarmActive) return;
    const audio = new Audio(toneUrl);
    audio.loop = true;
    alarmAudio = audio;
    audio
      .play()
      .then(() => {
        if (!alarmActive || alarmAudio !== audio) {
          audio.pause();
        }
      })
      .catch(() => {
        if (alarmAudio === audio) {
          alarmAudio = null;
        }
        // Fallback to WebAudio chime loop and unlock custom audio on first gesture if autoplay blocked
        startChimeLoop();
        if (!unlockHandler && typeof window !== 'undefined') {
          unlockHandler = () => {
            clearUnlockListener();
            if (!alarmActive) return;
            if (alarmTimer) {
              clearInterval(alarmTimer);
              alarmTimer = null;
            }
            startCustomAudio(toneUrl);
          };
          window.addEventListener('pointerdown', unlockHandler, true);
          window.addEventListener('keydown', unlockHandler, true);
        }
      });
  };

  if (url) {
    startCustomAudio(url);
  } else {
    startChimeLoop();
  }

  void refreshReminderTone();
}
