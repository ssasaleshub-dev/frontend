import React, { useState } from 'react';
import { ChevronDown, Edit3, Trash2 } from 'lucide-react';
import { useAlert } from '../../context/AlertContext';
import type { CallText, CallTexts } from '../../hooks/useCallTexts';
import { lastCallResult } from '../../utils/callResult';
import { formatIndianDateTime } from '../../utils/dateTimeUtils';
import { isFormNote, type RemarkEntry } from '../../utils/remarks';

const CALL_TAG = /^\[call outcome:\s*([^\]]+)\]\s*/i;

/** What was said in a recorded call: its summary with the text folded away, or the text, folded when it is long. Can be corrected and deleted where the page gives a way to save that. */
export function CallNote({ call, onSave, onRemove }: { call: CallText; onSave?: CallTexts['save']; onRemove?: CallTexts['remove'] }) {
  const { showConfirm } = useAlert();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const { text } = call;

  const save = async () => {
    const written = (draft || '').trim();
    if (!written || !onSave) return;
    setBusy(true);
    const ok = written === text || (await onSave(call.callId, written));
    setBusy(false);
    setProblem(ok ? '' : 'Could not save. Try again.');
    if (ok) setDraft(null);
  };
  const remove = async () => {
    if (!onRemove) return;
    const confirmed = await showConfirm({
      title: 'Delete Text',
      message: 'Delete the text of this call? The recording stays.',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      isDestructive: true,
    });
    if (!confirmed) return;
    setBusy(true);
    const ok = await onRemove(call.callId);
    setBusy(false);
    setProblem(ok ? '' : 'Could not delete. Try again.');
  };
  const points = (call.summary || '').split('\n').filter(Boolean);
  const long = points.length > 0 || text.length > 220 || text.split('\n').length > 4;
  return (
    <li className="py-3">
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1 text-[13px] text-slate-600">
          Call: <span className="font-semibold text-slate-800">{points.length && draft === null ? 'Summary' : 'What was said'}</span>
        </div>
        {draft === null && onSave && onRemove && (
          <>
            <button
              type="button"
              onClick={() => { setProblem(''); setDraft(text); }}
              disabled={busy}
              aria-label="Edit call text"
              title="Edit call text"
              className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <Edit3 size={15} />
            </button>
            <button
              type="button"
              onClick={remove}
              disabled={busy}
              aria-label="Delete call text"
              title="Delete call text"
              className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 cursor-pointer"
            >
              <Trash2 size={15} />
            </button>
          </>
        )}
      </div>
      {draft !== null ? (
        <div className="mt-1.5">
          <textarea
            autoFocus
            rows={Math.min(12, Math.max(4, draft.split('\n').length + 1))}
            aria-label="Call text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="w-full rounded border border-slate-300 bg-white px-2.5 py-2 text-[14px] leading-snug text-slate-900 focus:border-blue-500 focus:outline-none"
          />
          <div className="mt-1.5 flex justify-end gap-2">
            <button type="button" onClick={() => { setProblem(''); setDraft(null); }} disabled={busy} className="px-3 py-1.5 text-[13px] text-slate-600 hover:text-slate-900 cursor-pointer">
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={busy || !draft.trim()}
              style={{ color: '#fff' }}
              className="rounded bg-blue-600 px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-blue-700 cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      ) : (
      <>
      {points.length > 0 && (
        <ul className="mt-1 list-disc space-y-1 pl-[18px] text-[14px] leading-snug text-slate-900">
          {points.map((point, i) => <li key={i} className="break-words">{point}</li>)}
        </ul>
      )}
      {(points.length === 0 || open) && (
        <div className={`text-[14px] leading-snug text-slate-900 whitespace-pre-wrap break-words ${points.length ? 'mt-2.5 border-t border-slate-100 pt-2.5' : ''} ${long && !open ? 'line-clamp-4' : ''}`}>{text}</div>
      )}
      {long && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="mt-1 text-[13px] font-semibold hover:underline cursor-pointer">
          <span className="text-blue-600">{points.length ? (open ? 'Hide full text' : 'Show full text') : open ? 'Show less' : 'Show all'}</span>
        </button>
      )}
      </>
      )}
      {problem && <div role="alert" className="mt-1 text-[12px] text-red-600">{problem}</div>}
      <div className="mt-1 text-[12px] text-slate-500">
        {[call.agentName, formatIndianDateTime(call.endedAt || ''), call.edited ? 'written by AI, corrected' : 'written by AI, may have mistakes'].filter(Boolean).join(' · ')}
      </div>
    </li>
  );
}

