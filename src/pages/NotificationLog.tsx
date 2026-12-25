import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download } from 'lucide-react';
import {
  notificationLogService,
  type NotificationLogEntry,
  type NotificationLogPage,
  type NotificationLogQuery,
} from '../services/api/notificationLogService';
import ScheduledReminders from '../components/notificationLog/ScheduledReminders';
import DateField from '../components/DateField';
import { BTN, CONTROL, FilterTabs, HEAD_ROW, PANEL, Pager, SearchBox, SectionHead, Status } from '../components/admin/ui';

const DATE = `${CONTROL} rounded-md border border-slate-300 bg-white px-3 text-slate-900 outline-none`;
const PAGE_SIZE = 50;
const EXPORT_LIMIT = 20000;

type Range = 'all' | 'today' | '7' | '30' | 'custom';

const RANGES: { value: Range; label: string }[] = [
  { value: 'all', label: 'All dates' },
  { value: 'today', label: 'Today' },
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: 'custom', label: 'Pick dates' },
];

const CHANNELS: Record<string, string> = { PUSH: 'Push', EMAIL: 'Email', IN_APP: 'In-app' };
const OUTCOMES: Record<string, string> = { SENT: 'Sent', FAILED: 'Failed', NO_DEVICE: 'No device' };
const OUTCOME_TONE = { SENT: 'green', FAILED: 'red', NO_DEVICE: 'amber' } as const;

const eventName = (type?: string) => {
  const words = (type || 'General').replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Start of the given day in the viewer's own timezone. */
const dayStart = (date: string, addDays = 0) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d + addDays).toISOString();
};

function dateBounds(range: Range, from: string, to: string): { from?: string; to?: string } {
  if (range === 'all') return {};
  if (range === 'custom') {
    return { from: from ? dayStart(from) : undefined, to: to ? dayStart(to, 1) : undefined };
  }
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (range !== 'today') start.setDate(start.getDate() - (Number(range) - 1));
  return { from: start.toISOString() };
}

