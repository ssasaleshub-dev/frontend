import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { CANONICAL_LEAD_STATUSES, visaTypeLabel } from '../../config/constants';
import { LEAD_QUALITIES } from '../../utils/leadQuality';
import { formatIndianDate, toISTDateKey } from '../../utils/dateTimeUtils';
import { NOT_FILLED, type AvailableField, type Choice } from '../../utils/leadFilterFields';
import type { StaffPerson } from '../../utils/staffList';
import DateField from '../DateField';
import SuggestInput from './SuggestInput';

/** 'ALL' or an empty text means: not filtered by this field. */
export interface LeadFilters {
  search: string;
  name: string;
  owner: string;
  from: string;
  to: string;
  month: string;
  stage: string;
  program: string;
  source: string;
  campaign: string;
  city: string;
  quality: string;
  /** All other fields of a lead, see leadFilterFields.ts */
  more: Record<string, string>;
}

export const NO_FILTERS: LeadFilters = {
  search: '',
  name: '',
  owner: 'ALL',
  from: '',
  to: '',
  month: 'ALL',
  stage: 'ALL',
  program: 'ALL',
  source: 'ALL',
  campaign: 'ALL',
  city: '',
  quality: 'ALL',
  more: {},
};

type PlainKey = Exclude<keyof LeadFilters, 'more'>;

export const isFiltered = (f: LeadFilters) =>
  (Object.keys(NO_FILTERS) as (keyof LeadFilters)[]).some((k) =>
    k === 'more' ? Object.values(f.more).some((v) => v.trim() && v !== '|') : f[k].trim() !== NO_FILTERS[k]
  );

const shiftDays = (key: string, days: number) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** The ready-made choices of "Created on", as first and last day. */
const dateRanges = (today: string) => {
  const monthStart = today.slice(0, 8) + '01';
  const lastMonthEnd = shiftDays(monthStart, -1);
  return [
    { key: 'TODAY', label: 'Today', from: today, to: today },
    { key: 'YESTERDAY', label: 'Yesterday', from: shiftDays(today, -1), to: shiftDays(today, -1) },
    { key: 'LAST7', label: 'Last 7 days', from: shiftDays(today, -6), to: today },
    { key: 'LAST30', label: 'Last 30 days', from: shiftDays(today, -29), to: today },
    { key: 'THIS_MONTH', label: 'This month', from: monthStart, to: today },
    { key: 'LAST_MONTH', label: 'Last month', from: lastMonthEnd.slice(0, 8) + '01', to: lastMonthEnd },
  ];
};

interface Props {
  filters: LeadFilters;
  onChange: (patch: Partial<LeadFilters>) => void;
  staff: StaffPerson[];
  programs: string[];
  sources: string[];
  campaigns: string[];
  months: Choice[];
  /** Buttons that sit beside the search box, and what stands before it */
  actions?: React.ReactNode;
  before?: React.ReactNode;
  /** The other fields that the leads have values for */
  extra: AvailableField[];
  /** How many leads fit; left out while they are read */
  count?: number;
  /** The look on a phone page with the .crm-k frame, which shows the stage and the number itself */
  compact?: boolean;
}

const fieldCls =
  'h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 !py-0 !text-[14px] text-slate-800 focus:outline-none focus:border-blue-500';

const Field: React.FC<{ label: string; wide?: boolean; children: React.ReactNode }> = ({ label, wide, children }) => (
  <div className={wide ? 'sm:col-span-2' : ''}>
    <p className="mb-1 text-[12px] text-slate-500">{label}</p>
    {children}
  </div>
);

