import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronRight, Download } from 'lucide-react';
import { SkeletonBlock } from '../common/SkeletonLoader';
import { REPORT_COLUMNS, type ReportCounts, type ReportKey, type ReportRow } from '../../utils/weeklyReport';

interface Option {
  value: string;
  label: string;
}

interface Props {
  month: string;
  months: Option[];
  onMonth: (month: string) => void;
  program: string;
  programs: Option[];
  onProgram: (program: string) => void;
  weeks: { start: string; label: string; days: string }[];
  week: string;
  onWeek: (start: string) => void;
  /** The chosen week has not ended yet */
  counting: boolean;
  rows: ReportRow[];
  total: ReportCounts;
  loading: boolean;
  noData: boolean;
  error: string;
  exporting: boolean;
  onDownload: (what: 'week' | 'month') => void;
  /** Shows the leads behind a number; without a source: of all sources */
  onOpen: (key: ReportKey, source?: string) => void;
}

// Every lead is in exactly one of these, so together they are the whole bar
const CALLS: { key: ReportKey; label: string; color: string }[] = [
  { key: 'yetToTalk', label: 'Yet to talk', color: '#2f7de1' },
  { key: 'connected', label: 'Connected', color: '#1b8a3c' },
  { key: 'notConnected', label: 'Not connected', color: '#d98a00' },
];
const labelOf = (key: ReportKey) => REPORT_COLUMNS.find((c) => c.key === key)?.label || key;
const PROGRESS = REPORT_COLUMNS.filter((c) => c.key !== 'total' && !CALLS.some((x) => x.key === c.key));

/** A name and its number on one line; pressing it shows the leads. */
function Line({ label, n, onOpen, inner }: { label: string; n: number; onOpen: () => void; inner?: boolean }) {
  return (
    <button
      type="button"
      disabled={n === 0}
      aria-label={`${label}: ${n} leads`}
      onClick={onOpen}
      className={`flex w-full items-center gap-2 border-b border-[var(--line)] pr-4 text-left active:bg-[var(--soft)] ${inner ? 'h-11 pl-8 text-[14px]' : 'h-[50px] pl-5 text-[15px]'}`}
    >
      <span className={`min-w-0 flex-1 truncate ${n ? '' : 'text-[var(--muted)]'}`}>{label}</span>
      <span className={`tabular-nums ${n ? 'font-semibold' : 'text-[var(--muted)]'}`}>{n}</span>
      {n > 0 ? <ChevronRight className="!h-[16px] !w-[16px] text-[var(--faint)]" /> : <span className="w-4" />}
    </button>
  );
}

