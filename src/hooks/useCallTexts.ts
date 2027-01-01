import { useCallback, useEffect, useRef, useState } from 'react';
import axiosClient from '../services/api/axiosClient';

/** What was said in one recorded call, in English; written by the server some minutes after the recording is saved. */
export interface CallText {
  callId: number;
  endedAt?: string | null;
  agentName?: string | null;
  text: string;
  /** Corrected by hand */
  edited?: boolean;
  /** A few points about the call, one per line; made from the text a little later. None for a short text. */
  summary?: string | null;
}

/** From the server, and WRITING, OFF or ERROR after a press of the button. */
export type CallTextState = 'NONE' | 'WAITING' | 'LIMIT' | 'RETRY' | 'DONE' | 'EMPTY' | 'DELETED' | 'SKIPPED' | 'FAILED' | 'WRITING' | 'OFF' | 'ERROR';

export interface CallTexts {
  /** Newest first */
  texts: CallText[];
  /** By call; empty when the server does not tell them */
  states: Record<string, CallTextState>;
  /** Have this call written down now */
  ask: (callId: string | number) => void;
  /** Correct a text by hand, or take it away. True when the server has done it. */
  save: (callId: number, text: string) => Promise<boolean>;
  remove: (callId: number) => Promise<boolean>;
}

const LOOK_OFTEN_MS = 5 * 60 * 1000;

/** The texts of a lead's calls. Apart from the calls themselves: when they cannot be loaded, only they are missing. */
export function useCallTexts(leadId?: string | number | null): CallTexts {
  const [texts, setTexts] = useState<CallText[]>([]);
  const [states, setStates] = useState<Record<string, CallTextState>>({});
  const askNow = useRef<(callId: string) => void>(() => { });
  const look = useRef<() => void>(() => { });

  useEffect(() => {
    setTexts([]);
    setStates({});
    if (!leadId) return;
    const url = `/api/leads/${leadId}/call-texts`;
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pressed = new Map<string, number>(); // call, and until when the page looks often; Infinity until the server has answered
    const told = new Map<string, CallTextState>(); // what went wrong with a press; stays until the next press or the text
    const setState = (callId: string, state: CallTextState) => setStates((all) => ({ ...all, [callId]: state }));

    const load = () => {
      clearTimeout(timer);
      axiosClient
        .get<{ texts?: CallText[]; waiting?: boolean; states?: Record<string, CallTextState> | null }>(url)
        .then((res) => {
          if (!current) return;
          const list = (Array.isArray(res?.texts) ? res.texts : []).filter((c) => typeof c?.text === 'string' && c.text);
          // Nothing yet, or the server is busy: what is already shown stays
          setTexts((shown) => (list.length || !res?.waiting ? list : shown));
          if (res?.states) {
            const now = { ...res.states };
            for (const [callId, end] of pressed) {
              if (end === Infinity || (now[callId] === 'WAITING' && Date.now() < end)) now[callId] = 'WRITING';
              else pressed.delete(callId);
            }
            for (const [callId, state] of told) if (now[callId] !== 'DONE') now[callId] = state;
            setStates(now);
          }
          clearTimeout(timer);
          if (pressed.size) timer = setTimeout(load, 4000);
          else if (res?.waiting) timer = setTimeout(load, 60000);
        })
        .catch(() => {
          if (!current) return;
          for (const [callId, end] of pressed) {
            if (Date.now() < end) continue;
            pressed.delete(callId);
            setState(callId, 'ERROR');
          }
          clearTimeout(timer);
          if (pressed.size) timer = setTimeout(load, 4000);
        });
    };

    askNow.current = (callId) => {
      pressed.set(callId, Infinity);
      told.delete(callId);
      setState(callId, 'WRITING');
      const stop = (state: CallTextState) => {
        pressed.delete(callId);
        told.set(callId, state);
        if (current) setState(callId, state);
      };
      axiosClient
        .post<{ state?: CallTextState }>(`${url}/${callId}`)
        .then((res) => {
          if (!current) return;
          if (res?.state !== 'WAITING' && res?.state !== 'DONE') return stop(res?.state || 'ERROR');
          pressed.set(callId, Date.now() + LOOK_OFTEN_MS);
          clearTimeout(timer);
          timer = setTimeout(load, res.state === 'DONE' ? 0 : 3000);
        })
        .catch(() => stop('ERROR'));
    };

    look.current = load;
    load();
    window.addEventListener('ssa-call-logs-updated', load);
    window.addEventListener('app:pull-to-refresh', load);
    return () => {
      current = false;
      clearTimeout(timer);
      window.removeEventListener('ssa-call-logs-updated', load);
      window.removeEventListener('app:pull-to-refresh', load);
    };
  }, [leadId]);

  const ask = useCallback((callId: string | number) => askNow.current(String(callId)), []);

  const save = useCallback(async (callId: number, text: string) => {
    const res = await axiosClient.put<{ state?: CallTextState }>(`/api/leads/${leadId}/call-texts/${callId}`, { text }).catch(() => null);
    if (res?.state !== 'DONE') return false;
    setTexts((all) => all.map((c) => (c.callId === callId ? { ...c, text, edited: true, summary: null } : c)));
    look.current(); // its new summary comes within minutes
    return true;
  }, [leadId]);

  const remove = useCallback(async (callId: number) => {
    const res = await axiosClient.delete<{ state?: CallTextState }>(`/api/leads/${leadId}/call-texts/${callId}`).catch(() => null);
    if (res?.state !== 'DELETED') return false;
    setTexts((all) => all.filter((c) => c.callId !== callId));
    setStates((all) => ({ ...all, [callId]: 'DELETED' }));
    return true;
  }, [leadId]);

  return { texts, states, ask, save, remove };
}
