import type { Lead } from '../types';

/**
 * Call results are saved in the lead's notes as "[Call Outcome: ...]", one per call, newest last.
 * `value` is how the saved text starts (lower case); `saveAs` is the text saved for a new result.
 */
export const CALL_RESULTS: Array<{ value: string; label: string; saveAs?: string; main?: boolean; color: string }> = [
  { value: 'interested', label: 'Interested', saveAs: 'Interested', main: true, color: 'text-emerald-700' },
  { value: 'not interested', label: 'Not interested', saveAs: 'Not Interested / Lost', main: true, color: 'text-red-600' },
  { value: 'not answered', label: 'RNR', saveAs: 'Not answered', main: true, color: 'text-amber-700' },
  { value: 'busy', label: 'Busy', saveAs: 'Busy', color: 'text-slate-600' },
  { value: 'switched off', label: 'Switched off', saveAs: 'Switched off / not reachable', color: 'text-slate-600' },
  { value: 'wrong number', label: 'Wrong number', saveAs: 'Wrong number', color: 'text-slate-600' },
  { value: 'connected', label: 'Spoke to customer', saveAs: 'Connected & Qualified', color: 'text-slate-600' },
  { value: 'callback requested', label: 'Call back later', color: 'text-slate-600' },
];

/** The result of the last call, or undefined when no call result was saved yet. */
export function lastCallResult(lead: Pick<Lead, 'notes'>) {
  const all = (lead.notes || '').match(/\[call outcome:\s*[^\]]+/gi);
  if (!all) return undefined;
  const text = all[all.length - 1].replace(/^\[call outcome:\s*/i, '').toLowerCase();
  return CALL_RESULTS.find((r) => text.startsWith(r.value));
}

/** The result to print next to a lead's stage. "Spoke to customer" is left out: the stage already says Contacted. */
export function shownCallResult(lead: Pick<Lead, 'notes'>) {
  const result = lastCallResult(lead);
  return result?.value === 'connected' ? undefined : result;
}

/** The stage a lead should have after a call result. Results not named here keep the stage. */
export function stageAfterCall(result: string, stage: string): string {
  if (result === 'not interested') return 'LOST';
  // Interested also brings back a lead that was marked Lost
  if (result === 'interested' && (stage === 'CREATED' || stage === 'LOST')) return 'CONTACTED';
  if (result === 'connected' && stage === 'CREATED') return 'CONTACTED';
  return stage;
}
