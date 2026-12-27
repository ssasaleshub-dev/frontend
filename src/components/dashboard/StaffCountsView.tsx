import React, { useEffect, useState } from 'react';
import { NavigateFunction } from 'react-router-dom';
import { ChevronRight, Send } from 'lucide-react';
import { LEAD_STATUSES } from '../../config/constants';
import { formatIndianDate } from '../../utils/dateTimeUtils';
import type { LeadAnalytics } from '../../types';
import { notificationApiService } from '../../services/api/notificationService';
import reminderNotificationService from '../../services/reminderNotificationService';
import { afterFirstPage } from '../../firstPage';

interface Props {
  currentUser: any;
  analytics: LeadAnalytics | null;
  loading: boolean;
  navigate: NavigateFunction;
}

/** Stage order, the dot / bar colour for each */
const STAGES: Array<{ key: string; bar: string }> = [
  { key: 'CREATED', bar: '#94a3b8' },
  { key: 'CONTACTED', bar: '#3b82f6' },
  { key: 'QUALIFIED', bar: '#6366f1' },
  { key: 'COUNSELLING_COMPLETED', bar: '#8b5cf6' },
  { key: 'PROPOSAL_SENT', bar: '#0ea5e9' },
  { key: 'NEGOTIATION', bar: '#f59e0b' },
  { key: 'CONVERTED', bar: '#10b981' },
  { key: 'WON', bar: '#16a34a' },
  { key: 'LOST', bar: '#f43f5e' },
];

const PLATFORM_LABEL: Record<string, string> = {
  FB: 'Facebook',
  IG: 'Instagram',
  WHATSAPP: 'WhatsApp',
  WEBSITE: 'Website',
  MANUAL: 'Added by team',
};

const prettyKey = (k: string) =>
  PLATFORM_LABEL[k.toUpperCase()] ||
  k
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

const todayKey = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

/** A small "name ..... number" row with a bar for its share */
const ShareRow: React.FC<{ label: string; value: number; total: number; color: string }> = ({ label, value, total, color }) => {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div className="py-2">
      <div className="flex items-baseline justify-between text-[14px]">
        <span className="text-slate-800 truncate pr-2">{label}</span>
        <span className="text-slate-500">
          <b className="text-slate-900 text-[15px]">{value}</b> · {pct}%
        </span>
      </div>
      <div className="h-2 rounded-full bg-slate-100 mt-1.5 overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${Math.max(pct, value > 0 ? 3 : 0)}%`, background: color }} />
      </div>
    </div>
  );
};

/**
 * Staff home page: numbers only, no lead rows. The counts come from the server and already
 * cover just the leads this person is allowed to see. Tapping a number opens that stage in Leads.
 */
