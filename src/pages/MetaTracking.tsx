import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axiosClient from '../services/api/axiosClient';
import crmService from '../services/api/crmService';
import { leadNo } from '../utils/leadNumber';
import type { Lead } from '../types';

interface CapiEvent {
  id: number;
  lead_id?: number;
  leadId?: number;
  event_name?: string;
  eventName?: string;
  status: string;
  attempts: number;
  last_error?: string;
  lastError?: string;
  created_at?: string;
  createdAt?: string;
  sent_at?: string;
  sentAt?: string;
  next_retry_at?: string;
  nextRetryAt?: string;
  dataset_id?: string;
  datasetId?: string;
}

interface Summary {
  enabled: boolean;
  datasetId: string;
  accounts?: { name: string; datasetId: string }[];
  sent: number;
  failed: number;
  pending: number;
}

const statusOf = (l: Lead) => (l.status || 'CREATED').toUpperCase();
const sourceOf = (l: Lead) => {
  const p = String((l as any).platform || '').toUpperCase();
  if (p === 'FB') return 'Facebook';
  if (p === 'IG') return 'Instagram';
  if (p === 'WHATSAPP') return 'WhatsApp';
  if (!p && (l as any).isOrganic) return 'Organic';
  return p ? p.charAt(0) + p.slice(1).toLowerCase() : 'Manual / other';
};
const when = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' });
};

// Stage groups for the numbers the client asked for
const QUALIFIED_UP = ['QUALIFIED', 'COUNSELLING_COMPLETED', 'PROPOSAL_SENT', 'NEGOTIATION', 'CONVERTED', 'WON'];

const EVENT_FETCH = 200;
const EVENT_ROWS = 20;
const CAMPAIGN_ROWS = 8;

const CARD = 'overflow-hidden rounded-2xl border border-slate-200 bg-white';
const HEAD_ROW = 'border-b border-slate-200 bg-slate-50 text-[12px] font-semibold text-slate-600';
const MORE = 'w-full border-t border-slate-100 px-4 py-3 text-[13px] font-semibold text-[#007aff] hover:bg-slate-50 cursor-pointer';

const num = (n: number) => n.toLocaleString('en-IN');
const percent = (part: number, of: number) => {
  if (!of || !part) return '0%';
  const p = (part / of) * 100;
  return p < 1 ? '<1%' : `${p < 10 ? Math.round(p * 10) / 10 : Math.round(p)}%`;
};

function CardHead({ title, note, children }: { title: string; note?: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 md:px-5">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-slate-900">{title}</h2>
        {note && <p className="text-[13px] text-slate-500">{note}</p>}
      </div>
      {children}
    </div>
  );
}

function Bar({ part, of }: { part: number; of: number }) {
  return (
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
      <div className="h-full rounded-full bg-[#007aff]" style={{ width: of ? `${(part / of) * 100}%` : 0, minWidth: part ? 4 : 0 }} />
    </div>
  );
}

/** Zeros are kept quiet, so the numbers that matter stand out */
function Count({ value }: { value: number }) {
  return <span className={value ? 'font-medium text-slate-900' : 'text-slate-400'}>{num(value)}</span>;
}

function EventStatus({ event }: { event: CapiEvent }) {
  const failed = event.status === 'FAILED';
  const sent = event.status === 'SENT';
  const error = event.last_error || event.lastError;
  const retryAt = event.next_retry_at || event.nextRetryAt;
  return (
    <>
      <span className="inline-flex items-center gap-1.5 text-slate-800">
        <span className={`h-2 w-2 rounded-full ${sent ? 'bg-emerald-500' : failed ? 'bg-red-500' : 'bg-amber-500'}`} />
        {sent ? 'Sent' : failed ? 'Failed' : 'Waiting'}
        {failed && <span className="text-[12px] text-slate-500">{retryAt ? `tries again ${when(retryAt)}` : 'stopped trying'}</span>}
      </span>
      {error && (
        <p className="mt-0.5 max-w-[320px] truncate text-[12px] text-slate-500" title={error}>
          {error}
        </p>
      )}
    </>
  );
}

