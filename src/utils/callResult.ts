import type { Lead } from '../types';

export interface CallResult {
  /** Name used inside the app */
  value: string;
  label: string;
  /** Text saved in the notes for a new result */
  saveAs?: string;
  /** Other texts (lower case) older versions saved for the same result */
  older?: string[];
  main?: boolean;
  /** Saved exactly as its label */
  plain?: boolean;
  color: string;
}

const GREY = 'text-slate-600';

/**
 * The call status is only for staff to sort their calls. It is separate from the lead status
 * (New Lead, Contacted, Qualified, Lost ...) and never changes it.
 *
 * Call results are saved in the lead's notes as "[Call Outcome: ...]", one per call, newest last.
 */
export const CALL_RESULTS: CallResult[] = [
  { value: 'interested', label: 'Interested', saveAs: 'Interested', older: ['highly interested candidate'], main: true, color: 'text-emerald-700' },
  { value: 'not interested', label: 'Not interested', saveAs: 'Not interested', older: ['not interested / lost'], main: true, color: 'text-red-600' },
  { value: 'not answered', label: 'RNR', saveAs: 'Not answered', older: ['ringing / no answer'], main: true, color: 'text-amber-700' },
  { value: 'busy', label: 'Busy', saveAs: 'Busy', older: ['busy / declined'], color: GREY },
  { value: 'switched off', label: 'Switched off', saveAs: 'Switched off / not reachable', color: GREY },
  { value: 'wrong number', label: 'Wrong number', saveAs: 'Wrong number', color: GREY },
  {
    value: 'connected',
    label: 'Spoke to customer',
    saveAs: 'Spoke to customer',
    older: ['connected & qualified', 'connected & spoke with candidate', 'spoke to the customer'],
    color: GREY,
  },
  { value: 'after call back', label: 'After call back', plain: true, color: GREY },
  { value: 'consult call back', label: 'Consult call back', plain: true, color: GREY },
  { value: 'already applied uk', label: 'Already applied UK', plain: true, color: GREY },
  { value: "didn't connect", label: "Didn't connect", plain: true, color: GREY },
  { value: 'callback requested', label: 'Call back later', color: GREY },
];

/** The ready-made result a saved text stands for. Whole texts are compared, so "Busy till June" is not "Busy". */
export function findCallResult(saved: string): CallResult | undefined {
  const text = saved.trim().toLowerCase().replace(/’/g, "'");
  if (text.startsWith('callback requested')) return CALL_RESULTS.find((r) => r.value === 'callback requested');
  return CALL_RESULTS.find(
    (r) => text === r.value || text === r.label.toLowerCase() || text === r.saveAs?.toLowerCase() || r.older?.includes(text)
  );
}

/** Name used inside the app for a status that somebody added */
export const ownStatusValue = (label: string) => `own:${label.trim().toLowerCase()}`;

/** The result of the last call, or undefined when no call result was saved yet. */
export function lastCallResult(lead: Pick<Lead, 'notes'>): CallResult | undefined {
  const all = (lead.notes || '').match(/\[call outcome:\s*[^\]]+/gi);
  if (!all) return undefined;
  const text = all[all.length - 1].replace(/^\[call outcome:\s*/i, '').trim();
  return findCallResult(text) || (text ? { value: ownStatusValue(text), label: text, plain: true, color: GREY } : undefined);
}

/** The result to print next to a lead's stage. "Spoke to customer" is left out: the stage already says Contacted. */
export function shownCallResult(lead: Pick<Lead, 'notes'>) {
  const result = lastCallResult(lead);
  return result?.value === 'connected' ? undefined : result;
}
