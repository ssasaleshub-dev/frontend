import { useEffect, useState } from 'react';
import axiosClient from '../services/api/axiosClient';

/** What was said in one recorded call, in English; written by the server some minutes after the recording is saved. */
export interface CallText {
  callId: number;
  endedAt?: string | null;
  agentName?: string | null;
  text: string;
}

/** The texts of a lead's calls, newest first. Apart from the calls themselves: when they cannot be loaded, only they are missing. */
export function useCallTexts(leadId?: string | number | null): CallText[] {
  const [texts, setTexts] = useState<CallText[]>([]);

  useEffect(() => {
    setTexts([]);
    if (!leadId) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      clearTimeout(timer);
      axiosClient
        .get<{ texts?: CallText[]; waiting?: boolean }>(`/api/leads/${leadId}/call-texts`)
        .then((res) => {
          if (!current) return;
          const list = (Array.isArray(res?.texts) ? res.texts : []).filter((c) => typeof c?.text === 'string' && c.text);
          // Nothing yet, or the server is busy: what is already shown stays
          setTexts((shown) => (list.length || !res?.waiting ? list : shown));
          clearTimeout(timer);
          if (res?.waiting) timer = setTimeout(load, 60000);
        })
        .catch(() => { });
    };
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

  return texts;
}
