import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, X } from 'lucide-react';
import crmService from '../services/api/crmService';
import PhoneWeeklyReport from '../components/reports/PhoneWeeklyReport';
import { useAlert } from '../context/AlertContext';
import { CANONICAL_LEAD_STATUSES, LEAD_CATEGORIES, visaTypeLabel } from '../config/constants';
import { lastCallResult } from '../utils/callResult';
import { encryptLeadId } from '../utils/leadIdCrypto';
import { leadListState } from '../utils/leadListState';
import { leadNo } from '../utils/leadNumber';
import { toISTDateKey } from '../utils/dateTimeUtils';
import { REPORT_COLUMNS, dayText, leadDay, leadsBehind, weekStartOf, weeklyReport, weeksOfMonth, type ReportKey, type ReportWeek } from '../utils/weeklyReport';
import type { Lead } from '../types';

const BUTTON =
  'inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer';

const PHONE = '(max-width: 767px)';

const monthText = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

// Every month from the first lead to this week, newest first
const monthsBetween = (first: string, last: string) => {
  const list: string[] = [];
  let [y, m] = last.split('-').map(Number);
  while (list.length < 120) {
    const month = `${y}-${String(m).padStart(2, '0')}`;
    list.push(month);
    if (month <= first) break;
    m -= 1;
    if (m === 0) [y, m] = [y - 1, 12];
  }
  return list;
};

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="relative min-w-0 flex-1 md:flex-none">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        // Set here because the app's own style for inputs on phones adds padding that cuts the text
        style={{ padding: '0 32px 0 12px', borderRadius: 12 }}
        className="h-10 w-full text-[13px] font-semibold text-slate-700 cursor-pointer"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** One number of the table; tapping it shows its leads. */
function Count({ n, label, onOpen }: { n: number; label: string; onOpen: () => void }) {
  if (n === 0) return <span className="block px-2 py-3">0</span>;
  return (
    <button type="button" aria-label={`${n} leads: ${label}`} onClick={onOpen} className="block w-full px-2 py-3 text-[#007aff] hover:underline cursor-pointer">
      {n}
    </button>
  );
}

/** "Lost · Not interested": the stage, and the last call when there is one. */
const stageAndCall = (lead: Lead) => {
  const status = (lead.status || 'CREATED').toUpperCase();
  return [CANONICAL_LEAD_STATUSES.find((s) => s.value === status)?.label || status, lastCallResult(lead)?.label].filter(Boolean).join(' · ');
};

