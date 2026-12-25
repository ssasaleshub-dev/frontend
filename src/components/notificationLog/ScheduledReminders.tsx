import React, { useCallback, useEffect, useRef, useState } from 'react';
import { notificationLogService, type ReminderPage, type ScheduledReminder } from '../../services/api/notificationLogService';
import DateField from '../DateField';
import { CONTROL, FilterTabs, HEAD_ROW, PANEL, Pager, SearchBox, Status } from '../admin/ui';

const DATE = `${CONTROL} rounded-md border border-slate-300 bg-white px-3 text-slate-900 outline-none`;
const PAGE_SIZE = 50;

const STATUS: Record<string, { label: string; tone: 'amber' | 'blue' | 'green' }> = {
  WAITING: { label: 'Waiting', tone: 'amber' },
  SENT: { label: 'Alert sent', tone: 'blue' },
  DONE: { label: 'Completed', tone: 'green' },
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
  const s = STATUS[status];
  return <Status tone={s?.tone || 'grey'}>{s?.label || status}</Status>;
}

function Details({ reminder: r }: { reminder: ScheduledReminder }) {
  const rows: [string, React.ReactNode][] = [
    ['Notes', r.description || '–'],
    ['Candidate', r.candidateName || '–'],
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
          <dt className="font-semibold text-slate-900">{label}</dt>
          <dd className="whitespace-pre-wrap break-words text-slate-600">{value}</dd>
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
  const toggle = (id: string) => setOpenId(openId === id ? null : id);

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">{error}</p>}

      <div className={PANEL}>
        <FilterTabs
          value={status}
          onChange={(value) => filter(() => setStatus(value))}
          items={[{ value: '', label: 'All' }, ...Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label }))]}
        />
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-3">
          <SearchBox label="Search by staff, title, notes or candidate" value={typed} onChange={setTyped} />
          <label className="flex items-center gap-1.5 text-[13px] text-slate-600">
            From <DateField value={from} onChange={(value) => filter(() => setFrom(value))} className={DATE} />
          </label>
          <label className="flex items-center gap-1.5 text-[13px] text-slate-600">
            To <DateField value={to} onChange={(value) => filter(() => setTo(value))} className={DATE} />
          </label>
        </div>

        <table className="hidden w-full table-fixed text-left text-[13px] md:table">
          <thead>
            <tr className={HEAD_ROW}>
              <th className="w-[180px] px-4 py-2.5">Scheduled for</th>
              <th className="w-[140px] px-4 py-2.5">Staff</th>
              <th className="px-4 py-2.5">Reminder</th>
              <th className="w-[200px] px-4 py-2.5">Candidate</th>
              <th className="w-[130px] px-4 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((r) => (
              <React.Fragment key={r.id}>
                <tr onClick={() => toggle(r.id)} className="cursor-pointer hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-600">{scheduledFor(r)}</td>
                  <td className="truncate px-4 py-3">{r.userId}</td>
                  <td className="truncate px-4 py-3">
                    <span className="font-medium">{r.title}</span>
                    {r.description && <span className="text-slate-500"> · {r.description}</span>}
                  </td>
                  <td className="truncate px-4 py-3">{r.candidateName || '–'}</td>
                  <td className="px-4 py-3"><Badge status={r.status} /></td>
                </tr>
                {openId === r.id && (
                  <tr className="bg-slate-50">
                    <td colSpan={5} className="px-4 py-3"><Details reminder={r} /></td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>

        <ul className="divide-y divide-slate-100 md:hidden">
          {items.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => toggle(r.id)} className="w-full px-4 py-3 text-left">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 truncate text-[14px] font-medium text-slate-900">{r.title}</p>
                  <Badge status={r.status} />
                </div>
                <p className="truncate text-[12px] text-slate-600">{r.userId}{r.candidateName ? ` · ${r.candidateName}` : ''}</p>
                <p className="text-[11px] text-slate-500">{scheduledFor(r)}</p>
              </button>
              {openId === r.id && <div className="px-4 pb-3"><Details reminder={r} /></div>}
            </li>
          ))}
        </ul>

        {!items.length && (
          <p className="px-3 py-10 text-center text-[13px] text-slate-500">{loading ? 'Loading…' : 'No reminders for these filters.'}</p>
        )}
        <Pager page={page} pageSize={PAGE_SIZE} total={data?.total ?? 0} onPage={setPage} />
      </div>

    </div>
  );
}
