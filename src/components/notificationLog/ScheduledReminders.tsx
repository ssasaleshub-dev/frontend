import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { notificationLogService, type ReminderPage, type ScheduledReminder } from '../../services/api/notificationLogService';
import DateField from '../DateField';

const PAGE_SIZE = 50;

const STATUS: Record<string, { label: string; color: string }> = {
  WAITING: { label: 'Waiting', color: 'bg-[#ff9500]/12 text-[#a05a00]' },
  SENT: { label: 'Alert sent', color: 'bg-[#007aff]/10 text-[#0a62c9]' },
  DONE: { label: 'Completed', color: 'bg-[#34c759]/12 text-[#1d7a35]' },
};

const stamp = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–';

/** The date and time the staff member picked, shown as typed (no timezone shift). */
const scheduledFor = (r: ScheduledReminder) => {
  if (!r.eventDate) return '–';
  const [y, m, d] = r.eventDate.split('-').map(Number);
  const [h, min] = (r.eventTime || '00:00').split(':').map(Number);
  return stamp(new Date(y, m - 1, d, h, min).toISOString());
};

function Badge({ status }: { status: string }) {
  const s = STATUS[status] || { label: status, color: 'bg-black/5 text-[#1c1c1e]' };
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.color}`}>{s.label}</span>;
}

function Details({ reminder: r }: { reminder: ScheduledReminder }) {
  const rows: [string, React.ReactNode][] = [
    ['Notes', r.description || '–'],
    ['Candidate', r.candidateName || r.candidateId ? `${r.candidateName || ''}${r.candidateId ? ` (lead ${r.candidateId})` : ''}` : '–'],
    ['Remind before', r.remindBeforeMinutes ? `${r.remindBeforeMinutes} minutes` : 'At the time'],
    ['Type', r.eventType || '–'],
    ['Priority', r.priority || '–'],
    ['Meeting link', r.meetingLink || '–'],
    ['Created', stamp(r.createdAt)],
    ['Last changed', stamp(r.updatedAt)],
  ];
  return (
    <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1 text-xs">
      {rows.map(([label, value]) => (
        <React.Fragment key={label}>
          <dt className="font-semibold text-[#1c1c1e]">{label}</dt>
          <dd className="whitespace-pre-wrap break-words text-[#6b6b70]">{value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

export default function ScheduledReminders() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState('');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<ReminderPage | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setPage(0);
    }, 350);
    return () => clearTimeout(timer);
  }, [typed]);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const result = await notificationLogService.reminders({ from, to, status, search, page, size: PAGE_SIZE });
      if (request !== latest.current) return;
      setData(result);
      setError('');
    } catch {
      if (request === latest.current) setError('Could not load the reminders.');
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [from, to, status, search, page]);

  useEffect(() => {
    load();
  }, [load]);

  const filter = (apply: () => void) => {
    apply();
    setPage(0);
    setOpenId(null);
  };

  const items = data?.items ?? [];
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  const control = 'h-9 !py-0 !text-[13px] rounded-lg border border-black/10 bg-white px-3 text-[#1c1c1e] outline-none focus:border-[#007aff]';
  const toggle = (id: string) => setOpenId(openId === id ? null : id);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-[12px] text-[#6b6b70]">
          From <DateField value={from} onChange={(value) => filter(() => setFrom(value))} className={control} />
        </label>
        <label className="flex items-center gap-1.5 text-[12px] text-[#6b6b70]">
          To <DateField value={to} onChange={(value) => filter(() => setTo(value))} className={control} />
        </label>
        <select value={status} onChange={(e) => filter(() => setStatus(e.target.value))} className={control} aria-label="Status">
          <option value="">Every status</option>
          {Object.entries(STATUS).map(([value, s]) => <option key={value} value={value}>{s.label}</option>)}
        </select>
        <label className="relative min-w-[200px] flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8e8e93]" />
          <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Search by staff, title, notes or candidate" title="Search by staff, title, notes or candidate" className={`${control} w-full pl-8`} />
        </label>
        <button type="button" onClick={load} className={control} aria-label="Refresh">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {error && <p role="alert" className="rounded-lg bg-[#ff3b30]/10 px-3 py-2 text-[13px] text-[#c2261d]">{error}</p>}

      <div className="overflow-hidden rounded-xl border border-black/[0.06] bg-white">
        <table className="hidden w-full table-fixed text-left text-[13px] md:table">
          <thead className="border-b border-black/[0.06] text-[11px] font-semibold uppercase text-[#8e8e93]">
            <tr>
              <th className="w-[180px] px-3 py-2">Scheduled for</th>
              <th className="w-[140px] px-3 py-2">Staff</th>
              <th className="px-3 py-2">Reminder</th>
              <th className="w-[200px] px-3 py-2">Candidate</th>
              <th className="w-[110px] px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/[0.05]">
            {items.map((r) => (
              <React.Fragment key={r.id}>
                <tr onClick={() => toggle(r.id)} className="cursor-pointer hover:bg-black/[0.02]">
                  <td className="px-3 py-2.5 text-[#6b6b70]">{scheduledFor(r)}</td>
                  <td className="truncate px-3 py-2.5">{r.userId}</td>
                  <td className="truncate px-3 py-2.5">
                    <span className="font-medium">{r.title}</span>
                    {r.description && <span className="text-[#8e8e93]"> · {r.description}</span>}
                  </td>
                  <td className="truncate px-3 py-2.5">{r.candidateName || '–'}</td>
                  <td className="px-3 py-2.5"><Badge status={r.status} /></td>
                </tr>
                {openId === r.id && (
                  <tr className="bg-black/[0.02]">
                    <td colSpan={5} className="px-3 py-3"><Details reminder={r} /></td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>

        <ul className="divide-y divide-black/[0.05] md:hidden">
          {items.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => toggle(r.id)} className="w-full px-3 py-3 text-left">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 truncate text-[14px] font-medium text-[#1c1c1e]">{r.title}</p>
                  <Badge status={r.status} />
                </div>
                <p className="truncate text-[12px] text-[#6b6b70]">{r.userId}{r.candidateName ? ` · ${r.candidateName}` : ''}</p>
                <p className="text-[11px] text-[#8e8e93]">{scheduledFor(r)}</p>
              </button>
              {openId === r.id && <div className="px-3 pb-3"><Details reminder={r} /></div>}
            </li>
          ))}
        </ul>

        {!items.length && (
          <p className="px-3 py-10 text-center text-[13px] text-[#8e8e93]">{loading ? 'Loading…' : 'No reminders for these filters.'}</p>
        )}
      </div>

      <div className="flex items-center justify-between text-[12px] text-[#6b6b70]">
        <span>{data?.total ?? 0} reminders</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className={`${control} disabled:opacity-40`}>Previous</button>
          <span>{page + 1} / {pages}</span>
          <button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} className={`${control} disabled:opacity-40`}>Next</button>
        </div>
      </div>
    </div>
  );
}