export default function MetaTracking() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [events, setEvents] = useState<CapiEvent[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'ALL' | 'SENT' | 'FAILED' | 'PENDING'>('ALL');
  const [toast, setToast] = useState('');
  const [allCampaigns, setAllCampaigns] = useState(false);
  const [eventLimit, setEventLimit] = useState(EVENT_ROWS);

  const load = useCallback(async () => {
    try {
      const [l, s, e]: any[] = await Promise.all([
        crmService.getDetailedLeads(),
        axiosClient.get('/api/admin/meta-capi/summary'),
        axiosClient.get('/api/admin/meta-capi/events', { params: { limit: EVENT_FETCH } }),
      ]);
      setLeads((Array.isArray(l) ? l : l?.content || []) as Lead[]);
      setSummary(s);
      setEvents(Array.isArray(e) ? e : []);
      setError('');
    } catch (err: any) {
      setError(err?.message || 'Could not load');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    window.addEventListener('app:pull-to-refresh', load);
    return () => {
      clearInterval(t);
      window.removeEventListener('app:pull-to-refresh', load);
    };
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const leadOf = useMemo(() => new Map(leads.map((l) => [Number(l.id), l])), [leads]);

  const counts = useMemo(() => {
    const c = { total: leads.length, qualified: 0, counselling: 0, applications: 0, admissions: 0, visa: 0 };
    for (const l of leads) {
      const st = statusOf(l);
      if (QUALIFIED_UP.includes(st)) c.qualified++;
      if (['COUNSELLING_COMPLETED', 'PROPOSAL_SENT', 'NEGOTIATION', 'CONVERTED', 'WON'].includes(st)) c.counselling++;
      if (['NEGOTIATION', 'CONVERTED', 'WON'].includes(st)) c.applications++;
      if (['CONVERTED', 'WON'].includes(st)) c.admissions++;
      if (st === 'WON') c.visa++;
    }
    return c;
  }, [leads]);

  const bySource = useMemo(() => {
    const m = new Map<string, { name: string; total: number; qualified: number; won: number }>();
    for (const l of leads) {
      const name = sourceOf(l);
      const r = m.get(name) || { name, total: 0, qualified: 0, won: 0 };
      r.total++;
      if (QUALIFIED_UP.includes(statusOf(l))) r.qualified++;
      if (statusOf(l) === 'WON') r.won++;
      m.set(name, r);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [leads]);

  const byCampaign = useMemo(() => {
    const m = new Map<string, { name: string; total: number; qualified: number; counselling: number; applications: number; admissions: number; visa: number }>();
    for (const l of leads) {
      const name = l.campaignName || 'No campaign';
      const r = m.get(name) || { name, total: 0, qualified: 0, counselling: 0, applications: 0, admissions: 0, visa: 0 };
      const st = statusOf(l);
      r.total++;
      if (QUALIFIED_UP.includes(st)) r.qualified++;
      if (['COUNSELLING_COMPLETED', 'PROPOSAL_SENT', 'NEGOTIATION', 'CONVERTED', 'WON'].includes(st)) r.counselling++;
      if (['NEGOTIATION', 'CONVERTED', 'WON'].includes(st)) r.applications++;
      if (['CONVERTED', 'WON'].includes(st)) r.admissions++;
      if (st === 'WON') r.visa++;
      m.set(name, r);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [leads]);

  const accounts = summary?.accounts || [];
  const accountOf = (e: CapiEvent) => {
    const id = e.dataset_id || e.datasetId || summary?.datasetId;
    return accounts.find((a) => a.datasetId === id)?.name || id || '—';
  };

  const shownEvents = events.filter((e) => filter === 'ALL' || e.status === filter);

  const retryOne = async (id: number) => {
    setBusy(true);
    try {
      await axiosClient.post(`/api/admin/meta-capi/events/${id}/retry`);
      setToast('Retried');
      await load();
    } catch (e: any) {
      setToast(e?.message || 'Could not retry');
    } finally {
      setBusy(false);
    }
  };

  const retryAll = async () => {
    setBusy(true);
    try {
      await axiosClient.post('/api/admin/meta-capi/retry-failed');
      setToast('Retried all failed events');
      await load();
    } catch (e: any) {
      setToast(e?.message || 'Could not retry');
    } finally {
      setBusy(false);
    }
  };

  const leadText = (e: CapiEvent) => {
    const lead = leadOf.get(Number(e.lead_id ?? e.leadId));
    if (!lead) return 'Lead no longer in the list';
    const no = leadNo(lead);
    return (
      <>
        {no && <span className="mr-1.5 font-normal tabular-nums text-slate-500">#{no}</span>}
        {lead.customerName || 'No name'}
      </>
    );
  };
  const timeOf = (e: CapiEvent) => when(e.sent_at || e.sentAt || e.created_at || e.createdAt);
  const retryButton = (e: CapiEvent) =>
    e.status === 'FAILED' && (
      <button type="button" disabled={busy} onClick={() => retryOne(e.id)} className="shrink-0 text-[13px] font-semibold text-[#007aff] disabled:opacity-40 cursor-pointer">
        Retry
      </button>
    );

  // How far the leads have come, one step after the other
  const steps: { label: string; value: number }[] = [
    { label: 'All leads', value: counts.total },
    { label: 'Qualified', value: counts.qualified },
    { label: 'Counselling done', value: counts.counselling },
    { label: 'Application started', value: counts.applications },
    { label: 'Admission confirmed', value: counts.admissions },
    { label: 'Visa success', value: counts.visa },
  ];

  const tabs = [
    { key: 'ALL', label: 'All', count: (summary?.sent ?? 0) + (summary?.failed ?? 0) + (summary?.pending ?? 0) },
    { key: 'SENT', label: 'Sent', count: summary?.sent ?? 0 },
    { key: 'FAILED', label: 'Failed', count: summary?.failed ?? 0 },
    { key: 'PENDING', label: 'Waiting', count: summary?.pending ?? 0 },
  ] as const;

  const lastSent = events.find((e) => e.status === 'SENT');
  const campaigns = allCampaigns ? byCampaign : byCampaign.slice(0, CAMPAIGN_ROWS);
  const eventRows = shownEvents.slice(0, eventLimit);

  return (
    <div className="mx-auto max-w-[1500px] space-y-4 pb-24">
      {/* The top bar with the page name is hidden on phones */}
      <h1 className="text-[22px] font-bold tracking-tight text-slate-900 md:hidden">Meta Tracking</h1>

      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">{error}</p>}
      {loading && <p className="py-10 text-center text-sm text-slate-500">Loading…</p>}

      {!loading && summary && (
        <>
          {/* Is it working? */}
          <section className={`${CARD} flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between md:px-5`}>
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${summary.enabled ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                {summary.enabled ? 'Sending to Meta is on' : 'Sending to Meta is off'}
              </p>
              <p className="mt-1 text-[13px] text-slate-500">
                {summary.enabled
                  ? "When a lead's stage changes, Meta is told, so your ads can find more people like your good leads."
                  : 'The access token is not set on the server. Nothing is sent until it is added.'}
              </p>
              {accounts.length > 0 && (
                <p className="mt-1 break-words text-[12px] text-slate-500">
                  {accounts.map((a) => `${a.name} account, dataset ${a.datasetId}`).join(' · ')}
                </p>
              )}
            </div>
            <dl className="grid shrink-0 grid-cols-3 divide-x divide-slate-200 border-t border-slate-200 pt-3 text-center md:border-t-0 md:pt-0">
              {[
                { label: 'Sent', value: summary.sent, tone: 'text-slate-900' },
                { label: 'Failed', value: summary.failed, tone: summary.failed ? 'text-red-600' : 'text-slate-900' },
                { label: 'Waiting', value: summary.pending, tone: summary.pending ? 'text-amber-600' : 'text-slate-900' },
              ].map((x) => (
                <div key={x.label} className="px-3 md:min-w-24 md:px-5">
                  <dd className={`text-[22px] font-bold leading-tight tabular-nums ${x.tone}`}>{num(x.value)}</dd>
                  <dt className="text-[12px] text-slate-500">{x.label}</dt>
                </div>
              ))}
            </dl>
          </section>

          {/* Lead journey */}
          <section className={CARD}>
            <CardHead title="Lead journey" note="How many leads reached each stage, or went further" />
            <div className="grid grid-cols-2 gap-x-5 gap-y-5 p-4 md:grid-cols-3 md:px-5 xl:grid-cols-6">
              {steps.map((s, i) => (
                <div key={s.label} className="min-w-0">
                  <p className="truncate text-[12px] font-medium text-slate-500">{s.label}</p>
                  <p className="mt-0.5 flex items-baseline gap-1.5">
                    <span className="text-[24px] font-bold leading-tight tabular-nums text-slate-900">{num(s.value)}</span>
                    {i > 0 && <span className="text-[12px] tabular-nums text-slate-500">{percent(s.value, counts.total)}</span>}
                  </p>
                  <Bar part={s.value} of={counts.total} />
                </div>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
            {/* Campaigns */}
            <section className={`${CARD} xl:col-span-2`}>
              <CardHead title="Campaigns" note="Which campaign brings leads that move forward" />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-[13px]">
                  <thead>
                    <tr className={HEAD_ROW}>
                      <th className="sticky left-0 z-10 bg-slate-50 px-4 py-2.5 md:px-5">Campaign</th>
                      <th className="px-3 py-2.5 text-right">Leads</th>
                      <th className="px-3 py-2.5 text-right">Qualified</th>
                      <th className="px-3 py-2.5 text-right">Counselling</th>
                      <th className="px-3 py-2.5 text-right">Applications</th>
                      <th className="px-3 py-2.5 text-right">Admissions</th>
                      <th className="px-4 py-2.5 text-right md:px-5">Visa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {campaigns.map((r) => (
                      <tr key={r.name}>
                        <td className="sticky left-0 z-10 w-44 max-w-44 bg-white px-4 py-3 md:w-auto md:max-w-[320px] md:px-5">
                          <p className="truncate font-medium text-slate-900" title={r.name}>
                            {r.name}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900">{num(r.total)}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                          <Count value={r.qualified} />
                          {r.qualified > 0 && <span className="ml-1.5 text-[12px] text-slate-500">{percent(r.qualified, r.total)}</span>}
                        </td>
                        {[r.counselling, r.applications, r.admissions].map((n, i) => (
                          <td key={i} className="px-3 py-3 text-right tabular-nums">
                            <Count value={n} />
                          </td>
                        ))}
                        <td className="px-4 py-3 text-right tabular-nums md:px-5">
                          <Count value={r.visa} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {byCampaign.length === 0 && <p className="px-4 py-8 text-center text-[13px] text-slate-500">No leads yet.</p>}
              {byCampaign.length > CAMPAIGN_ROWS && (
                <button type="button" onClick={() => setAllCampaigns((v) => !v)} className={MORE}>
                  {allCampaigns ? 'Show less' : `Show all ${byCampaign.length} campaigns`}
                </button>
              )}
            </section>

            {/* Sources */}
            <section className={CARD}>
              <CardHead title="Where leads come from" />
              <ul className="divide-y divide-slate-100">
                {bySource.map((r) => (
                  <li key={r.name} className="px-4 py-3 md:px-5">
                    <p className="flex items-baseline justify-between gap-3 text-[13px]">
                      <span className="font-medium text-slate-900">{r.name}</span>
                      <span className="tabular-nums text-slate-500">
                        <span className="font-semibold text-slate-900">{num(r.total)}</span> · {percent(r.total, counts.total)}
                      </span>
                    </p>
                    <Bar part={r.total} of={counts.total} />
                    <p className="mt-1.5 text-[12px] text-slate-500">
                      {num(r.qualified)} qualified · {num(r.won)} visa success
                    </p>
                  </li>
                ))}
              </ul>
              {bySource.length === 0 && <p className="px-4 py-8 text-center text-[13px] text-slate-500">No leads yet.</p>}
            </section>
          </div>

          {/* What was sent */}
          <section className={CARD}>
            <CardHead
              title="Updates sent to Meta"
              note={lastSent ? `Last sent ${when(lastSent.sent_at || lastSent.sentAt)}` : 'Nothing sent yet'}
            >
              {summary.failed > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={retryAll}
                  className="h-9 shrink-0 rounded-xl bg-[#007aff] px-4 text-[13px] font-semibold text-white disabled:opacity-40 cursor-pointer"
                >
                  Retry all failed
                </button>
              )}
            </CardHead>
            <div className="flex gap-2 overflow-x-auto px-4 py-3 md:px-5" style={{ scrollbarWidth: 'none' }}>
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={filter === t.key}
                  onClick={() => {
                    setFilter(t.key);
                    setEventLimit(EVENT_ROWS);
                  }}
                  className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold cursor-pointer ${
                    filter === t.key ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {t.label} <span className="font-normal tabular-nums opacity-70">{num(t.count)}</span>
                </button>
              ))}
            </div>

            {/* Computer: table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className={`border-t ${HEAD_ROW}`}>
                    <th className="px-5 py-2.5">Lead</th>
                    <th className="px-3 py-2.5">Stage sent</th>
                    <th className="px-3 py-2.5">Account</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Tries</th>
                    <th className="px-3 py-2.5">When</th>
                    <th className="px-5 py-2.5">
                      <span className="sr-only">Retry</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {eventRows.map((e) => (
                    <tr key={e.id} className="align-top">
                      <td className="px-5 py-3 font-medium text-slate-900">{leadText(e)}</td>
                      <td className="px-3 py-3 text-slate-800">{e.event_name || e.eventName}</td>
                      <td className="px-3 py-3 text-slate-600">{accountOf(e)}</td>
                      <td className="px-3 py-3">
                        <EventStatus event={e} />
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-600">{e.attempts}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-600">{timeOf(e)}</td>
                      <td className="px-5 py-3 text-right">{retryButton(e)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phone: list */}
            <ul className="divide-y divide-slate-100 border-t border-slate-200 md:hidden">
              {eventRows.map((e) => (
                <li key={e.id} className="px-4 py-3 text-[13px]">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 break-words font-medium text-slate-900">{leadText(e)}</p>
                    <span className="shrink-0 text-[12px] text-slate-500">{timeOf(e)}</span>
                  </div>
                  <div className="mt-1 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="mb-0.5 text-slate-600">{e.event_name || e.eventName}</p>
                      <EventStatus event={e} />
                    </div>
                    {retryButton(e)}
                  </div>
                </li>
              ))}
            </ul>

            {shownEvents.length === 0 && (
              <p className="border-t border-slate-100 px-4 py-10 text-center text-[13px] text-slate-500">
                {filter === 'ALL' ? "Nothing here yet. Updates appear when a lead's stage changes." : 'None in the latest updates.'}
              </p>
            )}
            {shownEvents.length > eventLimit && (
              <button type="button" onClick={() => setEventLimit((n) => n + EVENT_ROWS)} className={MORE}>
                Show more
              </button>
            )}
            {shownEvents.length <= eventLimit && events.length >= EVENT_FETCH && (
              <p className="border-t border-slate-100 px-4 py-3 text-center text-[12px] text-slate-500">Only the latest {EVENT_FETCH} updates are listed.</p>
            )}
          </section>
        </>
      )}

      {toast && <div className="fixed bottom-24 left-1/2 z-[90] -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-[13px] text-white shadow-lg">{toast}</div>}
    </div>
  );
}
