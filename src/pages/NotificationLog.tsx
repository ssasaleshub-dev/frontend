import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, RefreshCw, Search } from 'lucide-react';
import {
  notificationLogService,
  type NotificationLogEntry,
  type NotificationLogPage,
  type NotificationLogQuery,
} from '../services/api/notificationLogService';
import ScheduledReminders from '../components/notificationLog/ScheduledReminders';
import DateField from '../components/DateField';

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
const OUTCOME_COLOR: Record<string, string> = {
  SENT: 'bg-[#34c759]/12 text-[#1d7a35]',
  FAILED: 'bg-[#ff3b30]/10 text-[#c2261d]',
  NO_DEVICE: 'bg-[#ff9500]/12 text-[#a05a00]',
};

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
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${OUTCOME_COLOR[status] || 'bg-black/5 text-[#1c1c1e]'}`}>
      {OUTCOMES[status] || status}
    </span>
  );
}

const manyDevices = (e: NotificationLogEntry) => (e.devices ?? 1) > 1;

function Details({ entry }: { entry: NotificationLogEntry }) {
  return (
    <div className="space-y-1 text-xs text-[#6b6b70] break-words">
      <p className="font-semibold text-[#1c1c1e]">{entry.title}</p>
      <p className="max-h-72 overflow-y-auto whitespace-pre-wrap text-[#1c1c1e]">{entry.message || (entry.message === '' ? 'Only the title was sent, with no message text.' : 'Message text was not saved for this one.')}</p>
      {manyDevices(entry) && (
        <p><span className="font-semibold text-[#1c1c1e]">Devices:</span> reached {entry.delivered} of {entry.devices}</p>
      )}
      {entry.detail && !manyDevices(entry) && <p><span className="font-semibold text-[#1c1c1e]">Detail:</span> {entry.detail}</p>}
      {entry.referenceType && (
        <p><span className="font-semibold text-[#1c1c1e]">About:</span> {eventName(entry.referenceType)} {entry.referenceId}</p>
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
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  const cards = [
    { label: 'Total', value: data?.summary.total },
    { label: 'Push', value: data?.summary.push },
    { label: 'Email', value: data?.summary.email },
    { label: 'In-app', value: data?.summary.inApp },
    { label: 'Not delivered', value: data?.summary.notDelivered, bad: true },
  ];
  const control = 'h-9 !py-0 !text-[13px] rounded-lg border border-black/10 bg-white px-3 text-[13px] text-[#1c1c1e] outline-none focus:border-[#007aff]';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-[#6b6b70]">Every push, email and in-app alert the system has sent.</p>
        <div className="flex gap-2">
          {!Capacitor.isNativePlatform() && (
            <button type="button" onClick={exportCsv} disabled={exporting || !items.length} className={`${control} flex items-center gap-1.5 disabled:opacity-40`}>
              <Download size={14} /> {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
          )}
          <button type="button" onClick={() => load()} className={control} aria-label="Refresh">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex max-w-full overflow-x-auto rounded-lg bg-black/[0.05] p-0.5">
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => filter(() => setRange(r.value))}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-[12px] font-medium ${range === r.value ? 'bg-white text-[#1c1c1e] shadow-sm' : 'text-[#6b6b70]'}`}
            >
              {r.label}
            </button>
          ))}
        </div>
        {range === 'custom' && (
          <>
            <DateField value={from} onChange={(value) => filter(() => setFrom(value))} className={control} aria-label="From date" />
            <DateField value={to} onChange={(value) => filter(() => setTo(value))} className={control} aria-label="To date" />
          </>
        )}
        <select value={channel} onChange={(e) => filter(() => setChannel(e.target.value))} className={control} aria-label="Channel">
          <option value="">Every channel</option>
          {Object.entries(CHANNELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select value={status} onChange={(e) => filter(() => setStatus(e.target.value))} className={control} aria-label="Outcome">
          <option value="">Every outcome</option>
          {Object.entries(OUTCOMES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <label className="relative min-w-[200px] flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8e8e93]" />
          <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Search by person, email or event" title="Search by person, email or event" className={`${control} w-full pl-8`} />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {cards.map((card) => (
          <div key={card.label} className="rounded-xl border border-black/[0.06] bg-white px-3 py-2.5">
            <p className="text-[11px] font-medium text-[#8e8e93]">{card.label}</p>
            <p className={`text-xl font-semibold ${card.bad && card.value ? 'text-[#c2261d]' : 'text-[#1c1c1e]'}`}>
              {card.value ?? '–'}
            </p>
          </div>
        ))}
      </div>

      {error && <p role="alert" className="rounded-lg bg-[#ff3b30]/10 px-3 py-2 text-[13px] text-[#c2261d]">{error}</p>}

      <div className="overflow-hidden rounded-xl border border-black/[0.06] bg-white">
        {/* Wide screens */}
        <table className="hidden w-full table-fixed text-left text-[13px] md:table">
          <thead className="border-b border-black/[0.06] text-[11px] font-semibold uppercase text-[#8e8e93]">
            <tr>
              <th className="w-[130px] px-3 py-2">When</th>
              <th className="w-[140px] px-3 py-2">Event</th>
              <th className="px-3 py-2">Message</th>
              <th className="w-[200px] px-3 py-2">To</th>
              <th className="w-[90px] px-3 py-2">Channel</th>
              <th className="w-[100px] px-3 py-2">Outcome</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/[0.05]">
            {items.map((entry) => (
              <React.Fragment key={entry.id}>
                <tr onClick={() => setOpenId(openId === entry.id ? null : entry.id)} className="cursor-pointer hover:bg-black/[0.02]">
                  <td className="px-3 py-2.5 text-[#6b6b70]">{when(entry.createdAt)}</td>
                  <td className="truncate px-3 py-2.5">{eventName(entry.type)}</td>
                  <td className="truncate px-3 py-2.5">
                    <span className="font-medium">{entry.title}</span>
                    {entry.message && <span className="text-[#8e8e93]"> · {entry.message}</span>}
                  </td>
                  <td className="truncate px-3 py-2.5" title={entry.recipient}>
                    {entry.recipient}
                    {manyDevices(entry) && <span className="text-[#8e8e93]"> · {entry.devices} devices</span>}
                  </td>
                  <td className="px-3 py-2.5">{CHANNELS[entry.channel] || entry.channel}</td>
                  <td className="px-3 py-2.5"><Outcome status={entry.status} /></td>
                </tr>
                {openId === entry.id && (
                  <tr className="bg-black/[0.02]">
                    <td colSpan={6} className="px-3 py-3"><Details entry={entry} /></td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>

        {/* Phones */}
        <ul className="divide-y divide-black/[0.05] md:hidden">
          {items.map((entry) => (
            <li key={entry.id}>
              <button type="button" onClick={() => setOpenId(openId === entry.id ? null : entry.id)} className="w-full px-3 py-3 text-left">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 truncate text-[14px] font-medium text-[#1c1c1e]">{entry.title}</p>
                  <Outcome status={entry.status} />
                </div>
                <p className="truncate text-[12px] text-[#6b6b70]">{CHANNELS[entry.channel]} to {entry.recipient}{manyDevices(entry) ? ` · ${entry.devices} devices` : ''}</p>
                <p className="text-[11px] text-[#8e8e93]">{when(entry.createdAt)} · {eventName(entry.type)}</p>
              </button>
              {openId === entry.id && <div className="px-3 pb-3"><Details entry={entry} /></div>}
            </li>
          ))}
        </ul>

        {!items.length && (
          <p className="px-3 py-10 text-center text-[13px] text-[#8e8e93]">{loading ? 'Loading…' : 'Nothing here for these filters.'}</p>
        )}
      </div>

      <div className="flex items-center justify-between text-[12px] text-[#6b6b70]">
        <span>{data?.total ?? 0} entries</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className={`${control} disabled:opacity-40`}>Previous</button>
          <span>{page + 1} / {pages}</span>
          <button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} className={`${control} disabled:opacity-40`}>Next</button>
        </div>
      </div>
    </div>
  );
}

export default function NotificationLog() {
  const [tab, setTab] = useState<'sent' | 'reminders'>('sent');
  const tabs = [
    { value: 'sent' as const, label: 'Sent messages' },
    { value: 'reminders' as const, label: 'Scheduled reminders' },
  ];

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-4 sm:px-8 space-y-3">
      <div className="inline-flex rounded-lg bg-black/[0.05] p-0.5">
        {tabs.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setTab(t.value)}
            className={`rounded-md px-4 py-1.5 text-[13px] font-semibold ${tab === t.value ? 'bg-white text-[#1c1c1e] shadow-sm' : 'text-[#6b6b70]'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'sent' ? <SentMessages /> : <ScheduledReminders />}
    </div>
  );
}