export const StaffCountsView: React.FC<Props> = ({ currentUser, analytics, loading, navigate }) => {
  const name = currentUser?.firstName || currentUser?.login || 'there';
  const byStatus = analytics?.leadsByStatus || {};
  const total = analytics?.totalLeads ?? Object.values(byStatus).reduce((a, b) => a + Number(b || 0), 0);
  const count = (k: string) => Number(byStatus[k] || 0);
  const ready = analytics !== null;

  // Reminders and unread notifications: two more small counts (no lists)
  const [dueToday, setDueToday] = useState<number | null>(null);
  const [overdue, setOverdue] = useState<number | null>(null);
  const [unread, setUnread] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => {
    // The same download the reminders use, so the list is not fetched twice
    reminderNotificationService
      .fetchEvents()
      .then((events) => {
        if (!alive || !Array.isArray(events)) return;
        const today = todayKey();
        const open = events.filter((e) => !e.isCompleted && e.eventDate);
        setDueToday(open.filter((e) => e.eventDate === today).length);
        setOverdue(open.filter((e) => e.eventDate < today).length);
      })
      .catch(() => {});
    notificationApiService
      .getUnreadCount()
      .then((r) => alive && setUnread(Number((r as any)?.count ?? 0)))
      .catch(() => {});
    };
    const cancel = afterFirstPage(load);
    return () => {
      alive = false;
      cancel();
    };
  }, []);

  const fresh = count('CREATED');
  const inProgress = ['CONTACTED', 'QUALIFIED', 'COUNSELLING_COMPLETED', 'PROPOSAL_SENT', 'NEGOTIATION'].reduce((a, k) => a + count(k), 0);
  const won = count('CONVERTED') + count('WON');
  const winRate = total > 0 ? Math.round((won / total) * 100) : 0;
  const visaRows = Object.entries(analytics?.leadsByVisaType || {})
    .map(([k, v]) => [k, Number(v)] as [string, number])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const sourceRows = Object.entries(analytics?.leadsByPlatform || {})
    .map(([k, v]) => [k, Number(v)] as [string, number])
    .sort((a, b) => b[1] - a[1]);
  const num = (n: number | null) => (n === null ? '–' : n);

  return (
    <div className="staff-counts space-y-3.5 max-w-[760px] mx-auto pb-24">
      {/* Greeting */}
      <div className="flex items-center justify-between gap-3 px-1 pt-1">
        <div className="min-w-0">
          <p className="text-[13px] text-slate-500">{formatIndianDate(new Date(), { weekday: true })}</p>
          <h1 className="text-[22px] leading-tight font-bold text-slate-900 truncate">
            {greeting()}, {name}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => navigate('/chat')}
          className="shrink-0 h-10 px-3.5 rounded-full bg-white border border-slate-200 text-[13px] font-semibold text-slate-800 flex items-center gap-1.5 shadow-2xs active:scale-95 transition"
        >
          <Send size={14} className="text-slate-600" />
          Chat
        </button>
      </div>

      {/* Hero: total, split bar and three quick numbers */}
      <button
        type="button"
        onClick={() => navigate('/leads')}
        className="w-full text-left rounded-3xl p-5 text-white shadow-lg active:scale-[0.99] transition"
        style={{ background: 'linear-gradient(135deg,#0f7a45 0%,#0a4d2c 100%)' }}
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[13px] text-emerald-100/90">My leads</p>
            {ready ? (
              <p className="text-[44px] leading-none font-bold mt-1 tracking-tight">{total}</p>
            ) : (
              <div className="h-11 w-24 mt-1 rounded bg-white/20 animate-pulse" />
            )}
          </div>
          <span className="flex items-center gap-0.5 text-[13px] font-semibold text-emerald-50 mt-1">
            View all <ChevronRight size={16} />
          </span>
        </div>

        {/* One bar showing how the leads are spread over the stages */}
        <div className="flex h-2.5 rounded-full overflow-hidden bg-white/20 mt-5">
          {ready &&
            STAGES.map(({ key, bar }) =>
              count(key) > 0 ? <div key={key} style={{ width: `${(count(key) / Math.max(total, 1)) * 100}%`, background: bar }} /> : null
            )}
        </div>

        <div className="grid grid-cols-3 mt-4 text-center">
          {[
            { label: 'New', value: fresh },
            { label: 'In progress', value: inProgress },
            { label: 'Won', value: won },
          ].map((c, i) => (
            <div key={c.label} className={i > 0 ? 'border-l border-white/15' : ''}>
              <p className="text-[22px] font-bold leading-none">{ready ? c.value : '–'}</p>
              <p className="text-[12px] text-emerald-100/90 mt-1.5">{c.label}</p>
            </div>
          ))}
        </div>
      </button>

      {/* Needs action first */}
      {ready && fresh > 0 && (
        <button
          type="button"
          onClick={() => navigate('/leads?status=CREATED')}
          className="w-full flex items-center justify-between gap-3 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3.5 text-left active:scale-[0.99] transition"
        >
          <div>
            <p className="text-[15px] font-semibold text-amber-900">{fresh} new leads not called yet</p>
            <p className="text-[12.5px] text-amber-700 mt-0.5">Start with the newest ones</p>
          </div>
          <ChevronRight size={18} className="text-amber-600 shrink-0" />
        </button>
      )}

      {/* Today */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => navigate('/calendar')}
          className="text-left bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs active:scale-[0.98] transition"
        >
          <p className="text-[13px] text-slate-500">Reminders today</p>
          <p className="text-[30px] leading-none font-bold text-slate-900 mt-2">{num(dueToday)}</p>
          <p className={`text-[12px] mt-2 font-medium ${overdue ? 'text-rose-600' : 'text-slate-400'}`}>
            {overdue ? `${overdue} overdue` : 'Nothing overdue'}
          </p>
        </button>
        <button
          type="button"
          onClick={() => navigate('/notifications')}
          className="text-left bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs active:scale-[0.98] transition"
        >
          <p className="text-[13px] text-slate-500">Unread alerts</p>
          <p className="text-[30px] leading-none font-bold text-slate-900 mt-2">{num(unread)}</p>
          <p className="text-[12px] mt-2 font-medium text-blue-600">Open</p>
        </button>
      </div>

      {/* Stages: one tidy list, each row opens that stage */}
      <div>
        <p className="px-1 mb-1.5 text-[13px] font-semibold text-slate-500">Leads by stage</p>
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
          {STAGES.map(({ key, bar }, i) => (
            <button
              key={key}
              type="button"
              onClick={() => navigate(`/leads?status=${key}`)}
              className={`w-full flex items-center gap-3 px-4 py-3 text-left active:bg-slate-50 transition ${i > 0 ? 'border-t border-slate-100' : ''}`}
            >
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: bar }} />
              <span className="flex-1 text-[15px] text-slate-800 truncate">{LEAD_STATUSES[key]?.label || key}</span>
              {ready ? (
                <span className={`text-[17px] font-bold ${count(key) ? 'text-slate-900' : 'text-slate-300'}`}>{count(key)}</span>
              ) : (
                <span className="h-5 w-8 rounded bg-slate-200 animate-pulse" />
              )}
              <ChevronRight size={16} className="text-slate-300 shrink-0" />
            </button>
          ))}
        </div>
      </div>

      {ready && visaRows.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 px-4 pt-3.5 pb-2 shadow-2xs">
          <p className="text-[13px] font-semibold text-slate-500 mb-0.5">Programs</p>
          {visaRows.map(([k, v]) => (
            <ShareRow key={k} label={prettyKey(k)} value={v} total={total} color="#3b82f6" />
          ))}
        </div>
      )}

      {ready && sourceRows.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 px-4 pt-3.5 pb-2 shadow-2xs">
          <p className="text-[13px] font-semibold text-slate-500 mb-0.5">Where leads come from</p>
          {sourceRows.map(([k, v]) => (
            <ShareRow key={k} label={prettyKey(k)} value={v} total={total} color="#10b981" />
          ))}
        </div>
      )}

      {loading && ready && <p className="text-center text-[11px] text-slate-400">Updating…</p>}
    </div>
  );
};

export default StaffCountsView;
