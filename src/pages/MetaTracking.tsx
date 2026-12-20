import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import axiosClient from '../services/api/axiosClient';
import crmService from '../services/api/crmService';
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

export default function MetaTracking() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [events, setEvents] = useState<CapiEvent[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'ALL' | 'SENT' | 'FAILED' | 'PENDING'>('ALL');
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    try {
      const [l, s, e]: any[] = await Promise.all([
        crmService.getDetailedLeads(),
        axiosClient.get('/api/admin/meta-capi/summary'),
        axiosClient.get('/api/admin/meta-capi/events', { params: { limit: 200 } }),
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
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const nameOfLead = useMemo(() => {
    const m = new Map<number, string>();
    for (const l of leads) m.set(Number(l.id), l.customerName || 'Lead ' + l.id);
    return (id?: number) => (id != null ? m.get(Number(id)) || 'Lead ' + id : '—');
  }, [leads]);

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

  const kpis: [string, number, string][] = [
    ['Total leads', counts.total, 'text-slate-900'],
    ['Qualified or further', counts.qualified, 'text-purple-600'],
    ['Counselling done or further', counts.counselling, 'text-indigo-600'],
    ['Applications started', counts.applications, 'text-amber-600'],
    ['Admissions confirmed', counts.admissions, 'text-emerald-600'],
    ['Visa success', counts.visa, 'text-emerald-700'],
  ];

  return (
    <div className="mx-auto max-w-[1300px] space-y-6 pb-20">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-slate-900">Meta Tracking</h1>
          <p className="mt-1 text-[14px] text-slate-500">Your leads, and the stage changes sent back to Meta</p>
        </div>
        <button
          type="button"
          onClick={() => load()}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 cursor-pointer"
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {summary && !summary.enabled && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-[13px] text-amber-800">
          Sending to Meta is switched off, because the access token is not set on the server. Nothing is sent until it is added.
        </p>
      )}
      {accounts.length > 0 && (
        <p className="text-[13px] text-slate-500">
          Connected Meta accounts: {accounts.map((a) => `${a.name} (${a.datasetId})`).join(', ')}
        </p>
      )}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-[13px] text-red-700">{error}</p>}
      {loading && <p className="py-10 text-center text-sm text-slate-500">Loading…</p>}

      {!loading && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {kpis.map(([label, value, tone]) => (
              <div key={label} className="rounded-2xl border border-slate-200 p-3.5">
                <p className="text-[12px] text-slate-500">{label}</p>
                <p className={`mt-1 text-[26px] font-bold leading-none ${tone}`}>{value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {([
              ['Events sent to Meta', summary?.sent ?? 0, 'text-emerald-600', 'SENT'],
              ['Failed events', summary?.failed ?? 0, 'text-red-600', 'FAILED'],
              ['Waiting to send', summary?.pending ?? 0, 'text-amber-600', 'PENDING'],
            ] as const).map(([label, value, tone, key]) => (
              <button
                key={label}
                type="button"
                onClick={() => setFilter(filter === key ? 'ALL' : key)}
                className={`rounded-2xl border p-3.5 text-left cursor-pointer ${filter === key ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200'}`}
              >
                <p className="text-[12px] text-slate-500">{label}</p>
                <p className={`mt-1 text-[26px] font-bold leading-none ${tone}`}>{value}</p>
              </button>
            ))}
          </div>

          <section>
            <h2 className="mb-2 text-[16px] font-semibold text-slate-900">Leads by source</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-slate-200 text-[12px] font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-3">Source</th>
                    <th className="py-2 pr-3 text-right">Leads</th>
                    <th className="py-2 pr-3 text-right">Qualified or further</th>
                    <th className="py-2 text-right">Visa success</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bySource.map((r) => (
                    <tr key={r.name}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{r.name}</td>
                      <td className="py-2.5 pr-3 text-right font-semibold">{r.total}</td>
                      <td className="py-2.5 pr-3 text-right text-purple-600">{r.qualified}</td>
                      <td className="py-2.5 text-right text-emerald-600">{r.won}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="mb-2 text-[16px] font-semibold text-slate-900">Leads by campaign</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-slate-200 text-[12px] font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-3">Campaign</th>
                    <th className="py-2 pr-3 text-right">Leads</th>
                    <th className="py-2 pr-3 text-right">Qualified</th>
                    <th className="py-2 pr-3 text-right">Counselling</th>
                    <th className="py-2 pr-3 text-right">Applications</th>
                    <th className="py-2 pr-3 text-right">Admissions</th>
                    <th className="py-2 text-right">Visa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {byCampaign.map((r) => (
                    <tr key={r.name}>
                      <td className="max-w-[300px] py-2.5 pr-3 font-medium text-slate-900">{r.name}</td>
                      <td className="py-2.5 pr-3 text-right font-semibold">{r.total}</td>
                      <td className="py-2.5 pr-3 text-right">{r.qualified}</td>
                      <td className="py-2.5 pr-3 text-right">{r.counselling}</td>
                      <td className="py-2.5 pr-3 text-right">{r.applications}</td>
                      <td className="py-2.5 pr-3 text-right">{r.admissions}</td>
                      <td className="py-2.5 text-right text-emerald-600">{r.visa}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-slate-900">
                Events sent to Meta <span className="font-normal text-slate-400">({shownEvents.length})</span>
              </h2>
              {(summary?.failed ?? 0) > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={retryAll}
                  className="h-9 rounded-xl bg-[#007aff] px-4 text-[13px] font-semibold text-white disabled:opacity-40 cursor-pointer"
                >
                  Retry all failed
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-slate-200 text-[12px] font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-3">Lead</th>
                    <th className="py-2 pr-3">Stage sent</th>
                    <th className="py-2 pr-3">Account</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Tries</th>
                    <th className="py-2 pr-3">When</th>
                    <th className="py-2 pr-3">Next retry</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shownEvents.map((e) => {
                    const err = e.last_error || e.lastError;
                    return (
                      <tr key={e.id} className="align-top">
                        <td className="py-2.5 pr-3 font-medium text-slate-900">{nameOfLead(e.lead_id ?? e.leadId)}</td>
                        <td className="py-2.5 pr-3">{e.event_name || e.eventName}</td>
                        <td className="py-2.5 pr-3 text-slate-600">{accountOf(e)}</td>
                        <td className="py-2.5 pr-3">
                          <span className={`font-semibold ${e.status === 'SENT' ? 'text-emerald-600' : e.status === 'FAILED' ? 'text-red-600' : 'text-amber-600'}`}>
                            {e.status === 'SENT' ? 'Sent' : e.status === 'FAILED' ? 'Failed' : 'Waiting'}
                          </span>
                          {err && <p className="mt-0.5 max-w-[320px] truncate text-[12px] text-slate-400" title={err}>{err}</p>}
                        </td>
                        <td className="py-2.5 pr-3">{e.attempts}</td>
                        <td className="py-2.5 pr-3 text-slate-600">{when(e.sent_at || e.sentAt || e.created_at || e.createdAt)}</td>
                        <td className="py-2.5 pr-3 text-slate-600">{e.status === 'FAILED' ? (e.next_retry_at || e.nextRetryAt ? when(e.next_retry_at || e.nextRetryAt) : 'Gave up') : '—'}</td>
                        <td className="py-2.5 text-right">
                          {e.status === 'FAILED' && (
                            <button type="button" disabled={busy} onClick={() => retryOne(e.id)} className="text-[13px] font-semibold text-[#007aff] disabled:opacity-40 cursor-pointer">
                              Retry
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {shownEvents.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No events yet. They appear here when a lead's stage changes.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {toast && <div className="fixed bottom-24 left-1/2 z-[90] -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-[13px] text-white shadow-lg">{toast}</div>}
    </div>
  );
}