const csvCell = (value: unknown) => {
  let text = value === undefined || value === null ? '' : String(value);
  // A spreadsheet would run a cell that starts like a formula
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

function Outcome({ status }: { status: string }) {
  return <Status tone={OUTCOME_TONE[status as keyof typeof OUTCOME_TONE] || 'grey'}>{OUTCOMES[status] || status}</Status>;
}

const manyDevices = (e: NotificationLogEntry) => (e.devices ?? 1) > 1;

function Details({ entry }: { entry: NotificationLogEntry }) {
  return (
    <div className="space-y-1 text-xs text-slate-600 break-words">
      <p className="font-semibold text-slate-900">{entry.title}</p>
      <p className="max-h-72 overflow-y-auto whitespace-pre-wrap text-slate-900">{entry.message || (entry.message === '' ? 'Only the title was sent, with no message text.' : 'Message text was not saved for this one.')}</p>
      {manyDevices(entry) && (
        <p><span className="font-semibold text-slate-900">Devices:</span> reached {entry.delivered} of {entry.devices}</p>
      )}
      {entry.detail && !manyDevices(entry) && <p><span className="font-semibold text-slate-900">Detail:</span> {entry.detail}</p>}
      {entry.referenceType && (
        <p><span className="font-semibold text-slate-900">About:</span> {eventName(entry.referenceType)}</p>
      )}
    </div>
  );
}

function SentMessages() {
  const [range, setRange] = useState<Range>('7');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [channel, setChannel] = useState('');
  const [status, setStatus] = useState('');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<NotificationLogPage | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setPage(0);
    }, 350);
    return () => clearTimeout(timer);
  }, [typed]);

  const query = useCallback(
    (): NotificationLogQuery => ({ ...dateBounds(range, from, to), channel, status, search }),
    [range, from, to, channel, status, search]
  );

  const load = useCallback(
    async (quiet = false) => {
      const request = ++latest.current;
      if (!quiet) setLoading(true);
      try {
        const result = await notificationLogService.search({ ...query(), page, size: PAGE_SIZE });
        // Ignore an answer to a filter the user has already changed
        if (request !== latest.current) return;
        setData(result);
        setError('');
      } catch (e: any) {
        if (request !== latest.current) return;
        setError(e?.response?.status === 403 ? 'Only a super admin can see this page.' : 'Could not load the notification log.');
      } finally {
        if (request === latest.current) setLoading(false);
      }
    },
    [query, page]
  );

  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load(true);
    }, 20000);
    return () => clearInterval(timer);
  }, [load]);

  const filter = (apply: () => void) => {
    apply();
    setPage(0);
    setOpenId(null);
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const rows: NotificationLogEntry[] = [];
      let total = 0;
      for (let p = 0; p * 1000 < EXPORT_LIMIT; p++) {
        const result = await notificationLogService.search({ ...query(), page: p, size: 1000 });
        rows.push(...result.items);
        total = result.total;
        if (result.items.length < 1000) break;
      }
      const header = ['When', 'Event', 'Title', 'Message', 'To', 'Channel', 'Outcome', 'Detail'];
      const lines = rows.map((r) =>
        [
          new Date(r.createdAt).toLocaleString('en-IN'),
          eventName(r.type),
          r.title,
          r.message,
          r.recipient,
          CHANNELS[r.channel] || r.channel,
          OUTCOMES[r.status] || r.status,
          manyDevices(r) ? `Reached ${r.delivered} of ${r.devices} devices` : r.detail,
        ].map(csvCell).join(',')
      );
      const blob = new Blob(['﻿' + [header.map(csvCell).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `notification-log-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
      if (total > rows.length) setError(`Exported the newest ${rows.length} of ${total}. Pick a shorter date range for the rest.`);
    } catch {
      setError('Could not export. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const items = data?.items ?? [];
  const cards = [
    { label: 'Total', value: data?.summary.total },
    { label: 'Push', value: data?.summary.push },
    { label: 'Email', value: data?.summary.email },
    { label: 'In-app', value: data?.summary.inApp },
    { label: 'Not delivered', value: data?.summary.notDelivered, bad: true },
  ];

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">{error}</p>}

      <dl className={`${PANEL} grid grid-cols-3 sm:grid-cols-5 sm:divide-x sm:divide-slate-200`}>
        {cards.map((card) => (
          <div key={card.label} className="px-4 py-3">
            <dt className="text-[12px] text-slate-500">{card.label}</dt>
            <dd className={`text-[20px] font-semibold tabular-nums ${card.bad && card.value ? 'text-red-600' : 'text-slate-900'}`}>{card.value?.toLocaleString('en-IN') ?? '–'}</dd>
          </div>
        ))}
      </dl>

      <div className={PANEL}>
        <FilterTabs value={range} onChange={(value) => filter(() => setRange(value))} items={RANGES} />
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-3">
          <SearchBox label="Search by person, email or event" value={typed} onChange={setTyped} />
          {range === 'custom' && (
            <>
              <DateField value={from} onChange={(value) => filter(() => setFrom(value))} className={DATE} aria-label="From date" />
              <DateField value={to} onChange={(value) => filter(() => setTo(value))} className={DATE} aria-label="To date" />
            </>
          )}
          <select value={channel} onChange={(e) => filter(() => setChannel(e.target.value))} className={CONTROL} aria-label="Channel">
            <option value="">Every channel</option>
            {Object.entries(CHANNELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select value={status} onChange={(e) => filter(() => setStatus(e.target.value))} className={CONTROL} aria-label="Outcome">
            <option value="">Every outcome</option>
            {Object.entries(OUTCOMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {!Capacitor.isNativePlatform() && (
            <button type="button" onClick={exportCsv} disabled={exporting || !items.length} className={`${BTN} md:ml-auto`}>
              <Download size={14} /> {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
          )}
        </div>

        {/* Wide screens */}
        <table className="hidden w-full table-fixed text-left text-[13px] md:table">
          <thead>
            <tr className={HEAD_ROW}>
              <th className="w-[130px] px-4 py-2.5">When</th>
              <th className="w-[140px] px-4 py-2.5">Event</th>
              <th className="px-4 py-2.5">Message</th>
              <th className="w-[200px] px-4 py-2.5">To</th>
              <th className="w-[90px] px-4 py-2.5">Channel</th>
              <th className="w-[120px] px-4 py-2.5">Outcome</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((entry) => (
              <React.Fragment key={entry.id}>
                <tr onClick={() => setOpenId(openId === entry.id ? null : entry.id)} className="cursor-pointer hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-600">{when(entry.createdAt)}</td>
                  <td className="truncate px-4 py-3">{eventName(entry.type)}</td>
                  <td className="truncate px-4 py-3">
                    <span className="font-medium">{entry.title}</span>
                    {entry.message && <span className="text-slate-500"> · {entry.message}</span>}
                  </td>
                  <td className="truncate px-4 py-3" title={entry.recipient}>
                    {entry.recipient}
                    {manyDevices(entry) && <span className="text-slate-500"> · {entry.devices} devices</span>}
                  </td>
                  <td className="px-4 py-3">{CHANNELS[entry.channel] || entry.channel}</td>
                  <td className="px-4 py-3"><Outcome status={entry.status} /></td>
                </tr>
                {openId === entry.id && (
                  <tr className="bg-slate-50">
                    <td colSpan={6} className="px-4 py-3"><Details entry={entry} /></td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>

        {/* Phones */}
        <ul className="divide-y divide-slate-100 md:hidden">
          {items.map((entry) => (
            <li key={entry.id}>
              <button type="button" onClick={() => setOpenId(openId === entry.id ? null : entry.id)} className="w-full px-4 py-3 text-left">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 truncate text-[14px] font-medium text-slate-900">{entry.title}</p>
                  <Outcome status={entry.status} />
                </div>
                <p className="truncate text-[12px] text-slate-600">{CHANNELS[entry.channel]} to {entry.recipient}{manyDevices(entry) ? ` · ${entry.devices} devices` : ''}</p>
                <p className="text-[11px] text-slate-500">{when(entry.createdAt)} · {eventName(entry.type)}</p>
              </button>
              {openId === entry.id && <div className="px-4 pb-3"><Details entry={entry} /></div>}
            </li>
          ))}
        </ul>

        {!items.length && (
          <p className="px-3 py-10 text-center text-[13px] text-slate-500">{loading ? 'Loading…' : 'Nothing here for these filters.'}</p>
        )}
        <Pager page={page} pageSize={PAGE_SIZE} total={data?.total ?? 0} onPage={setPage} />
      </div>

    </div>
  );
}

export default function NotificationLog() {
  const [tab, setTab] = useState<'sent' | 'reminders'>('sent');

  return (
    <div className="space-y-4">
      <SectionHead title="Notification log" note="Every push, email and in-app alert the system has sent, and the reminders still to come" />
      <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
        {([['sent', 'Sent messages'], ['reminders', 'Scheduled reminders']] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={tab === value}
            onClick={() => setTab(value)}
            className={`h-8 rounded-md px-3.5 text-[13px] cursor-pointer ${tab === value ? 'bg-slate-900 font-semibold text-white' : 'font-medium text-slate-700'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'sent' ? <SentMessages /> : <ScheduledReminders />}
    </div>
  );
}
