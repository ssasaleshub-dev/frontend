import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { NavigateFunction } from 'react-router-dom';
import { Lead } from '../../types';
import { encryptLeadId } from '../../utils/leadIdCrypto';
import { LEAD_STATUSES } from '../../config/constants';
import { toLocalDateString } from '../../utils/dateTimeUtils';
import reminderNotificationService from '../../services/reminderNotificationService';
import callTrackingService from '../../services/callTrackingService';
import type { CalendarEventDTO } from '../../services/api/notificationService';

interface Props {
  leads: Lead[];
  todayLeads: Lead[];
  navigate: NavigateFunction;
}

const isNewLead = (l: Lead) => {
  const st = (l.status || '').toUpperCase();
  return st === 'NEW' || st === 'CREATED' || !st;
};

const createdMs = (l: Lead) => {
  const t = new Date((l as any).createdTime || (l as any).createdAt || 0).getTime();
  return Number.isFinite(t) ? t : 0;
};

const waitingText = (ms: number) => {
  const mins = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} h`;
  return `${Math.floor(hrs / 24)} d`;
};

const eventMs = (e: CalendarEventDTO) => new Date(`${e.eventDate}T${e.eventTime || '23:59'}`).getTime();

const timeLabel = (e: CalendarEventDTO) => {
  if (!e.eventTime) return 'Any time';
  const [h, m] = e.eventTime.split(':').map(Number);
  const hh = h % 12 || 12;
  return `${hh}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

