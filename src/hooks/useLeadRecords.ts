import { useCallback, useEffect, useState } from 'react';
import axiosClient from '../services/api/axiosClient';

export interface LeadDocument {
  id: string;
  name: string;
  docType: string;
  url: string;
  uploadedAt: string;
  size?: number | null;
}

export interface LeadEmail {
  id: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  sentAt: string;
}

interface Kinds {
  documents: LeadDocument;
  emails: LeadEmail;
}
type Kind = keyof Kinds;
type LeadId = string | number | null | undefined;

/** Earlier versions kept the lists here, only in the browser of the person who added them. */
const OLD_KEY: Record<Kind, string> = { documents: 'ssa_lead_docs_', emails: 'ssa_lead_emails_' };

function readOld<K extends Kind>(kind: K, leadId: LeadId): Kinds[K][] {
  try {
    const list = leadId ? JSON.parse(localStorage.getItem(OLD_KEY[kind] + leadId) || '[]') : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeOld<K extends Kind>(kind: K, leadId: LeadId, list: Kinds[K][]) {
  try {
    if (list.length) localStorage.setItem(OLD_KEY[kind] + leadId, JSON.stringify(list));
    else localStorage.removeItem(OLD_KEY[kind] + leadId);
  } catch {
    // storage unavailable or full
  }
}

const address = (kind: Kind, leadId: LeadId) => `/api/leads/${leadId}/${kind}`;

const asList = <K extends Kind>(answer: unknown): Kinds[K][] => {
  if (!Array.isArray(answer)) throw new Error('The server did not answer.');
  return answer.map((r) => ({ ...r, id: String(r.id) }));
};

/** The server leaves out what the lead already has, and answers with the whole list. */
export const addLeadRecords = async <K extends Kind>(kind: K, leadId: LeadId, list: Kinds[K][]): Promise<Kinds[K][]> =>
  asList<K>(await axiosClient.post(address(kind, leadId), list.map((r) => ({ ...r, id: undefined }))));

/** The list of a lead, newest first. What only this browser has is given to the server on the way, so that everyone sees it. */
export async function loadLeadRecords<K extends Kind>(kind: K, leadId: LeadId): Promise<Kinds[K][]> {
  const old = readOld(kind, leadId);
  if (old.length) {
    try {
      const all = await addLeadRecords(kind, leadId, old);
      writeOld(kind, leadId, readOld(kind, leadId).filter((r) => !old.some((o) => o.id === r.id)));
      return all;
    } catch {
      // Stays in this browser and is tried again next time
    }
  }
  return [...old, ...asList<K>(await axiosClient.get(address(kind, leadId)))];
}

/** The documents or the sent emails of a lead. */
export function useLeadRecords<K extends Kind>(kind: K, leadId: LeadId) {
  const [list, setList] = useState<Kinds[K][]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [again, setAgain] = useState(0);

  useEffect(() => {
    setList(readOld(kind, leadId));
    setState('loading');
  }, [kind, leadId]);

  useEffect(() => {
    let current = true;
    let loadedAt = 0;
    const load = () => {
      if (!leadId) return;
      loadedAt = Date.now();
      loadLeadRecords(kind, leadId)
        .then((all) => {
          if (!current) return;
          setList(all);
          setState('ready');
        })
        .catch(() => current && setState((now) => (now === 'ready' ? now : 'failed')));
    };
    // Links to documents end after some hours: back on a page that was left open, they are asked for anew
    const back = () => document.visibilityState === 'visible' && Date.now() - loadedAt > 60 * 60 * 1000 && load();
    load();
    window.addEventListener('app:pull-to-refresh', load);
    document.addEventListener('visibilitychange', back);
    return () => {
      current = false;
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('app:pull-to-refresh', load);
    };
  }, [kind, leadId, again]);

  const reload = useCallback(() => setAgain((n) => n + 1), []);

  const add = useCallback(async (record: Kinds[K]) => setList(await addLeadRecords(kind, leadId, [record])), [kind, leadId]);

  const remove = useCallback(async (id: string) => setList(asList<K>(await axiosClient.delete(`${address(kind, leadId)}/${id}`))), [kind, leadId]);

  /** For what already happened but could not be saved: kept in this browser until the server takes it. */
  const keepHere = useCallback(
    (record: Kinds[K]) => {
      writeOld(kind, leadId, [record, ...readOld(kind, leadId)]);
      setList((now) => [record, ...now]);
    },
    [kind, leadId]
  );

  return { list, state, reload, add, remove, keepHere };
}
