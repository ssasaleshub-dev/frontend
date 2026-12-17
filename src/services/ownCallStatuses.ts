import { useEffect, useState } from 'react';
import axiosClient from './api/axiosClient';

/**
 * Call statuses a person added for themselves. The list is kept on their account, so only they get
 * the choice and the filter. On a lead the status is saved like any other call result.
 */
const SETTING_KEY = 'call_statuses';
const CHANGED = 'ssa-call-statuses-changed';
export const MAX_OWN_STATUSES = 20;
export const MAX_STATUS_LENGTH = 30;

const storageKey = (login: string) => `ssa_call_statuses:${login}`;

const clean = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [];

function read(login: string): string[] {
  try {
    return clean(JSON.parse(localStorage.getItem(storageKey(login)) || '[]'));
  } catch {
    return [];
  }
}

/** Keeps the list stored on the account as this device's copy. */
export function importOwnCallStatuses(login: string, saved: unknown): void {
  try {
    localStorage.setItem(storageKey(login), JSON.stringify(clean(saved)));
  } catch {
    // Storage blocked: only the ready-made statuses are offered
  }
}

/** Brackets, bars and line breaks separate notes from each other, so they cannot be part of a name. */
export const cleanStatusName = (text: string) =>
  text.replace(/[[\]|\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_STATUS_LENGTH).trim();

/** Changes the list on the account itself, so statuses added on another device are never overwritten. */
async function change(login: string, edit: (list: string[]) => string[]): Promise<void> {
  const all: any = await axiosClient.get('/api/user-settings');
  const next = edit(clean(all?.[SETTING_KEY]));
  await axiosClient.put(`/api/user-settings/${SETTING_KEY}`, { value: next });
  importOwnCallStatuses(login, next);
  window.dispatchEvent(new Event(CHANGED));
}

export const addOwnCallStatus = (login: string, name: string) =>
  change(login, (list) => (list.some((s) => s.toLowerCase() === name.toLowerCase()) ? list : [...list, name]));

export const removeOwnCallStatus = (login: string, name: string) =>
  change(login, (list) => list.filter((s) => s.toLowerCase() !== name.toLowerCase()));

export function useOwnCallStatuses(login: string): string[] {
  const [list, setList] = useState<string[]>(() => read(login));
  useEffect(() => {
    const reload = () => setList(read(login));
    reload();
    window.addEventListener('ssa-settings-loaded', reload);
    window.addEventListener(CHANGED, reload);
    return () => {
      window.removeEventListener('ssa-settings-loaded', reload);
      window.removeEventListener(CHANGED, reload);
    };
  }, [login]);
  return list;
}