/** The weekly report on a phone: the same numbers as the table, from top to bottom instead of sideways (.crm-k). */
export default function PhoneWeeklyReport(p: Props) {
  const [menu, setMenu] = useState(false);
  const [openSource, setOpenSource] = useState('');
  const tabs = useRef<HTMLDivElement | null>(null);

  // The chosen week is always in view
  useEffect(() => {
    const box = tabs.current;
    const on = box?.querySelector<HTMLElement>('.on');
    if (box && on) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [p.week, p.weeks.length]);

  const select = (label: string, value: string, options: Option[], onChange: (v: string) => void) => (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      // Set here because the app's own style for inputs on phones adds padding that cuts the text
      style={{ padding: '0 28px 0 12px', borderRadius: 10, border: 0, boxShadow: 'none', backgroundColor: 'var(--soft)', color: 'var(--text)' }}
      className="h-[42px] min-w-0 flex-1 truncate"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );

  const all = p.total.total;
  const withLeads = p.rows.filter((r) => r.counts.total > 0);
  const without = p.rows.filter((r) => r.counts.total === 0).map((r) => r.source);
  const week = p.weeks.find((w) => w.start === p.week);

  return (
    <div className="crm-k" style={{ paddingBottom: 110 }}>
      <div className="top">
        <div className="hd">
          <h1>Weekly Report</h1>
          <i></i>
          <button type="button" className="ib disabled:opacity-40" aria-label="Download Excel" disabled={p.exporting || p.noData} onClick={() => setMenu(true)}>
            <Download />
          </button>
        </div>
        <div className="flex gap-2 px-5 pb-1.5">
          {select('Month', p.month, p.months, p.onMonth)}
          {select('Program', p.program, p.programs, p.onProgram)}
        </div>
        <div className="tabs" ref={tabs} role="group" aria-label="Week">
          {p.weeks.map((w) => (
            <button key={w.start} type="button" aria-pressed={w.start === p.week} className={`tab ${w.start === p.week ? 'on' : ''}`} onClick={() => p.onWeek(w.start)}>
              {w.label}
              <i>{w.days}</i>
            </button>
          ))}
        </div>
      </div>

      {p.error && (
        <p role="alert" className="mx-5 mt-3 rounded-xl bg-red-50 px-3 py-2 text-[13px] text-red-700">
          {p.error}
        </p>
      )}

      {p.loading ? (
        <div aria-busy="true" aria-label="Loading report" className="space-y-4 px-5 pt-5">
          <SkeletonBlock dark className="block h-9" width="35%" />
          <SkeletonBlock dark className="block h-3" width="100%" />
          {[70, 55, 62, 48, 66, 58].map((w) => (
            <SkeletonBlock key={w} dark className="block h-5" width={`${w}%`} />
          ))}
        </div>
      ) : p.noData ? (
        <div className="em">
          <b>No numbers to show</b>
        </div>
      ) : all === 0 ? (
        <div className="em">
          <b>{p.counting ? 'No leads yet this week' : 'No leads came in this week'}</b>
        </div>
      ) : (
        <>
          <section className="px-5 pt-4">
            <button type="button" aria-label={`Grand Total: ${all} leads`} onClick={() => p.onOpen('total')} className="flex min-h-11 items-baseline gap-2 text-left">
              <span className="text-[34px] font-bold leading-[40px]">{all}</span>
              <span className="text-[15px] text-[var(--muted)]">
                {all === 1 ? 'lead' : 'leads'} {p.counting ? 'so far this week' : 'came in'}
              </span>
            </button>
            <div aria-hidden="true" className="mt-2 flex h-3 gap-[2px] overflow-hidden rounded-[4px]">
              {CALLS.filter((c) => p.total[c.key] > 0).map((c) => (
                <span key={c.key} className="min-w-[4px]" style={{ flexGrow: p.total[c.key], flexBasis: 0, background: c.color }} />
              ))}
            </div>
            <div className="mt-1 grid grid-cols-3 gap-2">
              {CALLS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  disabled={p.total[c.key] === 0}
                  aria-label={`${labelOf(c.key)}: ${p.total[c.key]} leads`}
                  onClick={() => p.onOpen(c.key)}
                  className="min-w-0 rounded-lg py-2 text-left active:bg-[var(--soft)]"
                >
                  <span className="block text-[20px] font-semibold leading-[24px]">{p.total[c.key]}</span>
                  <span className="flex items-center gap-1.5 text-[12.5px] text-[var(--muted)]">
                    <span aria-hidden="true" className="h-2.5 w-1 shrink-0 rounded-[1px]" style={{ background: c.color }} />
                    <span className="truncate">{c.label}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="pt-5">
            <h2 className="border-b border-[var(--line)] px-5 pb-2 text-[16px] font-semibold">How far they have come</h2>
            {PROGRESS.map((c) => (
              <Line key={c.key} label={c.label} n={p.total[c.key]} onOpen={() => p.onOpen(c.key)} />
            ))}
          </section>

          <section className="pt-6">
            <h2 className="border-b border-[var(--line)] px-5 pb-2 text-[16px] font-semibold">By source</h2>
            {withLeads.map((r) => {
              const open = openSource === r.source;
              return (
                <div key={r.source}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenSource(open ? '' : r.source)}
                    className="flex w-full items-center gap-2 border-b border-[var(--line)] py-2.5 pl-5 pr-4 text-left active:bg-[var(--soft)]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{r.source}</span>
                      <span className="block truncate text-[12.5px] text-[var(--muted)]">
                        {CALLS.filter((c) => r.counts[c.key] > 0)
                          .map((c) => `${r.counts[c.key]} ${c.label.toLowerCase()}`)
                          .join(' · ')}
                      </span>
                    </span>
                    <span className="text-[16px] font-semibold tabular-nums">{r.counts.total}</span>
                    <ChevronDown className={`!h-[16px] !w-[16px] text-[var(--faint)] transition-transform ${open ? 'rotate-180' : ''}`} />
                  </button>
                  {open && REPORT_COLUMNS.map((c) => <Line key={c.key} inner label={c.label} n={r.counts[c.key]} onOpen={() => p.onOpen(c.key, r.source)} />)}
                </div>
              );
            })}
            {without.length > 0 && <p className="px-5 pt-3 text-[13px] text-[var(--muted)]">No leads from {without.join(', ')}.</p>}
          </section>

          <details className="mt-5 px-5 text-[13px] text-[var(--muted)]">
            <summary className="cursor-pointer py-3 text-[14px] font-semibold text-[var(--text)]">How each number is counted</summary>
            <ul className="space-y-1.5 pb-3">
              <li>Leads that came in during the week, with their status as it is now.</li>
              {REPORT_COLUMNS.map((c) => (
                <li key={c.key}>
                  <span className="font-medium text-[var(--text)]">{c.label}:</span> {c.hint}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}

      {menu &&
        createPortal(
          <div className="fixed inset-0 z-[80] flex items-end bg-black/40" onClick={() => setMenu(false)}>
            <div role="dialog" aria-modal="true" aria-label="Download Excel" className="sheet-up w-full rounded-t-3xl bg-white px-5 pt-3" style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}>
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-300" />
              <p className="pb-1 text-[17px] font-semibold text-slate-900">Download Excel</p>
              {(
                [
                  ['week', `${week?.label} only`, week?.days],
                  ['month', 'Whole month', p.months.find((m) => m.value === p.month)?.label],
                ] as const
              ).map(([what, label, days]) => (
                <button key={what} type="button" onClick={() => p.onDownload(what)} className="flex h-[52px] w-full cursor-pointer items-center justify-between gap-3 border-b border-slate-100 text-left text-[16px] text-slate-900">
                  {label}
                  <span className="text-[14px] text-slate-500">{days}</span>
                </button>
              ))}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