export const StaffTodayPanel: React.FC<Props> = ({ leads, todayLeads, navigate }) => {
  const [events, setEvents] = useState<CalendarEventDTO[]>([]);
  const [, setTick] = useState(0);

  const load = useCallback(() => {
    reminderNotificationService
      .fetchEvents()
      .then((list) => setEvents(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
    window.addEventListener('ssa_events_updated', load);
    window.addEventListener('crm-data-updated', load);
    const t = setInterval(() => setTick((n) => n + 1), 60000);
    return () => {
      window.removeEventListener('ssa_events_updated', load);
      window.removeEventListener('crm-data-updated', load);
      clearInterval(t);
    };
  }, [load]);

  const leadById = useMemo(() => {
    const m = new Map<string, Lead>();
    leads.forEach((l) => m.set(String(l.id), l));
    return m;
  }, [leads]);

  const todayKey = toLocalDateString(new Date());
  const open = events.filter((e) => !e.isCompleted && e.eventDate && e.eventDate <= todayKey);
  const overdue = open.filter((e) => eventMs(e) < Date.now()).sort((a, b) => eventMs(a) - eventMs(b));
  const upcoming = open.filter((e) => eventMs(e) >= Date.now()).sort((a, b) => eventMs(a) - eventMs(b));
  const followUps = [...overdue, ...upcoming];

  const newLeads = useMemo(() => leads.filter(isNewLead).sort((a, b) => createdMs(a) - createdMs(b)), [leads]);
  const shownNew = newLeads.slice(0, 30);

  // Leads already being worked, but nobody has touched them for 2+ days
  const COLD_STAGES = ['CONTACTED', 'QUALIFIED', 'COUNSELLING_COMPLETED', 'PROPOSAL_SENT', 'NEGOTIATION'];
  const touchedMs = (l: Lead) => {
    const t = new Date((l as any).lastModifiedDate || (l as any).createdTime || (l as any).createdAt || 0).getTime();
    return Number.isFinite(t) ? t : 0;
  };
  const coldLeads = useMemo(
    () =>
      leads
        .filter((l) => COLD_STAGES.includes((l.status || '').toUpperCase()) && Date.now() - touchedMs(l) > 2 * 24 * 3600000)
        .sort((a, b) => touchedMs(a) - touchedMs(b)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [leads]
  );

  const doCall = (phone?: string, id?: string | number, name?: string) => {
    if (!phone) return;
    callTrackingService.startTrackedCall(phone, id ?? null, name ?? null);
  };

  const markDone = async (e: CalendarEventDTO) => {
    setEvents((prev) => prev.map((x) => (x.id === e.id ? { ...x, isCompleted: true } : x)));
    try {
      await reminderNotificationService.toggleEventComplete(e.id);
    } catch {
      load();
    }
  };

  const openLead = (id?: string | number) => {
    if (id !== undefined && id !== null && id !== '') navigate(`/leads/${encryptLeadId(id as any)}`);
  };

  const stat = (label: string, value: number, danger = false) => (
    <div className="flex-1 px-4 py-3 sm:px-5 sm:py-4">
      <div className={`text-2xl sm:text-3xl font-semibold tracking-tight ${danger && value > 0 ? 'text-red-600' : 'text-slate-900'}`}>
        {value}
      </div>
      <div className="mt-0.5 text-xs sm:text-[13px] text-slate-500">{label}</div>
    </div>
  );

  const linkCls = 'text-[13px] font-medium hover:underline cursor-pointer';

  return (
    <div className="space-y-4">
      {/* Numbers for today */}
      <div className="flex divide-x divide-slate-200 rounded-2xl border border-slate-200 bg-white">
        {stat('Overdue follow-ups', overdue.length, true)}
        {stat('Follow-ups today', upcoming.length)}
        {stat('New leads to call', newLeads.length)}
        {stat('Came in today', todayLeads.length)}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-4">
        {/* Follow-ups */}
        <section className="flex flex-col rounded-2xl border border-slate-200 bg-white md:h-[clamp(300px,calc(100vh-330px),760px)]">
          <header className="shrink-0 border-b border-slate-100 px-4 py-3">
            <h2 className="text-[15px] font-semibold text-slate-900">Follow-ups</h2>
            <p className="text-xs text-slate-500">Overdue and due today</p>
          </header>
          {followUps.length === 0 ? (
            <div className="flex flex-1 items-center justify-center px-4 py-10 text-center text-sm text-slate-400">No follow-ups for today.</div>
          ) : (
            <ul className="divide-y divide-slate-100 flex-1 overflow-y-auto">
              {followUps.slice(0, 20).map((e) => {
                const lead = e.candidateId != null ? leadById.get(String(e.candidateId)) : undefined;
                const phone = lead?.phoneNumber || '';
                const clean = phone.replace(/\D/g, '');
                const late = eventMs(e) < Date.now();
                const name = e.candidateName || lead?.customerName || e.title;
                return (
                  <li key={e.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" onClick={() => openLead(e.candidateId)} className="min-w-0 text-left cursor-pointer">
                        <div className="text-[14px] font-semibold text-slate-900 truncate">{name}</div>
                        <div className="text-xs text-slate-500 truncate">{e.title}</div>
                      </button>
                      <span className={`shrink-0 text-xs font-medium ${late ? 'text-red-600' : 'text-slate-600'}`}>
                        {late ? `Late · ${e.eventDate === todayKey ? timeLabel(e) : e.eventDate}` : timeLabel(e)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-4">
                      {clean && (
                        <>
                          <button type="button" onClick={() => doCall(phone, lead?.id, lead?.customerName)} className={`${linkCls} text-blue-600`}>
                            Call
                          </button>
                          <a href={`https://wa.me/${clean}`} target="_blank" rel="noreferrer" className={`${linkCls} text-green-700`}>
                            WhatsApp
                          </a>
                        </>
                      )}
                      <button type="button" onClick={() => markDone(e)} className={`${linkCls} ml-auto text-slate-600`}>
                        Mark done
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Call these first */}
        <section className="flex flex-col rounded-2xl border border-slate-200 bg-white md:h-[clamp(300px,calc(100vh-330px),760px)]">
          <header className="flex shrink-0 items-end justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">Call these first</h2>
              <p className="text-xs text-slate-500">New leads nobody has called, waiting longest first</p>
            </div>
            {newLeads.length > shownNew.length && (
              <button
                type="button"
                onClick={() => navigate('/leads?status=CREATED')}
                className="text-[13px] font-medium text-blue-600 hover:underline cursor-pointer"
              >
                See all {newLeads.length}
              </button>
            )}
          </header>
          {shownNew.length === 0 ? (
            <div className="flex flex-1 items-center justify-center px-4 py-10 text-center text-sm text-slate-400">Every new lead has been called.</div>
          ) : (
            <ul className="divide-y divide-slate-100 flex-1 overflow-y-auto">
              {shownNew.map((l) => {
                const clean = (l.phoneNumber || '').replace(/\D/g, '');
                const waitMs = Date.now() - createdMs(l);
                const long = waitMs > 24 * 3600000;
                const prog = l.visaType === 'WORK_VISA' ? 'Work Visa' : l.visaType === 'STUDY_VISA' ? 'Study Visa' : '';
                return (
                  <li key={l.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" onClick={() => openLead(l.id)} className="min-w-0 text-left cursor-pointer">
                        <div className="text-[14px] font-semibold text-slate-900 truncate">{l.customerName || 'Candidate'}</div>
                        <div className="text-xs text-slate-500 truncate">
                          {l.phoneNumber || '—'}
                          {prog ? ` · ${prog}` : ''}
                          {l.city ? ` · ${l.city}` : ''}
                        </div>
                      </button>
                      <span className={`shrink-0 text-xs font-medium ${long ? 'text-red-600' : 'text-slate-600'}`}>
                        Waiting {waitingText(createdMs(l))}
                      </span>
                    </div>
                    {clean && (
                      <div className="mt-2 flex items-center gap-4">
                        <button type="button" onClick={() => doCall(l.phoneNumber, l.id, l.customerName)} className={`${linkCls} text-blue-600`}>
                          Call
                        </button>
                        <a href={`https://wa.me/${clean}`} target="_blank" rel="noreferrer" className={`${linkCls} text-green-700`}>
                          WhatsApp
                        </a>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Going cold */}
        <section className="flex flex-col rounded-2xl border border-slate-200 bg-white md:h-[clamp(300px,calc(100vh-330px),760px)]">
          <header className="shrink-0 border-b border-slate-100 px-4 py-3">
            <h2 className="text-[15px] font-semibold text-slate-900">Going cold</h2>
            <p className="text-xs text-slate-500">Already in progress, but no update for 2+ days</p>
          </header>
          {coldLeads.length === 0 ? (
            <div className="flex flex-1 items-center justify-center px-4 py-10 text-center text-sm text-slate-400">
              Nothing is going cold. Good work.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 flex-1 overflow-y-auto">
              {coldLeads.slice(0, 40).map((l) => {
                const clean = (l.phoneNumber || '').replace(/\D/g, '');
                const days = Math.floor((Date.now() - touchedMs(l)) / (24 * 3600000));
                const stage = LEAD_STATUSES[(l.status || '').toUpperCase()]?.label || l.status;
                return (
                  <li key={l.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" onClick={() => openLead(l.id)} className="min-w-0 text-left cursor-pointer">
                        <div className="text-[14px] font-semibold text-slate-900 truncate">{l.customerName || 'Candidate'}</div>
                        <div className="text-xs text-slate-500 truncate">
                          {stage} · {l.phoneNumber || '—'}
                        </div>
                      </button>
                      <span className={`shrink-0 text-xs font-medium ${days >= 5 ? 'text-red-600' : 'text-slate-600'}`}>
                        {days} d ago
                      </span>
                    </div>
                    {clean && (
                      <div className="mt-2 flex items-center gap-4">
                        <button type="button" onClick={() => doCall(l.phoneNumber, l.id, l.customerName)} className={`${linkCls} text-blue-600`}>
                          Call
                        </button>
                        <a href={`https://wa.me/${clean}`} target="_blank" rel="noreferrer" className={`${linkCls} text-green-700`}>
                          WhatsApp
                        </a>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

export default StaffTodayPanel;
