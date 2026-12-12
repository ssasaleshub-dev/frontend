import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { Lead } from '../../types';
import {
  Condition,
  FIELDS,
  FIELD_BY_KEY,
  OPERATORS,
  needsNoValue,
  newCondition,
  optionsFor,
} from './boardEngine';

const selectClass =
  'h-9 rounded-lg border border-slate-200 bg-white px-2 text-[13px] text-slate-800 focus:outline-none focus:border-blue-500 !py-0 !text-[13px]';
const inputClass =
  'h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] text-slate-800 focus:outline-none focus:border-blue-500';

/** Pick several values from a list (a status, a campaign, a city ...). */
export function MultiSelect({
  options,
  values,
  onChange,
  label,
}: {
  options: { value: string; label: string }[];
  values: string[];
  onChange: (values: string[]) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState('');
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const shown = options.filter((o) => o.label.toLowerCase().includes(find.trim().toLowerCase()));
  const summary =
    values.length === 0 ? 'Choose…' : values.length === 1 ? values[0] : `${values.length} selected`;

  return (
    <div ref={box} className="relative min-w-0">
      <button
        type="button"
        aria-label={label}
        onClick={() => setOpen((o) => !o)}
        className={`${inputClass} w-full min-w-[150px] text-left truncate cursor-pointer`}
      >
        {summary}
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-64 max-w-[80vw] rounded-xl border border-slate-200 bg-white shadow-lg">
          {options.length > 8 && (
            <div className="p-2 border-b border-slate-100">
              <input
                aria-label={`Find in ${label}`}
                value={find}
                onChange={(e) => setFind(e.target.value)}
                className={`${inputClass} w-full`}
              />
            </div>
          )}
          <div className="max-h-56 overflow-y-auto py-1">
            {shown.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">Nothing to choose</p>}
            {shown.map((o) => {
              const checked = values.includes(o.value);
              return (
                <label key={o.value} className="flex items-center gap-2 px-3 py-1.5 text-[13px] text-slate-800 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onChange(checked ? values.filter((v) => v !== o.value) : [...values, o.value])}
                  />
                  <span className="truncate">{o.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function ValueEditor({
  condition,
  leads,
  onChange,
}: {
  condition: Condition;
  leads: Lead[];
  onChange: (values: string[]) => void;
}) {
  const def = FIELD_BY_KEY[condition.field];
  const options = useMemo(() => (def?.type === 'select' ? optionsFor(def, leads) : []), [def, leads]);
  if (!def || needsNoValue(condition.op)) return <span className="text-xs text-slate-400 px-1">no value needed</span>;

  if (def.type === 'select') {
    // Options carry a count in their label, but the filter stores the plain value
    return <MultiSelect label={def.label} options={options} values={condition.values} onChange={onChange} />;
  }
  if (def.type === 'date') {
    if (condition.op === 'last_days') {
      return (
        <input
          type="number"
          min={1}
          aria-label="Number of days"
          value={condition.values[0] || ''}
          onChange={(e) => onChange([e.target.value])}
          className={`${inputClass} w-24`}
        />
      );
    }
    return (
      <div className="flex items-center gap-2">
        <input
          type="date"
          aria-label="Date"
          value={condition.values[0] || ''}
          onChange={(e) => onChange([e.target.value, condition.values[1] || ''])}
          className={inputClass}
        />
        {condition.op === 'between' && (
          <>
            <span className="text-xs text-slate-500">and</span>
            <input
              type="date"
              aria-label="Until date"
              value={condition.values[1] || ''}
              onChange={(e) => onChange([condition.values[0] || '', e.target.value])}
              className={inputClass}
            />
          </>
        )}
      </div>
    );
  }
  return (
    <input
      aria-label={`${def.label} value`}
      value={condition.values[0] || ''}
      onChange={(e) => onChange([e.target.value])}
      className={`${inputClass} w-full sm:w-56`}
    />
  );
}

interface Props {
  conditions: Condition[];
  leads: Lead[];
  onChange: (conditions: Condition[]) => void;
}

export default function FilterPanel({ conditions, leads, onChange }: Props) {
  const update = (id: string, patch: Partial<Condition>) =>
    onChange(conditions.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 space-y-2.5">
      {conditions.length === 0 && (
        <p className="text-[13px] text-slate-500">No filters yet. Add one to narrow the leads by any field.</p>
      )}

      {conditions.map((c) => {
        const def = FIELD_BY_KEY[c.field] || FIELDS[0];
        return (
          <div key={c.id} className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Field"
              value={c.field}
              onChange={(e) => {
                const next = FIELD_BY_KEY[e.target.value];
                update(c.id, { field: next.key, op: OPERATORS[next.type][0].value, values: [] });
              }}
              className={selectClass}
            >
              {FIELDS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Condition"
              value={c.op}
              onChange={(e) => update(c.id, { op: e.target.value, values: needsNoValue(e.target.value) ? [] : c.values })}
              className={selectClass}
            >
              {OPERATORS[def.type].map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <ValueEditor condition={c} leads={leads} onChange={(values) => update(c.id, { values })} />
            <button
              type="button"
              aria-label="Remove filter"
              title="Remove filter"
              onClick={() => onChange(conditions.filter((x) => x.id !== c.id))}
              className="h-9 w-9 grid place-items-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        );
      })}

      <div className="flex items-center gap-3 pt-1">
        <button
          type="button"
          onClick={() => onChange([...conditions, newCondition()])}
          className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#007aff] cursor-pointer"
        >
          <Plus size={15} /> Add filter
        </button>
        {conditions.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="text-[13px] font-medium text-slate-500 cursor-pointer">
            Clear all
          </button>
        )}
      </div>
    </div>
  );
}
