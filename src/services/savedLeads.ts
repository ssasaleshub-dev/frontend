import { Capacitor } from '@capacitor/core';
import { STORAGE_KEYS } from '../config/constants';
import type { Lead, LeadAnalytics } from '../types';

/**
 * The last leads list this person saw, so a page can show it at once while the new list downloads.
 * Kept in memory, and in the Android app also on the phone (for the next start). Removed at sign-out.
 */
interface SavedLeads {
  login: string;
  at: number;
  leads: Lead[];
  analytics?: LeadAnalytics | null;
}

const DB_NAME = 'ssa_saved_leads';
const STORE = 'leads';
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const SAVE_DELAY_MS = 1500; // the page is drawn first, then the phone saves

let memory: SavedLeads | null = null;
let changes = 0; // goes up when a lead is changed here: the copy from before is then too old to show
let saveTimer: number | undefined;

const onPhone = () => Capacitor.isNativePlatform() && typeof indexedDB !== 'undefined';

function currentLogin(): string {
  try {
    return String(JSON.parse(localStorage.getItem(STORAGE_KEYS.USER) || 'null')?.login || '').toLowerCase();
  } catch {
    return '';
  }
}

function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open(DB_NAME, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => resolve(undefined);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction(STORE, mode);
          const request = run(tx.objectStore(STORE));
          tx.oncomplete = () => {
            db.close();
            resolve(request.result);
          };
          tx.onerror = tx.onabort = () => {
            db.close();
            resolve(undefined);
          };
        } catch {
          db.close();
          resolve(undefined);
        }
      };
    } catch {
      resolve(undefined);
    }
  });
}

/** The saved list of the signed-in person, or null when there is none. */
export async function readSavedLeads(): Promise<SavedLeads | null> {
  const login = currentLogin();
  if (!login) return null;
  if (memory) return memory.login === login ? memory : null;
  if (changes > 0 || !onPhone()) return null;
  const saved = await withStore<SavedLeads>('readonly', (store) => store.get('last'));
  if (memory || changes > 0 || currentLogin() !== login) return null;
  if (!saved || saved.login !== login || !Array.isArray(saved.leads) || Date.now() - saved.at > MAX_AGE_MS) return null;
  return saved;
}

function saveOnPhoneSoon(): void {
  if (!onPhone()) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const copy = memory;
    if (copy && copy.login === currentLogin()) withStore('readwrite', (store) => store.put(copy, 'last'));
  }, SAVE_DELAY_MS);
}

/** Remembers a full list when its download ends. Call it before the download starts. */
export function leadsDownloadStarted(): (leads: Lead[]) => void {
  const login = currentLogin();
  const changesAtStart = changes;
  return (leads) => {
    if (!login || login !== currentLogin() || changesAtStart !== changes || !Array.isArray(leads)) return;
    memory = { login, at: Date.now(), leads, analytics: memory?.login === login ? memory.analytics : null };
    saveOnPhoneSoon();
  };
}

export function rememberAnalytics(analytics: LeadAnalytics): void {
  if (!memory || memory.login !== currentLogin()) return;
  memory = { ...memory, analytics };
  saveOnPhoneSoon();
}

const HOME_COUNTS_KEY = 'ssa_home_counts';

/** The numbers of the staff home page, kept so the next start shows them at once while new ones load. */
export function saveHomeCounts(analytics: LeadAnalytics): void {
  const login = currentLogin();
  if (!login) return;
  try {
    localStorage.setItem(HOME_COUNTS_KEY, JSON.stringify({ login, at: Date.now(), analytics }));
  } catch {
    // Storage full or blocked: the page still loads its numbers from the server
  }
}

export function readHomeCounts(): LeadAnalytics | null {
  try {
    const saved = JSON.parse(localStorage.getItem(HOME_COUNTS_KEY) || 'null');
    if (!saved?.analytics || saved.login !== currentLogin() || Date.now() - saved.at > MAX_AGE_MS) return null;
    return saved.analytics;
  } catch {
    return null;
  }
}

/** A lead was changed from this device. */
export function savedLeadsOutdated(): void {
  changes += 1;
  memory = null;
}

/** Sign-out: nothing may stay on the device. */
export function clearSavedLeads(): void {
  window.clearTimeout(saveTimer);
  savedLeadsOutdated();
  try {
    localStorage.removeItem(HOME_COUNTS_KEY);
  } catch {
    // Nothing stored
  }
  if (onPhone()) withStore('readwrite', (store) => store.clear());
}
