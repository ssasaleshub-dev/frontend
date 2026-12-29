import React, { useState } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import type { CallText } from '../../hooks/useCallTexts';
import { lastCallResult } from '../../utils/callResult';
import { formatIndianDateTime } from '../../utils/dateTimeUtils';
import { isFormNote, type RemarkEntry } from '../../utils/remarks';

const CALL_TAG = /^\[call outcome:\s*([^\]]+)\]\s*/i;

/** What was said in a recorded call. Long calls are folded. */
function CallNote({ call }: { call: CallText }) {
  const [open, setOpen] = useState(false);
  const { text } = call;
  const long = text.length > 220 || text.split('\n').length > 4;
  return (
    <li className="py-3">
      <div className="text-[13px] text-slate-600">
        Call: <span className="font-semibold text-slate-800">What was said</span>
      </div>
      <div className={`text-[14px] leading-snug text-slate-900 whitespace-pre-wrap break-words ${long && !open ? 'line-clamp-4' : ''}`}>{text}</div>
      {long && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="mt-1 text-[13px] font-semibold text-blue-600 hover:underline cursor-pointer">
          {open ? 'Show less' : 'Show all'}
        </button>
      )}
      <div className="mt-1 text-[12px] text-slate-500">
        {[call.agentName, formatIndianDateTime(call.endedAt || ''), 'written by AI, may have mistakes'].filter(Boolean).join(' · ')}
      </div>
    </li>
  );
}

/** A lead's notes, newest first, with the texts of its recorded calls between them. What the Meta form filled in by itself is kept apart, folded away. */
const LeadNotes: React.FC<{
  notes: RemarkEntry[];
  onDelete: (index: number) => void;
  calls?: CallText[];
}> = ({ notes, onDelete, calls = [] }) => {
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
  const callTexts = (at: number) => callsAt.get(at)?.map((call) => <CallNote key={`call-${call.callId}`} call={call} />);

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
                    {n.author} · {formatIndianDateTime(n.date)}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDelete(index)}
                aria-label="Delete note"
                title="Delete note"
                className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 cursor-pointer"
              >
                <Trash2 size={15} />
              </button>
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
