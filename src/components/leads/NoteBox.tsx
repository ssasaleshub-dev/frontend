import React, { useState } from 'react';
import type { Lead } from '../../types';
import { formatIndianDateTime } from '../../utils/dateTimeUtils';
import { writtenNotes } from './sheetColumns';

/** A place to write a new note, with the lead's earlier notes below it. */
const NoteBox: React.FC<{ lead: Lead; onCancel: () => void; onSave: (text: string) => void }> = ({ lead, onCancel, onSave }) => {
  const [text, setText] = useState('');
  const notes = writtenNotes(lead).reverse();

  return (
    <form
      className="p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSave(text.trim());
      }}
    >
      <label htmlFor="sheet-note" className="text-[13px] font-medium text-slate-700">
        New note
      </label>
      <textarea
        id="sheet-note"
        autoFocus
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[13px] text-slate-900"
      />
      <div className="mt-1.5 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="cursor-pointer rounded-md px-2.5 py-1.5 text-[13px] text-slate-600 hover:bg-slate-100">
          Cancel
        </button>
        <button
          type="submit"
          disabled={!text.trim()}
          className="cursor-pointer rounded-md bg-[#107c41] px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50"
        >
          Save
        </button>
      </div>
      {notes.length > 0 && (
        <ul className="mt-2 divide-y divide-slate-100 border-t border-slate-200">
          {notes.map((n, i) => (
            <li key={i} className="py-2">
              <div className="whitespace-pre-wrap break-words text-[13px] text-slate-900">
                {n.note.replace(/^\[call outcome:\s*([^\]]*)\]\s*/i, 'Call: $1. ')}
              </div>
              {n.dated && (
                <div className="text-[11.5px] text-slate-500">
                  {n.author} · {formatIndianDateTime(n.date)}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
};

export default NoteBox;