/** A lead's notes, newest first (only to read without onDelete), with the texts of its recorded calls between them. What the Meta form filled in by itself is kept apart, folded away. */
const LeadNotes: React.FC<{
  notes: RemarkEntry[];
  onDelete?: (index: number) => void;
  calls?: CallTexts;
}> = ({ notes, onDelete, calls: callText }) => {
  const calls = callText?.texts || [];
  const [showForm, setShowForm] = useState(false);
  const written = notes.map((n, index) => ({ n, index })).filter(({ n }) => !isFormNote(n));
  const fromForm = notes.filter(isFormNote).reverse();

  // Each call stands before the first note that is older than it
  const callsAt = new Map<number, CallText[]>();
  for (const call of calls) {
    const time = new Date(call.endedAt || '').getTime();
    const older = written.findIndex(({ n }) => n.dated && new Date(n.date).getTime() < time);
    const at = older < 0 ? written.length : older;
    callsAt.set(at, [...(callsAt.get(at) || []), call]);
  }
  const callTexts = (at: number) => callsAt.get(at)?.map((call) => callText && <CallNote key={`call-${call.callId}`} call={call} onSave={callText.save} onRemove={callText.remove} />);

  return (
    <div>
      {written.length === 0 && calls.length === 0 && <p className="py-5 text-center text-[13px] text-slate-500">No notes yet</p>}

      <ul className="divide-y divide-slate-100">
        {written.map(({ n, index }, at) => {
          const tag = n.note.match(CALL_TAG);
          const result = tag ? lastCallResult({ notes: tag[0] }) : undefined;
          const text = tag ? n.note.replace(CALL_TAG, '') : n.note;
          return (
            <React.Fragment key={`${index}-${n.raw}`}>
            {callTexts(at)}
            <li className="flex items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                {tag && (
                  <div className="text-[13px] text-slate-600">
                    Call: <span className={`font-semibold ${result?.color || 'text-slate-800'}`}>{result?.label || tag[1]}</span>
                  </div>
                )}
                {text && <div className="text-[14px] leading-snug text-slate-900 whitespace-pre-wrap break-words">{text}</div>}
                {n.dated && (
                  <div className="mt-1 text-[12px] text-slate-500">
                    {[n.author, formatIndianDateTime(n.date)].filter(Boolean).join(' · ')}
                  </div>
                )}
              </div>
              {onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(index)}
                  aria-label="Delete note"
                  title="Delete note"
                  className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </li>
            </React.Fragment>
          );
        })}
        {callTexts(written.length)}
      </ul>

      {fromForm.length > 0 && (
        <div className="border-t border-slate-100">
          <button
            type="button"
            aria-expanded={showForm}
            onClick={() => setShowForm((v) => !v)}
            className="flex w-full items-center justify-between py-3 text-left text-[13px] text-slate-600 cursor-pointer"
          >
            Details from the lead form
            <ChevronDown size={15} className={`text-slate-400 transition-transform ${showForm ? 'rotate-180' : ''}`} />
          </button>
          {showForm && (
            <dl className="space-y-2 pb-3">
              {fromForm.map((n, i) => {
                const at = n.note.indexOf(':');
                const label = at > 0 ? n.note.slice(0, at).trim() : 'Source';
                const value = at > 0 ? n.note.slice(at + 1).trim() : n.note.replace(/^captured via\s*/i, '').replace(/\s*webhook$/i, '');
                return (
                  <div key={i} className="min-w-0">
                    <dt className="text-[12px] text-slate-500">{label}</dt>
                    <dd className="text-[13px] text-slate-900 break-words">{/^campaign$/i.test(label) ? value : value.replace(/_/g, ' ')}</dd>
                  </div>
                );
              })}
            </dl>
          )}
        </div>
      )}
    </div>
  );
};

export default LeadNotes;
