import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, RotateCcw, X } from 'lucide-react';
import { BoardPrefs, ColCfg, FIELD_BY_KEY, StageCfg, defaultPrefs } from './boardEngine';

type Tab = 'stages' | 'columns';

function move<T>(list: T[], index: number, by: -1 | 1): T[] {
  const target = index + by;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

interface RowProps {
  label: string;
  original: string;
  hidden: boolean;
  first: boolean;
  last: boolean;
  onRename: (label: string) => void;
  onToggle: () => void;
  onMove: (by: -1 | 1) => void;
}

function Row({ label, original, hidden, first, last, onRename, onToggle, onMove }: RowProps) {
  return (
    <div className={`flex items-center gap-2 py-2 ${hidden ? 'opacity-50' : ''}`}>
      <div className="flex flex-col">
        <button type="button" aria-label="Move up" disabled={first} onClick={() => onMove(-1)} className="text-slate-500 disabled:opacity-25 cursor-pointer">
          <ArrowUp size={14} />
        </button>
        <button type="button" aria-label="Move down" disabled={last} onClick={() => onMove(1)} className="text-slate-500 disabled:opacity-25 cursor-pointer">
          <ArrowDown size={14} />
        </button>
      </div>
      <div className="min-w-0 flex-1">
        <input
          aria-label={`Name for ${original}`}
          value={label}
          onChange={(e) => onRename(e.target.value)}
          onBlur={(e) => !e.target.value.trim() && onRename(original)}
          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-[14px] text-slate-900 focus:outline-none focus:border-blue-500"
        />
        {label !== original && <p className="mt-0.5 text-[11px] text-slate-500">Original name: {original}</p>}
      </div>
      <button
        type="button"
        aria-label={hidden ? 'Show' : 'Hide'}
        title={hidden ? 'Show' : 'Hide'}
        onClick={onToggle}
        className="h-9 w-9 grid place-items-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
      >
        {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}

interface Props {
  prefs: BoardPrefs;
  onChange: (prefs: BoardPrefs) => void;
  onClose: () => void;
  originalStageLabel: (status: string) => string;
}

export default function CustomizePanel({ prefs, onChange, onClose, originalStageLabel }: Props) {
  const [tab, setTab] = useState<Tab>('stages');

  const setStages = (stages: StageCfg[]) => onChange({ ...prefs, stages });
  const setColumns = (columns: ColCfg[]) => onChange({ ...prefs, columns });

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="sheet-up flex w-full max-h-[88vh] flex-col overflow-hidden rounded-t-3xl bg-white sm:max-w-lg sm:rounded-3xl pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-slate-100">
          <h2 className="text-[17px] font-semibold text-slate-900">Customize</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="h-9 w-9 grid place-items-center rounded-full bg-slate-100 text-slate-600 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="flex gap-1 px-5 pt-3">
          {([
            ['stages', 'Board columns'],
            ['columns', 'Table columns'],
          ] as [Tab, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 rounded-lg text-[13px] font-semibold cursor-pointer ${
                tab === key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-2 divide-y divide-slate-100">
          {tab === 'stages' &&
            prefs.stages.map((s, i) => (
              <Row
                key={s.status}
                label={s.label}
                original={originalStageLabel(s.status)}
                hidden={s.hidden}
                first={i === 0}
                last={i === prefs.stages.length - 1}
                onRename={(label) => setStages(prefs.stages.map((x) => (x.status === s.status ? { ...x, label } : x)))}
                onToggle={() => setStages(prefs.stages.map((x) => (x.status === s.status ? { ...x, hidden: !x.hidden } : x)))}
                onMove={(by) => setStages(move(prefs.stages, i, by))}
              />
            ))}
          {tab === 'columns' &&
            prefs.columns.map((c, i) => (
              <Row
                key={c.key}
                label={c.label}
                original={FIELD_BY_KEY[c.key].label}
                hidden={c.hidden}
                first={i === 0}
                last={i === prefs.columns.length - 1}
                onRename={(label) => setColumns(prefs.columns.map((x) => (x.key === c.key ? { ...x, label } : x)))}
                onToggle={() => setColumns(prefs.columns.map((x) => (x.key === c.key ? { ...x, hidden: !x.hidden } : x)))}
                onMove={(by) => setColumns(move(prefs.columns, i, by))}
              />
            ))}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
          <p className="text-[12px] text-slate-500">Saved on this device, only for you.</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const base = defaultPrefs();
                onChange(tab === 'stages' ? { ...prefs, stages: base.stages } : { ...prefs, columns: base.columns });
              }}
              className="inline-flex items-center gap-1 text-[13px] font-medium text-slate-600 cursor-pointer"
            >
              <RotateCcw size={14} /> Reset
            </button>
            <button type="button" onClick={onClose} className="rounded-xl bg-[#007aff] px-4 py-2 text-[14px] font-semibold text-white cursor-pointer">
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