export default function WeeklyReport() {
  const { showAlert } = useAlert();
  const navigate = useNavigate();
  // The number that was tapped; no source means the grand total row
  const [picked, setPicked] = useState<{ key: ReportKey; source?: string } | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const narrow = window.matchMedia(PHONE);
    const change = () => setPhone(narrow.matches);
    narrow.addEventListener('change', change);
    return () => narrow.removeEventListener('change', change);
  }, []);

  const today = toISTDateKey(Date.now());
  const thisWeek = weekStartOf(today);
  const thisMonth = thisWeek.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [program, setProgram] = useState('ALL');

  const load = useCallback(async () => {
    try {
      const data: any = await crmService.getDetailedLeads();
      setLeads(Array.isArray(data) ? data : data?.content || []);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load leads');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const refresh = () => void load();
    refresh();
    window.addEventListener('crm-data-updated', refresh);
    window.addEventListener('app:pull-to-refresh', refresh);
    const timer = setInterval(refresh, 60000);
    return () => {
      window.removeEventListener('crm-data-updated', refresh);
      window.removeEventListener('app:pull-to-refresh', refresh);
      clearInterval(timer);
    };
  }, [load]);

  const months = useMemo(() => {
    let first = today;
    for (const l of leads) {
      const day = leadDay(l);
      if (day && day < first) first = day;
    }
    return monthsBetween(weekStartOf(first).slice(0, 7), thisMonth);
  }, [leads, today, thisMonth]);

  const weeks = useMemo(() => weeksOfMonth(month, today), [month, today]);
  const week = weeks.find((w) => w.start === weekStart) || weeks[0];
  const report = useMemo(() => weeklyReport(leads, week, program), [leads, week, program]);

  const pickedLeads = useMemo(
    () => (picked ? leadsBehind(leads, week, program, picked.key, picked.source) : []),
    [leads, week, program, picked]
  );
  useEffect(() => {
    if (!picked) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPicked(null);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [picked]);

  // On a phone the picked week can be outside the row; bring it into view without moving the page
  const weekRow = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const row = weekRow.current;
    const pill = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && pill) row.scrollLeft = pill.offsetLeft - row.offsetLeft - (row.clientWidth - pill.offsetWidth) / 2;
  }, [week.start]);

  const pickMonth = (next: string) => {
    setMonth(next);
    setWeekStart(next === thisMonth ? thisWeek : weeksOfMonth(next, today)[0].start);
  };

  const title = `${program === 'ALL' ? 'All Programs' : program} Lead Tracker`;

  // One Excel sheet per week, laid out like the table on the page
  const download = async (list: ReportWeek[], name: string) => {
    setExporting(true);
    try {
      const XLSX = await import('xlsx');
      const book = XLSX.utils.book_new();
      const last = REPORT_COLUMNS.length;
      for (const w of list) {
        const { rows, total } = weeklyReport(leads, w, program);
        const sheet = XLSX.utils.aoa_to_sheet([
          [title],
          [`From ${dayText(w.start)} to ${dayText(w.end)}`],
          ['Source', ...REPORT_COLUMNS.map((c) => c.label)],
          ...rows.map((r) => [r.source, ...REPORT_COLUMNS.map((c) => r.counts[c.key])]),
          ['GRAND TOTAL', ...REPORT_COLUMNS.map((c) => total[c.key])],
        ]);
        sheet['!merges'] = [0, 1].map((r) => ({ s: { r, c: 0 }, e: { r, c: last } }));
        sheet['!cols'] = [{ wch: 18 }, ...REPORT_COLUMNS.map((c) => ({ wch: Math.max(12, c.label.length + 2) }))];
        XLSX.utils.book_append_sheet(book, sheet, `${dayText(w.start)} to ${dayText(w.end).slice(0, 5)}`);
      }
      XLSX.writeFile(book, `${name}.xlsx`);
    } catch (err: any) {
      showAlert({ title: 'Download Excel', message: err?.message || 'Could not make the Excel file.' });
    } finally {
      setExporting(false);
    }
  };

  const fileProgram = program === 'ALL' ? '' : `-${program.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const noData = loading || (!!error && leads.length === 0);
  const downloadWeek = () => download([week], `weekly-report-${week.start}${fileProgram}`);
  const downloadMonth = () => download(weeks, `weekly-report-${month}${fileProgram}`);
  const monthOptions = months.map((m) => ({ value: m, label: monthText(m) }));
  const programOptions = [{ value: 'ALL', label: 'All programs' }, ...LEAD_CATEGORIES.map((c) => ({ value: c.label, label: c.label }))];

  // The leads behind the number that was tapped
  const pickedSheet = picked && (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={() => setPicked(null)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-leads-title"
        className="flex max-h-[85vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white sm:max-w-lg sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id="report-leads-title" className="text-[17px] font-semibold text-slate-900">
              {REPORT_COLUMNS.find((c) => c.key === picked.key)?.label} ({pickedLeads.length})
            </h2>
            <p className="text-[13px] text-slate-500">
              {picked.source || 'All sources'} · {shortDay(week.start)} – {shortDay(week.end)}
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={() => setPicked(null)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600 cursor-pointer">
            <X size={16} />
          </button>
        </div>
        <ul className="divide-y divide-slate-100 overflow-y-auto px-5 pb-[env(safe-area-inset-bottom)]">
          {pickedLeads.map((l) => (
            <li key={String(l.id)} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => navigate(`/leads/${encryptLeadId(l.id as any)}`, { state: leadListState(pickedLeads, true) })}
                  className="block max-w-full truncate text-left text-[14px] font-semibold text-[#007aff] hover:underline cursor-pointer"
                >
                  {l.customerName || 'No name'}
                </button>
                <p className="mt-0.5 text-[13px] text-slate-500">{[leadNo(l), l.phoneNumber, l.city].filter(Boolean).join(' · ')}</p>
                <p className="mt-0.5 text-[13px] text-slate-700">{stageAndCall(l)}</p>
              </div>
              <span className="shrink-0 text-[12px] text-slate-500">{visaTypeLabel(l.visaType)}</span>
            </li>
          ))}
          {pickedLeads.length === 0 && <li className="py-8 text-center text-[13px] text-slate-500">No leads now.</li>}
        </ul>
      </div>
    </div>
  );

  if (phone) {
    return (
      <>
        <PhoneWeeklyReport
          month={month}
          months={monthOptions}
          onMonth={pickMonth}
          program={program}
          programs={programOptions}
          onProgram={setProgram}
          weeks={weeks.map((w, i) => ({ start: w.start, label: `Week ${i + 1}`, days: `${shortDay(w.start)} – ${shortDay(w.end)}` }))}
          week={week.start}
          onWeek={setWeekStart}
          counting={week.end >= today}
          rows={report.rows}
          total={report.total}
          loading={loading}
          noData={noData}
          error={error}
          exporting={exporting}
          onDownload={(what) => (what === 'week' ? downloadWeek() : downloadMonth())}
          onOpen={(key, source) => setPicked({ key, source })}
        />
        {pickedSheet}
      </>
    );
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-4 pb-24">
      {/* Month, program and downloads */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex w-full gap-2 md:w-auto">
          <Select label="Month" value={month} onChange={pickMonth} options={monthOptions} />
          <Select
            label="Program"
            value={program}
            onChange={setProgram}
            options={programOptions}
          />
        </div>
        <div className="flex w-full gap-2 md:w-auto">
          <button
            type="button"
            disabled={exporting || noData}
            onClick={downloadWeek}
            className={`${BUTTON} flex-1 md:flex-none`}
          >
            <Download size={14} /> Download week
          </button>
          <button
            type="button"
            disabled={exporting || noData}
            onClick={downloadMonth}
            className={`${BUTTON} flex-1 md:flex-none`}
          >
            <Download size={14} /> Download month
          </button>
        </div>
      </div>

      {/* The weeks of the month */}
      <div ref={weekRow} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" style={{ scrollbarWidth: 'none' }}>
        {weeks.map((w, i) => (
          <button
            key={w.start}
            type="button"
            aria-pressed={w.start === week.start}
            onClick={() => setWeekStart(w.start)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold cursor-pointer ${
              w.start === week.start ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            Week {i + 1}
            <span className="font-normal opacity-70">
              {shortDay(w.start)} – {shortDay(w.end)}
            </span>
          </button>
        ))}
      </div>

      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">{error}</p>}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-[15px] font-semibold text-slate-900">{title}</h2>
          <p className="text-[13px] text-slate-500">
            From {dayText(week.start)} to {dayText(week.end)}
            {week.end >= today && ' · this week, still counting'}
          </p>
        </div>
        {noData ? (
          <p className="px-4 py-10 text-center text-[13px] text-slate-500">{loading ? 'Loading…' : 'No numbers to show.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th scope="col" className="sticky left-0 z-10 w-36 bg-slate-50 px-4 py-2.5 text-left font-semibold">
                    Source
                  </th>
                  {REPORT_COLUMNS.map((c) => (
                    <th key={c.key} scope="col" title={c.hint} className="px-2 py-2.5 text-center align-middle font-semibold leading-tight">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.source} className="border-b border-slate-100">
                    <th scope="row" className="sticky left-0 z-10 whitespace-nowrap bg-white px-4 py-3 text-left font-medium text-slate-900">
                      {r.source}
                    </th>
                    {REPORT_COLUMNS.map((c) => (
                      <td
                        key={c.key}
                        className={`text-center tabular-nums ${
                          r.counts[c.key] === 0 ? 'text-slate-400' : c.key === 'total' ? 'font-semibold text-slate-900' : 'text-slate-800'
                        }`}
                      >
                        <Count n={r.counts[c.key]} label={`${c.label}, ${r.source}`} onOpen={() => setPicked({ key: c.key, source: r.source })} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 font-semibold text-slate-900">
                  <th scope="row" className="sticky left-0 z-10 whitespace-nowrap bg-slate-50 px-4 py-3 text-left">
                    GRAND TOTAL
                  </th>
                  {REPORT_COLUMNS.map((c) => (
                    <td key={c.key} className="text-center tabular-nums">
                      <Count n={report.total[c.key]} label={`${c.label}, all sources`} onOpen={() => setPicked({ key: c.key })} />
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <details className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] text-slate-600">
        <summary className="cursor-pointer font-semibold text-slate-800">How each column is counted</summary>
        <ul className="mt-2 space-y-1.5">
          <li>Leads that came in during the week, with their status as it is now.</li>
          {REPORT_COLUMNS.map((c) => (
            <li key={c.key}>
              <span className="font-medium text-slate-800">{c.label}:</span> {c.hint}
            </li>
          ))}
        </ul>
      </details>

      {pickedSheet}
    </div>
  );
}