/** One search box for all leads; pressing it opens every filter of the page in one panel. */
const LeadSearchPanel: React.FC<Props> = ({ filters: f, onChange, staff, programs, sources, campaigns, months, extra, count, actions, before, compact }) => {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(false);
  const [custom, setCustom] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);

  const show = () => {
    setPhone(window.innerWidth < 768);
    setOpen(true);
  };

  const ranges = dateRanges(toISTDateKey(new Date()));
  const range = ranges.find((r) => r.from === f.from && r.to === f.to);
  const dateChoice = f.month !== 'ALL' ? f.month : custom ? 'CUSTOM' : range ? range.key : f.from || f.to ? 'CUSTOM' : 'ALL';
  const pickDate = (value: string) => {
    setCustom(value === 'CUSTOM');
    if (value === 'CUSTOM') return onChange({ month: 'ALL' });
    const r = ranges.find((x) => x.key === value);
    onChange({ from: r?.from || '', to: r?.to || '', month: r || value === 'ALL' ? 'ALL' : value });
  };

  const clear = () => {
    setCustom(false);
    onChange(NO_FILTERS);
  };

  const ownerName = staff.find((s) => s.login.toLowerCase() === f.owner.toLowerCase())?.name || f.owner;
  const chips: { label: string; off: Partial<LeadFilters> }[] = [];
  const chip = (on: boolean, label: string, off: Partial<LeadFilters>) => on && chips.push({ label, off });
  chip(!!f.name.trim(), `Name: ${f.name.trim()}`, { name: '' });
  chip(f.owner !== 'ALL', f.owner === 'NONE' ? 'Unassigned' : `Responsible: ${ownerName}`, { owner: 'ALL' });
  chip(f.month !== 'ALL', `Created: ${months.find((m) => m.value === f.month)?.label || f.month}`, { month: 'ALL' });
  chip(
    !!(f.from || f.to),
    `Created: ${
      range && !custom
        ? range.label
        : f.from && f.to
          ? `${formatIndianDate(f.from)} – ${formatIndianDate(f.to)}`
          : f.from
            ? `from ${formatIndianDate(f.from)}`
            : `until ${formatIndianDate(f.to)}`
    }`,
    { from: '', to: '' }
  );
  chip(f.stage !== 'ALL' && !compact, `Stage: ${CANONICAL_LEAD_STATUSES.find((s) => s.value === f.stage)?.label || f.stage}`, { stage: 'ALL' });
  chip(f.source !== 'ALL', `Source: ${f.source}`, { source: 'ALL' });
  chip(f.program !== 'ALL', `Program: ${visaTypeLabel(f.program)}`, { program: 'ALL' });
  chip(f.campaign !== 'ALL', `Source information: ${f.campaign}`, { campaign: 'ALL' });
  chip(f.quality !== 'ALL', `Lead quality: ${f.quality}`, { quality: 'ALL' });
  chip(!!f.city.trim(), `City: ${f.city.trim()}`, { city: '' });

  const setMore = (key: string, value: string): Partial<LeadFilters> => ({ more: { ...f.more, [key]: value } });
  for (const x of extra) {
    const v = (f.more[x.key] || '').trim();
    if (!v || v === '|') continue;
    let shown = v;
    if (x.type === 'select') shown = v === NOT_FILLED ? 'not filled' : (x.choices.find((c) => c.value === v)?.label || v).replace(/ \(\d+\)$/, '');
    if (x.type === 'date') {
      const [a, b] = v.split('|');
      shown = a && b ? `${formatIndianDate(a)} – ${formatIndianDate(b)}` : a ? `from ${formatIndianDate(a)}` : `until ${formatIndianDate(b)}`;
    }
    chips.push({ label: `${x.label}: ${shown}`, off: setMore(x.key, '') });
  }

  const select = (label: string, key: PlainKey, all: string, choices: Choice[]) => (
    <Field label={label}>
      <select aria-label={label} value={f[key]} onChange={(e) => onChange({ [key]: e.target.value })} className={fieldCls}>
        <option value="ALL">{all}</option>
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    </Field>
  );
  const text = (label: string, key: 'name' | 'city') => (
    <Field label={label}>
      <input aria-label={label} value={f[key]} onChange={(e) => onChange({ [key]: e.target.value })} className={fieldCls} />
    </Field>
  );
  const same = (list: string[]): Choice[] => list.map((v) => ({ value: v, label: v }));

  const fields = (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {text('Lead name', 'name')}
      {select('Responsible person', 'owner', 'Everyone', [
        { value: 'NONE', label: 'Unassigned' },
        ...staff.map((s) => ({ value: s.login, label: s.name })),
      ])}
      <Field label="Created on" wide>
        <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <select aria-label="Created on" value={dateChoice} onChange={(e) => pickDate(e.target.value)} className={fieldCls}>
            <option value="ALL">Any date</option>
            {ranges.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
            <option value="CUSTOM">Custom range</option>
            {months.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          {dateChoice === 'CUSTOM' && (
            <div className="flex w-full items-center gap-2">
              <DateField aria-label="Created from" value={f.from} max={f.to || undefined} onChange={(from) => onChange({ from })} className={fieldCls} />
              <span className="text-slate-400">–</span>
              <DateField aria-label="Created until" value={f.to} min={f.from || undefined} onChange={(to) => onChange({ to })} className={fieldCls} />
            </div>
          )}
        </div>
      </Field>
      {select('Stage', 'stage', 'All stages', CANONICAL_LEAD_STATUSES.map((s) => ({ value: s.value, label: s.label })))}
      {select('Source', 'source', 'All sources', same(sources))}
      {select('Program', 'program', 'All programs', programs.map((p) => ({ value: p, label: visaTypeLabel(p) })))}
      {select('Source information', 'campaign', 'All campaigns', same(campaigns))}
      {select('Lead quality', 'quality', 'Any', same([...LEAD_QUALITIES]))}
      {text('City', 'city')}
      {extra.map((x, i) => {
        const value = f.more[x.key] || '';
        const [a = '', b = ''] = x.type === 'date' ? value.split('|') : [];
        return (
          <React.Fragment key={x.key}>
            {x.group && x.group !== extra[i - 1]?.group && <h4 className="mt-2 border-t border-slate-200 pt-3 text-[13px] font-semibold text-slate-800 sm:col-span-2">{x.group}</h4>}
            <Field label={x.label} wide={x.type === 'date' || x.type === 'suggest'}>
              {x.type === 'suggest' && (
                <SuggestInput label={x.label} value={value} choices={x.suggestions} onChange={(v) => onChange(setMore(x.key, v))} className={fieldCls} />
              )}
              {x.type === 'select' && (
                <select aria-label={x.label} value={value} onChange={(e) => onChange(setMore(x.key, e.target.value))} className={fieldCls}>
                  <option value="">Any</option>
                  {x.choices.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              )}
              {x.type === 'text' && (
                <input aria-label={x.label} value={value} autoComplete="off" onChange={(e) => onChange(setMore(x.key, e.target.value))} className={fieldCls} />
              )}
              {x.type === 'date' && (
                <div className="flex items-center gap-2">
                  <DateField aria-label={`${x.label} from`} value={a} max={b || undefined} onChange={(d) => onChange(setMore(x.key, `${d}|${b}`))} className={fieldCls} />
                  <span className="text-slate-400">–</span>
                  <DateField aria-label={`${x.label} until`} value={b} min={a || undefined} onChange={(d) => onChange(setMore(x.key, `${a}|${d}`))} className={fieldCls} />
                </div>
              )}
            </Field>
          </React.Fragment>
        );
      })}
    </div>
  );

  const footer = (
    <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 p-3">
      <button type="button" onClick={clear} className="h-10 cursor-pointer rounded-xl px-4 text-[13px] font-semibold text-slate-600 hover:bg-slate-50">
        Reset
      </button>
      <button type="button" onClick={() => setOpen(false)} className="h-10 cursor-pointer rounded-xl bg-[#007aff] px-5 text-[13px] font-semibold text-white">
        Show {count} {count === 1 ? 'lead' : 'leads'}
      </button>
    </div>
  );

  const chipButtons = chips.length > 0 && (
    <>
      {chips.map((c) => (
        <button
          key={c.label}
          type="button"
          aria-label={`Remove filter ${c.label}`}
          onClick={() => {
            if ('from' in c.off) setCustom(false);
            onChange(c.off);
          }}
          className="inline-flex h-8 max-w-full shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 text-[12px] font-medium text-slate-700"
        >
          <span className="truncate">{c.label}</span>
          <X size={13} className="!h-[13px] !w-[13px] shrink-0" />
        </button>
      ))}
      <button type="button" onClick={clear} className="h-8 shrink-0 cursor-pointer whitespace-nowrap px-1.5 text-[13px] font-semibold">
        <span className="text-[#007aff]">Clear all</span>
      </button>
    </>
  );

  // Phones: every filter in a sheet from the bottom
  const sheet =
    open &&
      phone &&
      createPortal(
        <div className="fixed inset-0 z-[70] flex items-end bg-black/40" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Filters"
            onClick={(e) => e.stopPropagation()}
            className="sheet-up flex max-h-[88vh] w-full flex-col rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)]"
          >
            <div className="flex shrink-0 items-center justify-between px-4 pb-1 pt-3">
              <h3 className="text-[17px] font-semibold text-slate-900">Filters</h3>
              <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="grid h-9 w-9 cursor-pointer place-items-center text-slate-500">
                <X size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{fields}</div>
            {footer}
          </div>
        </div>,
        document.body
      );

  if (compact) {
    return (
      <>
        <div className="flex items-center gap-1 pb-1.5 pl-5 pr-3">
          <label className="sb min-w-0 flex-1">
            <Search />
            <input
              type="text"
              enterKeyHint="search"
              aria-label="Search leads"
              placeholder="Name, phone, city or lead ID"
              value={f.search}
              autoComplete="off"
              onChange={(e) => onChange({ search: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              className="show-hint"
            />
            {f.search && (
              <button type="button" aria-label="Clear search" onClick={() => onChange({ search: '' })} className="-mr-2 grid h-9 w-9 shrink-0 place-items-center">
                <X />
              </button>
            )}
          </label>
          <button type="button" aria-label={chips.length ? `Filters, ${chips.length} on` : 'Filters'} className={`ib shrink-0 ${chips.length ? 'f' : ''}`} onClick={show}>
            <SlidersHorizontal />
            <b></b>
          </button>
        </div>
        {chipButtons && (
          <div className="flex items-center gap-1.5 overflow-x-auto px-5 pb-1" style={{ scrollbarWidth: 'none' }}>
            {chipButtons}
          </div>
        )}
        {sheet}
      </>
    );
  }

  return (
    <div
      className="space-y-2"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          setOpen(false);
          input.current?.blur();
        }
      }}
    >
      {/* A press outside only closes the panel; it must not open the lead under it */}
      {open && !phone && <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />}
      <div className="flex flex-wrap items-center gap-2">
      {before}
      <div className={`relative w-full md:w-auto md:min-w-[300px] md:flex-1 ${open && !phone ? 'z-20' : ''}`}>
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          ref={input}
          type="text"
          aria-label="Filter and search"
          placeholder="Filter and search"
          title="Search name, lead ID, phone, email, city, campaign, notes, person"
          value={f.search}
          autoComplete="off"
          onChange={(e) => onChange({ search: e.target.value })}
          // On phones the box is for typing; the filters open from the button beside it
          onClick={() => window.innerWidth >= 768 && show()}
          onKeyDown={(e) => e.key === 'Enter' && setOpen(false)}
          className="show-hint h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-40 md:h-10 text-[14px] text-slate-800 focus:outline-none focus:border-blue-500"
        />
        <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
          {count !== undefined && <span className="pointer-events-none whitespace-nowrap px-1.5 text-[13px] text-slate-500">{count} shown</span>}
          {f.search && (
            <button type="button" aria-label="Clear search" onClick={() => onChange({ search: '' })} className="grid h-9 w-9 cursor-pointer place-items-center text-slate-400">
              <X size={16} />
            </button>
          )}
          <button
            type="button"
            aria-label="Filters"
            title="Filters"
            aria-expanded={open}
            onClick={() => (open ? setOpen(false) : show())}
            className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
          >
            <SlidersHorizontal size={16} />
          </button>
        </div>

        {open && !phone && (
          <div className="absolute left-0 top-full z-40 mt-1 flex w-full max-w-[760px] lg:min-w-[640px] max-h-[min(600px,70vh)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="min-h-0 flex-1 overflow-y-auto p-4">{fields}</div>
            {footer}
          </div>
        )}
      </div>
      {actions}
      </div>

      {chipButtons && <div className="flex flex-wrap items-center gap-1.5">{chipButtons}</div>}

      {sheet}
    </div>
  );
};

export default LeadSearchPanel;
