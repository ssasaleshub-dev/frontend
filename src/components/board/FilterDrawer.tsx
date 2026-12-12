import React, { useMemo, useState } from 'react';
import { Bookmark, Plus, Trash2, X } from 'lucide-react';
import type { Lead } from '../../types';
import { MultiSelect } from './FilterPanel';
import {
  Condition,
  FIELDS,
  FIELD_BY_KEY,
  SavedView,
  newId,
} from './boardEngine';

/** The fields a new filter form starts with. The person can add or remove any of the others. */
export const DEFAULT_FILTER_FIELDS = ['name', 'phone', 'status', 'platform', 'campaign', 'visa', 'owner', 'created', 'city', 'notes'];

const inputCls =
  'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[14px] text-slate-800 focus:outline-none focus:border-blue-500';

const DATE_CHOICES: { value: string; label: string }[] = [
  { value: 'any', label: 'Any date' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last7', label: 'Last 7 days' },
  { value: 'last30', label: 'Last 30 days' },
  { value: 'this_month', label: 'This month' },
  { value: 'on', label: 'A date' },
  { value: 'between', label: 'Between two dates' },
];

const choiceOf = (c?: Condition): string => {
  if (!c) return 'any';
  if (c.op === 'last_days') return c.values[0] === '30' ? 'last30' : 'last7';
  if (c.op === 'today' || c.op === 'yesterday' || c.op === 'this_month' || c.op === 'on' || c.op === 'between') return c.op;
  return 'any';
};

interface Props {
  conditions: Condition[];
  leads: Lead[];
  login: string;
  fields: string[];
  savedViews: SavedView[];
  resultCount: number;
  onConditions: (conditions: Condition[]) => void;
  onFields: (fields: string[]) => void;
  onSaveView: (name: string) => void;
  onDeleteView: (id: string) => void;
  onClose: () => void;
}

export default function FilterDrawer({
  conditions,
  leads,
  login,
  fields,
  savedViews,
  resultCount,
  onConditions,
  onFields,
  onSaveView,
  onDeleteView,
  onClose,
}: Props) {
  const [viewName, setViewName] = useState('');
  const condOf = (field: string) => conditions.find((c) => c.field === field);

  // One filter per field: this puts the new value in (or takes the filter out when it is empty)
  const setCond = (field: string, op: string, values: string[], keepEmpty = false) => {
    const others = conditions.filter((c) => c.field !== field);
    const empty = values.length === 0 || (op !== 'today' && op !== 'yesterday' && op !== 'this_month' && values.every((v) => !v));
    if (empty && !keepEmpty && !['today', 'yesterday', 'this_month'].includes(op)) {
      onConditions(others);
      return;
    }
    const prev = condOf(field);
    onConditions([...others, { id: prev?.id || newId('c'), field, op, values }]);
  };

  const removeField = (key: string) => {
    onConditions(conditions.filter((c) => c.field !== key));
    onFields(fields.filter((f) => f !== key));
  };

  const presets: { name: string; conds: Condition[] }[] = useMemo(
    () => [
      { name: 'All leads', conds: [] },
      { name: 'Not worked yet', conds: [{ id: 'p1', field: 'status', op: 'in', values: ['CREATED'] }] },
      { name: "Today's leads", conds: [{ id: 'p2', field: 'created', op: 'today', values: [] }] },
      { name: 'Last 7 days', conds: [{ id: 'p3', field: 'created', op: 'last_days', values: ['7'] }] },
      { name: 'Unassigned', conds: [{ id: 'p4', field: 'owner', op: 'empty', values: [] }] },
      ...(login ? [{ name: 'My leads', conds: [{ id: 'p5', field: 'owner', op: 'in', values: [login] }] }] : []),
    ],
    [login]
  );

  const usePreset = (conds: Condition[]) => {
    const keys = new Set(conds.map((c) => c.field));
    // Make sure the form shows every field the preset filters on
    const missing = [...keys].filter((k) => !fields.includes(k));
    if (missing.length) onFields([...fields, ...missing]);
    onConditions(conds.map((c) => ({ ...c, id: newId('c') })));
  };

  const addable = FIELDS.filter((f) => !fields.includes(f.key));

  const save = () => {
    const name = viewName.trim();
    if (!name || conditions.length === 0) return;
    onSaveView(name);
    setViewName('');
  };

  const renderField = (key: string) => {
    const def = FIELD_BY_KEY[key];
    if (!def) return null;
    const c = condOf(key);
    let control: React.ReactNode;

    if (def.type === 'text') {
      control = (
        <input
          aria-label={def.label}
          value={c?.values[0] || ''}
          onChange={(e) => setCond(key, 'contains', [e.target.value])}
          className={inputCls}
        />
      );
    } else if (def.type === 'select') {
      // The list comes from the leads themselves unless the field has a fixed list
      const options = def.options || optionsFromLeads(key, leads);
      control = (
        <MultiSelect
          label={def.label}
          options={options}
          values={c && c.op === 'in' ? c.values : []}
          onChange={(values) => setCond(key, 'in', values)}
        />
      );
    } else {
      const choice = choiceOf(c);
      control = (
        <div className="space-y-2">
          <select
            aria-label={def.label}
            value={choice}
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'any') setCond(key, 'on', []);
              else if (v === 'last7') setCond(key, 'last_days', ['7']);
              else if (v === 'last30') setCond(key, 'last_days', ['30']);
              else if (v === 'on' || v === 'between') setCond(key, v, v === 'on' ? [''] : ['', ''], true);
              else setCond(key, v, []);
            }}
            className={`${inputCls} !py-0 !text-[14px]`}
          >
            {DATE_CHOICES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {choice === 'on' && (
            <input type="date" aria-label="Date" value={c?.values[0] || ''} onChange={(e) => setCond(key, 'on', [e.target.value], true)} className={inputCls} />
          )}
          {choice === 'between' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label="From date"
                value={c?.values[0] || ''}
                onChange={(e) => setCond(key, 'between', [e.target.value, c?.values[1] || ''], true)}
                className={inputCls}
              />
              <span className="text-xs text-slate-500">to</span>
              <input
                type="date"
                aria-label="To date"
                value={c?.values[1] || ''}
                onChange={(e) => setCond(key, 'between', [c?.values[0] || '', e.target.value], true)}
                className={inputCls}
              />
            </div>
          )}
        </div>
      );
    }

    return (
      <div key={key} className="group">
        <div className="mb-1 flex items-center justify-between">
          <label className="text-[12px] text-slate-500">{def.label}</label>
          <button
            type="button"
            aria-label={`Remove ${def.label} from the form`}
            title="Remove this field"
            onClick={() => removeField(key)}
            className="rounded-md p-1 text-slate-400 opacity-60 hover:bg-slate-100 hover:text-slate-700 sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
        {control}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[75] flex" role="dialog" aria-label="Filter leads">
      <div className="hidden flex-1 bg-black/40 sm:block" onClick={onClose} />
      <div className="ml-auto flex h-full w-full flex-col bg-white shadow-2xl sm:w-[720px]">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="text-[18px] font-semibold text-slate-900">Filter</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full text-slate-600 hover:bg-slate-100 cursor-pointer">
            <X size={20} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Ready-made and saved filters */}
          <div className="shrink-0 border-b border-slate-100 sm:w-52 sm:overflow-y-auto sm:border-b-0 sm:border-r">
            <div className="flex gap-2 overflow-x-auto px-3 py-2 sm:block sm:space-y-0.5 sm:p-2" style={{ scrollbarWidth: 'none' }}>
              {presets.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => usePreset(p.conds)}
                  className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-3.5 py-2 text-[13px] font-medium text-slate-800 hover:bg-slate-200 sm:block sm:w-full sm:rounded-lg sm:bg-transparent sm:text-left cursor-pointer"
                >
                  {p.name}
                </button>
              ))}
              {savedViews.map((v) => (
                <span key={v.id} className="inline-flex shrink-0 items-center rounded-full bg-blue-50 sm:flex sm:rounded-lg sm:bg-transparent">
                  <button
                    type="button"
                    onClick={() => usePreset(v.conditions)}
                    className="inline-flex flex-1 items-center gap-1.5 whitespace-nowrap px-3.5 py-2 text-left text-[13px] font-medium text-[#007aff] cursor-pointer"
                  >
                    <Bookmark size={13} /> {v.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete saved filter ${v.name}`}
                    title="Delete"
                    onClick={() => onDeleteView(v.id)}
                    className="px-2 py-2 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* The fields */}
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <div className="space-y-4">{fields.map(renderField)}</div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              {addable.length > 0 && (
                <label className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#007aff]">
                  <Plus size={15} />
                  <select
                    aria-label="Add a field to the form"
                    value=""
                    onChange={(e) => e.target.value && onFields([...fields, e.target.value])}
                    className="cursor-pointer border-0 bg-transparent !p-0 !text-[13px] font-semibold text-[#007aff] focus:outline-none"
                  >
                    <option value="">Add field</option>
                    {addable.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {fields.length !== DEFAULT_FILTER_FIELDS.length || DEFAULT_FILTER_FIELDS.some((k) => !fields.includes(k)) ? (
                <button type="button" onClick={() => onFields(DEFAULT_FILTER_FIELDS)} className="text-[13px] font-medium text-slate-500 cursor-pointer">
                  Reset fields
                </button>
              ) : null}
            </div>

            {conditions.length > 0 && (
              <div className="mt-6 flex items-center gap-2 border-t border-slate-100 pt-4">
                <input
                  aria-label="Name for this saved filter"
                  title="Name this filter to save it"
                  value={viewName}
                  onChange={(e) => setViewName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && save()}
                  className={`${inputCls} !h-10 max-w-[240px]`}
                />
                <button type="button" onClick={save} disabled={!viewName.trim()} className="text-[13px] font-semibold text-[#007aff] disabled:text-slate-300 cursor-pointer">
                  Save filter
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => onConditions([])}
            disabled={conditions.length === 0}
            className="text-[14px] font-semibold text-slate-600 disabled:text-slate-300 cursor-pointer"
          >
            Reset
          </button>
          <button type="button" onClick={onClose} className="h-11 rounded-xl bg-[#007aff] px-6 text-[14px] font-semibold text-white cursor-pointer">
            Show {resultCount} {resultCount === 1 ? 'lead' : 'leads'}
          </button>
        </div>
      </div>
    </div>
  );
}

// Choices for a field that has no fixed list: every value found on the leads, with a count
function optionsFromLeads(key: string, leads: Lead[]) {
  const def = FIELD_BY_KEY[key];
  const counts = new Map<string, number>();
  for (const lead of leads) {
    const v = def.get(lead);
    if (v) counts.set(v, (counts.get(v) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([value, n]) => ({ value, label: `${value} (${n})` }));
}
