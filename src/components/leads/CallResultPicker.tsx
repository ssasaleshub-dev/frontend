import React, { useRef, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { CALL_RESULTS, findCallResult } from '../../utils/callResult';
import {
  addOwnCallStatus,
  cleanStatusName,
  MAX_OWN_STATUSES,
  MAX_STATUS_LENGTH,
  removeOwnCallStatus,
  useOwnCallStatuses,
} from '../../services/ownCallStatuses';

/** Popup choices: [value kept in the form, text]. "TEXT:..." is saved on the lead exactly as written. */
const MAIN: [string, string][] = [
  ['INTERESTED', 'Interested'],
  ['NOT_INTERESTED', 'Not interested'],
  ['NO_ANSWER', 'RNR (not answered)'],
];
const OTHERS: [string, string][] = [
  ['BUSY', 'Busy'],
  ['SWITCHED_OFF', 'Switched off / not reachable'],
  ['WRONG_NUMBER', 'Wrong number'],
  ['CONNECTED', 'Spoke to the customer'],
  ...CALL_RESULTS.filter((r) => r.plain).map((r): [string, string] => [`TEXT:${r.label}`, r.label]),
];
const CODE_OF: Record<string, string> = {
  interested: 'INTERESTED',
  'not interested': 'NOT_INTERESTED',
  'not answered': 'NO_ANSWER',
  busy: 'BUSY',
  'switched off': 'SWITCHED_OFF',
  'wrong number': 'WRONG_NUMBER',
  connected: 'CONNECTED',
};

const DELETE_WIDTH = 76;

/** Swiping the row left, by finger or mouse, slides in its Delete button. The name stays readable. */
const SwipeRow: React.FC<{ label: string; busy: boolean; onDelete: () => void; children: React.ReactNode }> = ({
  label,
  busy,
  onDelete,
  children,
}) => {
  const [shift, setShift] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number; from: number } | null>(null);
  const moved = useRef(false);

  const finish = () => {
    if (start.current && moved.current) setShift((v) => (v < -DELETE_WIDTH / 2 ? -DELETE_WIDTH : 0));
    start.current = null;
    setDragging(false);
  };

  return (
    <div className="relative overflow-hidden">
      <button
        type="button"
        disabled={busy}
        onClick={onDelete}
        onFocus={() => setShift(-DELETE_WIDTH)}
        onBlur={() => setShift(0)}
        aria-label={`Delete ${label}`}
        style={{ width: DELETE_WIDTH, transform: `translateX(${DELETE_WIDTH + shift}px)`, transition: dragging ? 'none' : 'transform 0.2s ease-out' }}
        className="absolute inset-y-0 right-0 z-[1] cursor-pointer bg-red-600 text-[13px] font-semibold text-white"
      >
        Delete
      </button>
      <div
        className="select-none"
        style={{ touchAction: 'pan-y', paddingRight: -shift }}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          start.current = { x: e.clientX, y: e.clientY, from: shift };
          moved.current = false;
        }}
        onPointerMove={(e) => {
          const s = start.current;
          if (!s) return;
          const dx = e.clientX - s.x;
          if (!moved.current) {
            if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - s.y)) return;
            moved.current = true;
            setDragging(true);
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          setShift(Math.min(0, Math.max(-DELETE_WIDTH, s.from + dx)));
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
        onClickCapture={(e) => {
          // The end of a swipe, or a tap on an open row, must not choose the status
          if (!moved.current && shift === 0) return;
          e.preventDefault();
          e.stopPropagation();
          if (!moved.current) setShift(0);
          moved.current = false;
        }}
      >
        {children}
      </div>
    </div>
  );
};

/** The list in "How did the call go?": three main results, the rest under Others, and the user's own statuses. */
const CallResultPicker: React.FC<{
  login: string;
  value: string;
  onChange: (value: string) => void;
}> = ({ login, value, onChange }) => {
  const own = useOwnCallStatuses(login);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const row = (val: string, label: string, inner: boolean) => (
    <div key={val} className={`flex min-w-0 items-center border-t border-slate-100 ${inner ? '' : 'first:border-t-0'}`}>
      <label className={`flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 py-2.5 pr-2 text-[14px] text-slate-900 ${inner ? 'pl-6' : 'pl-3'}`}>
        <input type="radio" name="call-outcome" checked={value === val} onChange={() => onChange(val)} />
        <span className="min-w-0 break-words leading-snug">{label}</span>
      </label>
    </div>
  );

  const stopAdding = () => {
    setAdding(false);
    setName('');
    setProblem('');
  };

  const add = async () => {
    const text = cleanStatusName(name);
    if (!text || busy) return;
    const known = findCallResult(text);
    if ((known && (known.plain || CODE_OF[known.value])) || own.some((s) => s.toLowerCase() === text.toLowerCase())) {
      setProblem('This status is already in the list.');
      return;
    }
    setBusy(true);
    setProblem('');
    try {
      await addOwnCallStatus(login, text);
      stopAdding(); // only added to the list; choosing it is a separate tap
    } catch {
      setProblem('Could not add it. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (status: string) => {
    setBusy(true);
    setProblem('');
    try {
      await removeOwnCallStatus(login, status);
      if (value === `TEXT:${status}`) onChange('');
    } catch {
      setProblem('Could not remove it. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-w-0 rounded-xl border border-slate-200">
      <div>{MAIN.map(([val, label]) => row(val, label, false))}</div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          // Closing the list drops a choice made in it, so nothing hidden gets saved
          if (open && value && !MAIN.some(([val]) => val === value)) onChange('');
          setOpen(!open);
        }}
        className="flex w-full cursor-pointer items-center justify-between border-t border-slate-100 px-3 py-2.5 text-left text-[14px] text-slate-600"
      >
        Others
        <ChevronDown size={16} className={`text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div>
          {OTHERS.map(([val, label]) => row(val, label, true))}
          {own.map((s) => (
            <SwipeRow key={s} label={s} busy={busy} onDelete={() => remove(s)}>
              {row(`TEXT:${s}`, s, true)}
            </SwipeRow>
          ))}
          {own.length > 0 && (
            <p className="border-t border-slate-100 py-1.5 pl-6 pr-3 text-[12px] text-slate-500">Swipe your own status left to delete it</p>
          )}
        </div>
      )}
      {open && !adding && own.length < MAX_OWN_STATUSES && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex w-full cursor-pointer items-center gap-2 border-t border-slate-100 py-2.5 pl-6 pr-3 text-left text-[14px] font-medium text-[#007aff]"
        >
          <Plus size={15} />
          Add new status
        </button>
      )}
      {open && adding && (
        <div className="border-t border-slate-100 py-3 pl-6 pr-3">
          <label htmlFor="new-call-status" className="text-[13px] text-slate-600">
            New status name
          </label>
          <input
            id="new-call-status"
            autoFocus
            type="text"
            maxLength={MAX_STATUS_LENGTH}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-[14px]"
          />
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" onClick={stopAdding} className="rounded-lg px-3 py-1.5 text-[13px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer">
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !cleanStatusName(name)}
              onClick={add}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Adding…' : 'Add'}
            </button>
          </div>
        </div>
      )}
      {problem && (
        <p role="alert" ref={(el) => el?.scrollIntoView({ block: 'nearest' })} className="border-t border-slate-100 px-3 py-2 text-[13px] text-red-600">
          {problem}
        </p>
      )}
    </div>
  );
};

export default CallResultPicker;
