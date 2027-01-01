import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, Columns3, Download, EyeOff, Filter, MessageCircle, MoreHorizontal, Phone, RefreshCw, Search, Settings2, Table2, X } from 'lucide-react';
import adminService from '../services/api/adminService';
import { toISTDateKey } from '../utils/dateTimeUtils';
import crmService from '../services/api/crmService';
import { useAuth } from '../context/AuthContext';
import { isAdmin, isMarketing, isSupportStaff } from '../utils/rbac';
import { CANONICAL_LEAD_STATUSES } from '../config/constants';
import { encryptLeadId } from '../utils/leadIdCrypto';
import { leadNo } from '../utils/leadNumber';
import type { Lead } from '../types';
import UserAvatar from '../components/UserAvatar';
import PersonPicker from '../components/leads/PersonPicker';
import { findStaff, toLeadPeople, toStaffList, toStaffPerson, type StaffPerson } from '../utils/staffList';
import { canGiveToSupport, giveToSupport, supportChoices, supportResult, useSupportStaff } from '../utils/supportStaff';
import FilterDrawer, { DEFAULT_FILTER_FIELDS } from '../components/board/FilterDrawer';
import CreateLead from '../components/leads/CreateLead';
import LeadViewTabs from '../components/leads/LeadViewTabs';
import CustomizePanel from '../components/board/CustomizePanel';
import PhoneBoardTop from '../components/board/PhoneBoardTop';
import { SkeletonBlock } from '../components/common/SkeletonLoader';
import {
  BoardPrefs,
  FIELD_BY_KEY,
  activeConditionCount,
  applyFilters,
  loadPrefs,
  newId,
  savePrefs,
  leadStatus,
} from '../components/board/boardEngine';

const CARDS_PER_COLUMN = 40;
type Quick = 'ALL' | 'TODAY' | 'NEW' | 'UNASSIGNED' | 'MINE';
type CardSort = 'newest' | 'oldest' | 'name';
const STAGE_COLORS = ['#007aff', '#ff9500', '#af52de', '#34c759', '#5856d6', '#ff2d55', '#00c7be', '#8e8e93'];
const whenOf = (l: Lead): string => (l as any).createdTime || (l as any).createdAt || '';
const waitMin = (l: Lead) => {
  const t = new Date(whenOf(l)).getTime();
  return Number.isNaN(t) ? 0 : Math.max(0, Math.round((Date.now() - t) / 60000));
};
const waitLabel = (m: number) => (m < 60 ? m + 'm' : m < 1440 ? Math.floor(m / 60) + 'h' : Math.floor(m / 1440) + 'd');
const TABLE_PAGE = 50;

const originalStageLabel = (status: string) => CANONICAL_LEAD_STATUSES.find((s) => s.value === status)?.label || status;

const normalize = (l: any): Lead => ({
  ...l,
  customerName: l.customerName || l.customer?.fullName || l.customer?.name || l.name || '',
  phoneNumber: l.phoneNumber || l.customer?.phoneNumber || l.customer?.rawPhoneNumber || l.customer?.phone || '',
  email: l.email || l.customer?.email || '',
  city: l.city || l.location || l.customer?.location || l.customer?.city || '',
  visaType: l.visaType || l.leadPreference?.visaType || l.preference?.visaType || '',
  assignedTo: l.assignedTo || l.leadPreference?.assignedTo || l.preference?.assignedTo || '',
});

export default function Board() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const login = (user as any)?.login || '';
  const viewOnly = isMarketing(user); // the marketing team looks at the leads and changes nothing

  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<BoardPrefs>(() => loadPrefs(login));
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [tablePage, setTablePage] = useState(0);
  const [viewName, setViewName] = useState('');
  const [quick, setQuick] = useState<Quick>('ALL');
  const [cardSort, setCardSort] = useState<CardSort>('newest');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [staff, setStaff] = useState<StaffPerson[]>([]);
  const [updatedAt, setUpdatedAt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [showColMenu, setShowColMenu] = useState(false);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  // Phones get a simpler layout: one column at a time, big tap targets, a bottom sheet to move a lead
  const narrow = viewOnly ? '(max-width: 767px)' : '(max-width: 639px)';
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(narrow).matches);
  const phone = isMobile && viewOnly; // the marketing team has its own page top on phones, like on their Leads page
  const [mobileStage, setMobileStage] = useState<string | null>(null);
  const [moveSheetFor, setMoveSheetFor] = useState<string | null>(null);
  const [mobileCount, setMobileCount] = useState(10);
  useEffect(() => {
    const mq = window.matchMedia(narrow);
    const onChange = () => setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [narrow]);

  // Reload this person's own settings if the logged-in user changes, or once they arrive from the account
  useEffect(() => {
    setPrefs(loadPrefs(login));
    const reload = () => setPrefs(loadPrefs(login));
    window.addEventListener('ssa-settings-loaded', reload);
    return () => window.removeEventListener('ssa-settings-loaded', reload);
  }, [login]);

  const updatePrefs = useCallback(
    (next: BoardPrefs) => {
      setPrefs(next);
      savePrefs(login, next);
    },
    [login]
  );

  const fetchLeads = useCallback(async () => {
    try {
      const data = await crmService.getDetailedLeads(undefined, (firstPage) => {
        setLeads((now) => (now.length > firstPage.length ? now : firstPage.map(normalize)));
        setLoading(false);
      });
      const list = Array.isArray(data) ? data : (data as any)?.content || [];
      setLeads(list.map(normalize));
      setUpdatedAt(Date.now());
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load leads');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Only admins may read the user list (it is where "Assign to" comes from); staff would get a 403
  const canAssign = isAdmin(user as any);
  const support = useSupportStaff();
  const canGive = support.length > 0 && !isSupportStaff(user);
  useEffect(() => {
    if (!canAssign && !viewOnly) {
      setStaff([]);
      return;
    }
    (viewOnly ? crmService.getLeadPeople().then(toLeadPeople) : adminService.getUsers(0, 200).then(toStaffList))
      .then(setStaff)
      .catch(() => setStaff([]));
  }, [canAssign, viewOnly]);

  useEffect(() => {
    const t = setInterval(() => fetchLeads(), Capacitor.isNativePlatform() ? 5 * 60000 : 60000);
    return () => clearInterval(t);
  }, [fetchLeads]);

  useEffect(() => {
    fetchLeads();
    window.addEventListener('crm-data-updated', fetchLeads);
    window.addEventListener('app:pull-to-refresh', fetchLeads);
    return () => {
      window.removeEventListener('crm-data-updated', fetchLeads);
      window.removeEventListener('app:pull-to-refresh', fetchLeads);
    };
  }, [fetchLeads]);

  // Close the "Move to" menu when tapping anywhere else
  useEffect(() => {
    if (!menuFor) return;
    const close = () => setMenuFor(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [menuFor]);

  useEffect(() => {
    if (!showColMenu) return;
    const close = () => setShowColMenu(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [showColMenu]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const baseFiltered = useMemo(() => applyFilters(leads, prefs.conditions, search), [leads, prefs.conditions, search]);
  const todayKey = toISTDateKey(Date.now());
  const quickCounts = useMemo(() => {
    const c = { ALL: baseFiltered.length, TODAY: 0, NEW: 0, UNASSIGNED: 0, MINE: 0 };
    for (const l of baseFiltered) {
      if (toISTDateKey(whenOf(l)) === todayKey) c.TODAY++;
      if (leadStatus(l) === 'CREATED') c.NEW++;
      if (!l.assignedTo) c.UNASSIGNED++;
      if (login && (l.assignedTo || '').toLowerCase() === login.toLowerCase()) c.MINE++;
    }
    return c;
  }, [baseFiltered, todayKey, login]);
  const filtered = useMemo(() => {
    if (quick === 'ALL') return baseFiltered;
    return baseFiltered.filter((l) => {
      if (quick === 'TODAY') return toISTDateKey(whenOf(l)) === todayKey;
      if (quick === 'NEW') return leadStatus(l) === 'CREATED';
      if (quick === 'UNASSIGNED') return !l.assignedTo;
      return !!login && (l.assignedTo || '').toLowerCase() === login.toLowerCase();
    });
  }, [baseFiltered, quick, todayKey, login]);
  const filterCount = activeConditionCount(prefs.conditions);

  const byStage = useMemo(() => {
    const map: Record<string, Lead[]> = {};
    for (const s of prefs.stages) map[s.status] = [];
    for (const lead of filtered) {
      const st = leadStatus(lead);
      (map[st] || (map[st] = [])).push(lead);
    }
    for (const k of Object.keys(map)) {
      map[k].sort((a, b) =>
        cardSort === 'name'
          ? (a.customerName || '').localeCompare(b.customerName || '')
          : (new Date(whenOf(a)).getTime() - new Date(whenOf(b)).getTime()) * (cardSort === 'newest' ? -1 : 1)
      );
    }
    return map;
  }, [filtered, prefs.stages, cardSort]);

  const visibleStages = prefs.stages.filter((s) => !s.hidden);
  const hiddenCount = prefs.stages
    .filter((s) => s.hidden)
    .reduce((n, s) => n + (byStage[s.status]?.length || 0), 0);

  const moveLead = async (leadId: string, status: string) => {
    const lead = leads.find((l) => String(l.id) === leadId);
    if (!lead || leadStatus(lead) === status) return;
    const before = lead.status;
    setLeads((all) => all.map((l) => (String(l.id) === leadId ? { ...l, status } : l)));
    try {
      await crmService.updateLeadStatus(lead.id as any, status);
    } catch (e: any) {
      setLeads((all) => all.map((l) => (String(l.id) === leadId ? { ...l, status: before } : l)));
      setToast(e?.message || 'Could not move the lead. Please try again.');
    }
  };

  const assignTo = async (leadId: string, to: string) => {
    const lead = leads.find((l) => String(l.id) === leadId);
    if (!lead) return false;
    const before = lead.assignedTo || '';
    setLeads((all) => all.map((l) => (String(l.id) === leadId ? { ...l, assignedTo: to, supportStaff: null } : l)));
    try {
      await crmService.assignLead(lead.id as any, to);
      return true;
    } catch (e: any) {
      setLeads((all) => all.map((l) => (String(l.id) === leadId ? { ...l, assignedTo: before, supportStaff: lead.supportStaff } : l)));
      setToast(e?.message || 'Could not assign.');
      return false;
    }
  };

  /** Gives leads to a support person, or takes them back with an empty login. */
  const giveSupport = async (ids: string[], to: string) => {
    const items = leads.filter((l) => ids.includes(String(l.id)));
    const name = to ? findStaff(support, to)?.name || to : '';
    if (items.length > 20 && !window.confirm(to ? `Give ${items.length} leads to ${name}?` : `Take back ${items.length} leads from support staff?`)) return;
    setBusy(true);
    try {
      setToast(supportResult(await giveToSupport(items, to), items.length, name));
      setSelected(new Set());
    } catch (e: any) {
      setToast(e?.message || 'Could not save. Please try again.');
    } finally {
      setBusy(false);
      fetchLeads();
    }
  };

  const bulk = async (fn: (id: string) => Promise<unknown>, doneText: string) => {
    const ids = [...selected];
    setBusy(true);
    for (let i = 0; i < ids.length; i += 5) await Promise.all(ids.slice(i, i + 5).map(fn));
    setBusy(false);
    setSelected(new Set());
    setToast(ids.length + ' leads ' + doneText);
  };

  const exportCsv = () => {
    const cell = (v: unknown) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const src = selected.size ? filtered.filter((l) => selected.has(String(l.id))) : filtered;
    const head = ['Lead No', 'Name', 'Phone', 'Email', 'City', 'Stage', 'Program', 'Responsible', 'Campaign', 'Created'];
    const rows = src.map((l) => [
      leadNo(l), l.customerName, l.phoneNumber, l.email, l.city,
      prefs.stages.find((s) => s.status === leadStatus(l))?.label || leadStatus(l),
      FIELD_BY_KEY.visa.get(l), l.assignedTo, FIELD_BY_KEY.campaign.get(l), whenOf(l),
    ]);
    const csv = [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'board-leads.csv';
    a.click();
    URL.revokeObjectURL(url);
    setToast('Exported ' + rows.length + ' leads');
  };

  const nameOf = (lg?: string) => findStaff(staff, lg)?.name || lg || '';
  const personOf = (lg: string) => findStaff(staff, lg) || (user && user.login?.toLowerCase() === lg.toLowerCase() ? toStaffPerson(user) : undefined);
  const toggleSel = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const openLead = (lead: Lead) => {
    navigate(`/leads/${encryptLeadId(lead.id as any)}`);
  };

  const digitsOf = (lead: Lead) => {
    const d = String(lead.phoneNumber || '').replace(/\D/g, '');
    return d.length === 10 ? '91' + d : d;
  };

  const dateText = (lead: Lead) => FIELD_BY_KEY.created.get(lead);

  /* ---------------------------- board view ---------------------------- */

  const renderCard = (lead: Lead) => {
    const id = String(lead.id);
    const campaign = FIELD_BY_KEY.campaign.get(lead);
    return (
      <div
        key={id}
        draggable={!isMobile && !viewOnly}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', id);
          e.dataTransfer.effectAllowed = 'move';
          setDraggingId(id);
        }}
        onDragEnd={() => {
          setDraggingId(null);
          setOverStage(null);
        }}
        onClick={() => openLead(lead)}
        style={{ borderLeftColor: STAGE_COLORS[Math.max(0, prefs.stages.findIndex((x) => x.status === leadStatus(lead))) % STAGE_COLORS.length] }}
        className={`relative cursor-pointer rounded-2xl border border-l-[5px] border-slate-200 bg-white p-3.5 shadow-[0_2px_8px_rgba(15,23,42,0.08)] transition hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(15,23,42,0.14)] ${
          draggingId === id ? 'opacity-40' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="truncate text-[15px] font-bold text-slate-900">{lead.customerName || 'No name'}</p>
          {!viewOnly && <button
            type="button"
            aria-label="Move to another column"
            title="Move to…"
            onClick={(e) => {
              e.stopPropagation();
              setMenuFor(menuFor === id ? null : id);
            }}
            className="-mr-1 -mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <MoreHorizontal size={16} />
          </button>}
        </div>
        {leadNo(lead) && <p className="text-[12px] font-medium text-slate-500">{leadNo(lead)}</p>}
        {lead.phoneNumber && <p className="mt-0.5 text-[13px] font-semibold tabular-nums text-[#0a6cff]">{lead.phoneNumber}</p>}
        <p className="mt-1.5 truncate text-[12px] text-slate-600">
          {[lead.city, dateText(lead)].filter(Boolean).join(' · ')}
        </p>
        {campaign && <p className="mt-0.5 truncate text-[12px] italic text-slate-400">{campaign}</p>}
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-dashed border-slate-200 pt-2.5 text-[12px]">
          <span className="flex items-center gap-1.5 font-semibold text-slate-800">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: /work/i.test(FIELD_BY_KEY.visa.get(lead)) ? '#ff9500' : /llb/i.test(FIELD_BY_KEY.visa.get(lead)) ? '#af52de' : /mba/i.test(FIELD_BY_KEY.visa.get(lead)) ? '#ff2d55' : '#34c759' }}
            />
            {FIELD_BY_KEY.visa.get(lead)}
          </span>
          {lead.assignedTo ? (
            <span className="flex min-w-0 items-center gap-1 font-medium text-slate-700" title={nameOf(lead.assignedTo)}>
              <UserAvatar person={personOf(lead.assignedTo)} name={nameOf(lead.assignedTo)} />
              <span className="truncate">{nameOf(lead.assignedTo)}</span>
            </span>
          ) : (
            <span className="font-semibold text-rose-500">Not assigned</span>
          )}
        </div>
        {lead.supportStaff && !isSupportStaff(user) && !viewOnly && (
          <p className="mt-1.5 truncate text-[12px] text-slate-600">Support staff: {findStaff(support, lead.supportStaff)?.name || lead.supportStaff}</p>
        )}
        <div className="mt-2 flex items-center justify-between text-[12px]" onClick={(e) => e.stopPropagation()}>
          <span className={`font-semibold ${leadStatus(lead) === 'CREATED' && waitMin(lead) >= 240 ? 'text-red-600' : leadStatus(lead) === 'CREATED' && waitMin(lead) >= 60 ? 'text-amber-600' : 'text-slate-400'}`}>
            {leadStatus(lead) === 'CREATED' && waitMin(lead) >= 60 ? 'Waiting ' + waitLabel(waitMin(lead)) : waitMin(lead) ? waitLabel(waitMin(lead)) + ' old' : ''}
          </span>
          <span className="flex gap-3.5 font-bold">
            {digitsOf(lead) && (
              <a href={'https://wa.me/' + digitsOf(lead)} target="_blank" rel="noreferrer" className="text-emerald-600 hover:underline">
                WhatsApp
              </a>
            )}
            {digitsOf(lead) && (
              <a href={'tel:+' + digitsOf(lead)} className="text-[#0a6cff] hover:underline">
                Call
              </a>
            )}
          </span>
        </div>

        {menuFor === id && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-2 top-9 z-20 w-48 rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
          >
            <p className="px-3 py-1 text-[11px] font-semibold uppercase text-slate-400">Move to</p>
            {prefs.stages.map((s) => (
              <button
                key={s.status}
                type="button"
                disabled={s.status === leadStatus(lead)}
                onClick={() => {
                  setMenuFor(null);
                  moveLead(id, s.status);
                }}
                className="block w-full px-3 py-1.5 text-left text-[13px] text-slate-800 hover:bg-slate-50 disabled:text-slate-300 cursor-pointer"
              >
                {s.label}
              </button>
            ))}
            {staff.length > 0 && (
              <>
                <p className="mt-1 border-t border-slate-100 px-3 py-1 pt-2 text-[11px] font-semibold uppercase text-slate-400">Assign to</p>
                <div className="max-h-40 overflow-y-auto">
                  {staff.map((x) => (
                    <button
                      key={x.login}
                      type="button"
                      onClick={() => {
                        setMenuFor(null);
                        assignTo(id, x.login).then((ok) => ok && setToast('Assigned to ' + x.name));
                      }}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <UserAvatar person={x} name={x.name} />
                      {x.name}
                    </button>
                  ))}
                </div>
              </>
            )}
            {canGiveToSupport(user, lead) && (lead.supportStaff || supportChoices(support, lead).length > 0) && (
              <>
                <p className="mt-1 border-t border-slate-100 px-3 py-1 pt-2 text-[11px] font-semibold uppercase text-slate-400">Support staff</p>
                <div className="max-h-40 overflow-y-auto">
                  {supportChoices(support, lead).map((x) => (
                    <button
                      key={x.login}
                      type="button"
                      disabled={x.login.toLowerCase() === (lead.supportStaff || '').toLowerCase()}
                      onClick={() => {
                        setMenuFor(null);
                        giveSupport([id], x.login);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] text-slate-800 hover:bg-slate-50 disabled:text-slate-300 cursor-pointer"
                    >
                      <UserAvatar person={x} name={x.name} />
                      {x.name}
                    </button>
                  ))}
                  {lead.supportStaff && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuFor(null);
                        giveSupport([id], '');
                      }}
                      className="block w-full px-3 py-1.5 text-left text-[13px] text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      Take back
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  const board = (
    <div className={phone ? 'flex min-h-0 flex-1 snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pt-3' : 'flex gap-3 overflow-x-auto pb-3 snap-x snap-mandatory sm:snap-none'}>
      {visibleStages.map((stage, si) => {
        const items = byStage[stage.status] || [];
        if (collapsed[stage.status]) {
          return (
            <button
              key={stage.status}
              type="button"
              onClick={() => setCollapsed((c) => ({ ...c, [stage.status]: false }))}
              title={'Show ' + stage.label}
              className="flex w-12 shrink-0 flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 py-3 cursor-pointer"
            >
              <ChevronRight size={16} className="text-slate-500" />
              <span className="text-[13px] font-semibold text-slate-700" style={{ writingMode: 'vertical-rl' }}>
                {stage.label} · {items.length}
              </span>
            </button>
          );
        }
        const showAll = expanded[stage.status];
        const shown = showAll ? items : items.slice(0, CARDS_PER_COLUMN);
        return (
          <div
            key={stage.status}
            onDragOver={(e) => {
              e.preventDefault();
              if (overStage !== stage.status) setOverStage(stage.status);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverStage(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData('text/plain') || draggingId;
              setOverStage(null);
              setDraggingId(null);
              if (id) moveLead(id, stage.status);
            }}
            className={`flex w-[290px] max-w-[85vw] shrink-0 snap-start flex-col rounded-2xl border p-2 ${
              overStage === stage.status ? 'border-blue-400 bg-blue-50' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div className="mx-1 mb-1 h-1 rounded-full" style={{ background: STAGE_COLORS[si % STAGE_COLORS.length] }} />
            <div className="flex items-center justify-between px-2 py-1.5">
              <h3 className="text-[14px] font-semibold text-slate-900 truncate">{stage.label}</h3>
              <span className="flex items-center gap-1.5">
                <span className="rounded-full bg-white px-2 py-0.5 text-[12px] font-semibold text-slate-600">{items.length}</span>
                <button type="button" aria-label={'Collapse ' + stage.label} title="Collapse column" onClick={() => setCollapsed((c) => ({ ...c, [stage.status]: true }))} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <ChevronDown size={15} />
                </button>
              </span>
            </div>
            <div
              // Pulling down inside a column scrolls it; only at its top does it refresh the page
              onTouchStart={(e) => phone && e.currentTarget.scrollTop > 0 && e.stopPropagation()}
              className={`flex flex-col gap-2 overflow-y-auto px-1 ${phone ? 'min-h-0 flex-1 overscroll-y-contain pb-24' : 'max-h-[calc(100vh-280px)] min-h-[120px] pb-1'}`}
            >
              {shown.map(renderCard)}
              {items.length === 0 && <p className="px-2 py-6 text-center text-[12px] text-slate-400">No leads</p>}
              {items.length > shown.length && (
                <button
                  type="button"
                  onClick={() => setExpanded((x) => ({ ...x, [stage.status]: true }))}
                  className="py-2 text-[13px] font-semibold text-[#007aff] cursor-pointer"
                >
                  Show {items.length - shown.length} more
                </button>
              )}
            </div>
          </div>
        );
      })}
      {visibleStages.length === 0 && <p className="py-10 text-sm text-slate-500">All columns are hidden. Open Customize to show them.</p>}
    </div>
  );

  /* ---------------------------- table view ---------------------------- */

  const visibleColumns = prefs.columns.filter((c) => !c.hidden);
  const sorted = useMemo(() => {
    const def = FIELD_BY_KEY[prefs.sort.key] || FIELD_BY_KEY.created;
    const dir = prefs.sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => dir * def.get(a).localeCompare(def.get(b), undefined, { numeric: true }));
  }, [filtered, prefs.sort]);
  const pageCount = Math.max(1, Math.ceil(sorted.length / TABLE_PAGE));
  const page = Math.min(tablePage, pageCount - 1);
  const rows = sorted.slice(page * TABLE_PAGE, (page + 1) * TABLE_PAGE);

  const widthOf = (c: { key: string; width?: number }) => c.width || (c.key === 'name' || c.key === 'campaign' ? 220 : 150);

  const toggleColumn = (key: string) =>
    updatePrefs({ ...prefs, columns: prefs.columns.map((c) => (c.key === key ? { ...c, hidden: !c.hidden } : c)) });

  // Drag the edge of a header to resize, like a spreadsheet; double-click the edge to reset
  const startResize = (e: React.PointerEvent, key: string) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const col = prefsRef.current.columns.find((c) => c.key === key);
    const startW = col ? widthOf(col) : 150;
    const setW = (w: number | undefined) =>
      setPrefs((p) => ({ ...p, columns: p.columns.map((c) => (c.key === key ? { ...c, width: w } : c)) }));
    const move = (ev: PointerEvent) => setW(Math.max(70, Math.round(startW + ev.clientX - startX)));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      savePrefs(login, prefsRef.current);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const sortBy = (key: string) =>
    updatePrefs({
      ...prefs,
      sort: { key, dir: prefs.sort.key === key && prefs.sort.dir === 'asc' ? 'desc' : 'asc' },
    });

  const table = (
    <div className="rounded-2xl border border-slate-200 bg-white">
      <div className="overflow-x-auto">
        <table className="text-left text-[13px]" style={{ tableLayout: 'fixed', width: 36 + visibleColumns.reduce((n, c) => n + widthOf(c), 0) }}>
          <colgroup>
            <col style={{ width: 36 }} />
            {visibleColumns.map((c) => (
              <col key={c.key} style={{ width: widthOf(c) }} />
            ))}
          </colgroup>
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              <th className="w-9 px-3 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Select all on this page"
                  checked={rows.length > 0 && rows.every((r) => selected.has(String(r.id)))}
                  onChange={() =>
                    setSelected((s) => {
                      const n = new Set(s);
                      const all = rows.every((r) => n.has(String(r.id)));
                      rows.forEach((r) => (all ? n.delete(String(r.id)) : n.add(String(r.id))));
                      return n;
                    })
                  }
                />
              </th>
              {visibleColumns.map((c) => (
                <th key={c.key} className="group relative overflow-hidden whitespace-nowrap border-r border-slate-200 px-3 py-2.5 font-semibold text-slate-700 last:border-r-0">
                  <button type="button" onClick={() => sortBy(c.key)} className="inline-flex max-w-[calc(100%-22px)] items-center gap-1 cursor-pointer">
                    <span className="truncate">{c.label}</span>
                    {prefs.sort.key === c.key &&
                      (prefs.sort.dir === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
                  </button>
                  <button
                    type="button"
                    aria-label={`Hide ${c.label}`}
                    title="Hide column"
                    onClick={() => toggleColumn(c.key)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 opacity-0 hover:text-slate-700 group-hover:opacity-100 cursor-pointer"
                  >
                    <EyeOff size={14} />
                  </button>
                  <span
                    role="separator"
                    title="Drag to resize, double-click to reset"
                    onPointerDown={(e) => startResize(e, c.key)}
                    onDoubleClick={() => updatePrefs({ ...prefs, columns: prefs.columns.map((x) => (x.key === c.key ? { ...x, width: undefined } : x)) })}
                    className="absolute right-0 top-0 h-full w-2 cursor-col-resize touch-none hover:bg-blue-400/40"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((lead) => (
              <tr key={String(lead.id)} onClick={() => openLead(lead)} className={`cursor-pointer hover:bg-slate-50 ${selected.has(String(lead.id)) ? 'bg-blue-50/50' : ''}`}>
                <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" aria-label="Select lead" checked={selected.has(String(lead.id))} onChange={() => toggleSel(String(lead.id))} />
                </td>
                {visibleColumns.map((c) => {
                  const text = FIELD_BY_KEY[c.key].get(lead);
                  return (
                    <td key={c.key} className="truncate px-3 py-2.5 text-slate-800">
                      {c.key === 'status' ? prefs.stages.find((s) => s.status === text)?.label || text : text || '—'}
                    </td>
                  );
                })}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={(visibleColumns.length || 1) + 1} className="px-3 py-10 text-center text-slate-500">
                  No leads match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pageCount > 1 && (
        <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2 text-[13px] text-slate-600">
          <span>
            Page {page + 1} of {pageCount}
          </span>
          <div className="flex gap-3">
            <button type="button" disabled={page === 0} onClick={() => setTablePage(page - 1)} className="font-semibold text-[#007aff] disabled:text-slate-300 cursor-pointer">
              Previous
            </button>
            <button type="button" disabled={page >= pageCount - 1} onClick={() => setTablePage(page + 1)} className="font-semibold text-[#007aff] disabled:text-slate-300 cursor-pointer">
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );


  /* ----------------------------- phone views ----------------------------- */

  const renderMobileCard = (lead: Lead, showStage: boolean) => {
    const id = String(lead.id);
    const campaign = FIELD_BY_KEY.campaign.get(lead);
    const visa = FIELD_BY_KEY.visa.get(lead);
    const stageLabel = prefs.stages.find((st) => st.status === leadStatus(lead))?.label || '';
    const digits = digitsOf(lead);
    return (
      <div key={id} onClick={() => openLead(lead)} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm active:bg-slate-50">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[16px] font-semibold text-slate-900">{lead.customerName || 'No name'}</p>
            {lead.phoneNumber && <p className="mt-0.5 text-[14px] text-slate-600">{lead.phoneNumber}</p>}
          </div>
          {visa && <span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#007aff]">{visa}</span>}
        </div>
        <p className="mt-1.5 truncate text-[12px] text-slate-500">{[lead.city, dateText(lead)].filter(Boolean).join(' · ')}</p>
        {campaign && <p className="mt-0.5 truncate text-[12px] text-slate-400">{campaign}</p>}
        {showStage && stageLabel && <p className="mt-1.5 text-[12px] font-semibold text-slate-700">{stageLabel}</p>}
        <div className="mt-3 flex gap-2" onClick={(e) => e.stopPropagation()}>
          {digits && (
            <a href={'https://wa.me/' + digits} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-50 text-[13px] font-semibold text-emerald-700">
              <MessageCircle size={16} /> WhatsApp
            </a>
          )}
          {digits && (
            <a href={'tel:+' + digits} aria-label="Call" className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-50 text-[13px] font-semibold text-[#007aff]">
              <Phone size={16} /> Call
            </a>
          )}
          {!viewOnly && <button type="button" aria-label="Move to another stage" onClick={() => setMoveSheetFor(id)} className="inline-flex h-10 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 cursor-pointer">
            <MoreHorizontal size={18} />
          </button>}
        </div>
      </div>
    );
  };

  const mobileTable = (
    <div className="space-y-3">
      {sorted.slice(0, mobileCount).map((l) => renderMobileCard(l, true))}
      {sorted.length === 0 && <p className="py-12 text-center text-[14px] text-slate-400">No leads match</p>}
      {sorted.length > mobileCount && <LazyMore onVisible={() => setMobileCount((c) => c + 10)} />}
    </div>
  );

  const moveSheetLead = moveSheetFor ? leads.find((l) => String(l.id) === moveSheetFor) : undefined;
  const moveSheet = moveSheetLead && (
    <div className="fixed inset-0 z-[80] flex items-end bg-black/40" onClick={() => setMoveSheetFor(null)}>
      <div className="max-h-[75vh] w-full overflow-y-auto rounded-t-3xl bg-white px-4 pb-8 pt-3" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300" />
        <p className="text-[16px] font-semibold text-slate-900">Move {moveSheetLead.customerName || 'lead'} to</p>
        <div className="mt-2 divide-y divide-slate-100">
          {prefs.stages.map((st) => {
            const here = st.status === leadStatus(moveSheetLead);
            return (
              <button
                key={st.status}
                type="button"
                onClick={() => {
                  setMoveSheetFor(null);
                  if (!here) moveLead(String(moveSheetLead.id), st.status);
                }}
                className="flex h-12 w-full items-center justify-between text-left text-[15px] text-slate-900 cursor-pointer"
              >
                {st.label}
                {here && <Check size={18} className="text-[#007aff]" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  /* ------------------------------ layout ------------------------------ */

  const saveView = () => {
    const name = viewName.trim();
    if (!name || prefs.conditions.length === 0) return;
    updatePrefs({ ...prefs, savedViews: [...prefs.savedViews, { id: newId('v'), name, conditions: prefs.conditions }] });
    setViewName('');
  };

  const quickTabs = ([
    ['ALL', 'All'],
    ['TODAY', 'New today'],
    ['NEW', 'Not worked yet'],
    ['UNASSIGNED', 'Unassigned'],
    ['MINE', 'My leads'],
  ] as const).filter(([k]) => !(viewOnly && k === 'MINE'));

  const filterDrawer = showFilters && (
    <FilterDrawer
      conditions={prefs.conditions}
      leads={leads}
      login={viewOnly ? '' : login}
      fields={prefs.filterFields && prefs.filterFields.length ? prefs.filterFields : DEFAULT_FILTER_FIELDS}
      savedViews={prefs.savedViews}
      resultCount={filtered.length}
      onConditions={(conditions) => updatePrefs({ ...prefs, conditions })}
      onFields={(filterFields) => updatePrefs({ ...prefs, filterFields })}
      onSaveView={(name) =>
        updatePrefs({ ...prefs, savedViews: [...prefs.savedViews, { id: newId('v'), name, conditions: prefs.conditions }] })
      }
      onDeleteView={(id) => updatePrefs({ ...prefs, savedViews: prefs.savedViews.filter((x) => x.id !== id) })}
      onClose={() => setShowFilters(false)}
    />
  );

  const customizePanel = showCustomize && (
    <CustomizePanel prefs={prefs} onChange={updatePrefs} onClose={() => setShowCustomize(false)} originalStageLabel={originalStageLabel} />
  );

  const toastLine = toast && (
    <div className="fixed bottom-24 left-1/2 z-[70] -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-[13px] text-white shadow-lg">
      {toast}
    </div>
  );

  if (phone) {
    const onBoard = prefs.view === 'board';
    return (
      // The board fills the screen down to the bottom bar (52px); its columns scroll by themselves
      <div className="flex flex-col" style={onBoard ? { height: 'calc(100dvh - 52px - env(safe-area-inset-bottom, 0px))', minHeight: 420 } : undefined}>
        <PhoneBoardTop
          count={loading ? '' : filtered.length}
          search={search}
          onSearch={setSearch}
          filterCount={filterCount}
          onFilters={() => setShowFilters(true)}
          onClearFilters={() => updatePrefs({ ...prefs, conditions: [] })}
          tabs={quickTabs.map(([key, label]) => ({ key, label, count: quickCounts[key] }))}
          tab={quick}
          onTab={(key) => setQuick(key as Quick)}
          view={onBoard ? 'board' : 'table'}
          onView={(view) => updatePrefs({ ...prefs, view })}
          onCustomize={() => setShowCustomize(true)}
          onExport={exportCsv}
          note={[
            updatedAt > 0 && 'Updated ' + new Date(updatedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }),
            onBoard && hiddenCount > 0 && `${hiddenCount} leads in hidden stages`,
          ]
            .filter(Boolean)
            .join(' · ')}
        >
          <CreateLead round onSaved={fetchLeads} />
        </PhoneBoardTop>

        {error && <p role="alert" className="mx-4 mt-3 rounded-xl bg-red-50 px-3 py-2 text-[13px] text-red-700">{error}</p>}
        {loading ? (
          <div aria-busy="true" aria-label="Loading leads" className="flex gap-3 overflow-hidden px-4 pt-4">
            {[0, 1].map((c) => (
              <div key={c} className="w-[290px] max-w-[85vw] shrink-0 space-y-3">
                <SkeletonBlock dark className="block h-4" width="45%" />
                {[0, 1, 2].map((i) => (
                  <SkeletonBlock key={i} dark rounded="rounded-2xl" className="block h-36" width="100%" />
                ))}
              </div>
            ))}
          </div>
        ) : onBoard ? (
          board
        ) : (
          <div className="pb-36">{mobileTable}</div>
        )}

        {filterDrawer}
        {customizePanel}
        {toastLine}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {viewOnly && (
        <div className="space-y-3">
          <CreateLead onSaved={fetchLeads} />
          <LeadViewTabs />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex w-full rounded-xl bg-slate-100 p-1 sm:inline-flex sm:w-auto">
          {([
            ['board', 'Board', Columns3],
            ['table', 'Table', Table2],
          ] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => updatePrefs({ ...prefs, view: key })}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-semibold cursor-pointer sm:flex-none sm:py-1.5 ${
                prefs.view === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>

        <div className="relative w-full min-w-[160px] sm:w-auto sm:flex-1 sm:max-w-xs">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            aria-label="Search leads"
            title="Search name, phone, city, campaign"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-[14px] sm:h-9 sm:text-[13px] text-slate-800 focus:outline-none focus:border-blue-500"
          />
        </div>

        <button
          type="button"
          onClick={() => setShowFilters((s) => !s)}
          className={`inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 text-[13px] font-semibold cursor-pointer sm:h-9 sm:flex-none ${
            showFilters || filterCount ? 'border-blue-500 text-[#007aff] bg-blue-50' : 'border-slate-200 text-slate-700 bg-white'
          }`}
        >
          <Filter size={15} /> Filters{filterCount > 0 && ` (${filterCount})`}
        </button>
        {prefs.view === 'table' && (
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowColMenu((s) => !s);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 cursor-pointer"
            >
              <Columns3 size={15} /> Columns
            </button>
            {showColMenu && (
              <div onClick={(e) => e.stopPropagation()} className="absolute left-0 z-30 mt-1 max-h-72 w-56 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                {prefs.columns.map((c) => (
                  <label key={c.key} className="flex items-center gap-2 px-3 py-1.5 text-[13px] text-slate-800 cursor-pointer hover:bg-slate-50">
                    <input type="checkbox" checked={!c.hidden} onChange={() => toggleColumn(c.key)} />
                    {c.label}
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
        {prefs.view === 'board' && !isMobile && (
          <select aria-label="Sort cards" value={cardSort} onChange={(e) => setCardSort(e.target.value as CardSort)} className="h-9 rounded-xl border border-slate-200 bg-white px-2 !py-0 !text-[13px] text-slate-700">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name A–Z</option>
          </select>
        )}
        <button type="button" onClick={exportCsv} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 cursor-pointer sm:h-9">
          <Download size={15} /> <span className="hidden sm:inline">Export</span>
        </button>
        <button
          type="button"
          aria-label="Refresh"
          title="Refresh"
          onClick={() => {
            setRefreshing(true);
            fetchLeads();
          }}
          className="hidden h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 cursor-pointer sm:inline-flex"
        >
          <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
        </button>
        <button
          type="button"
          onClick={() => setShowCustomize(true)}
          className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 cursor-pointer sm:h-9 sm:flex-none"
        >
          <Settings2 size={15} /> Customize
        </button>
      </div>

      {filterDrawer}

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1" style={{ scrollbarWidth: 'none' }}>
        {quickTabs.map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setQuick(k)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold cursor-pointer ${
              quick === k ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            {label}
            <span className={`rounded-full px-1.5 text-[11px] ${quick === k ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>{quickCounts[k]}</span>
          </button>
        ))}
      </div>

      <p className="text-[13px] text-slate-500">
        {updatedAt > 0 && <span className="float-right text-slate-400">updated {new Date(updatedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>}
        {filtered.length} of {leads.length} leads
        {prefs.view === 'board' && hiddenCount > 0 && ` · ${hiddenCount} in hidden columns`}
      </p>

      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-[13px] text-red-700">{error}</p>}

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
      ) : isMobile && prefs.view !== 'board' ? (
        mobileTable
      ) : prefs.view === 'board' ? (
        board
      ) : (
        table
      )}
      {isMobile && prefs.view !== 'board' && moveSheet}

      {selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-20 z-[60] mx-auto flex w-fit max-w-[95vw] flex-wrap items-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-[13px] text-white shadow-2xl sm:bottom-4">
          <span className="font-semibold">{selected.size} selected</span>
          {!viewOnly && <select aria-label="Move selected to stage" value="" disabled={busy} onChange={(e) => e.target.value && bulk((id) => moveLead(id, e.target.value), 'moved')} className="h-9 rounded-lg border-0 bg-white/10 px-2 !py-0 !text-[13px] text-white">
            <option value="" className="text-slate-900">Move to stage…</option>
            {prefs.stages.map((st) => (
              <option key={st.status} value={st.status} className="text-slate-900">{st.label}</option>
            ))}
          </select>}
          {staff.length > 0 && !viewOnly && (
            <PersonPicker
              label="Assign selected to"
              staff={staff}
              placeholder="Assign to…"
              noneLabel={null}
              disabled={busy}
              onPick={(login) => bulk((id) => assignTo(id, login), 'assigned')}
              className="inline-flex h-9 items-center gap-1 rounded-lg border-0 bg-white/10 px-2.5 text-[13px] text-white cursor-pointer"
            />
          )}
          {canGive && (
            <PersonPicker
              label="Give selected to support staff"
              staff={support}
              placeholder="Support staff…"
              noneLabel="Take back"
              disabled={busy}
              onPick={(login) => giveSupport([...selected], login)}
              className="inline-flex h-9 items-center gap-1 rounded-lg border-0 bg-white/10 px-2.5 text-[13px] text-white cursor-pointer"
            />
          )}
          <button type="button" onClick={exportCsv} className="inline-flex h-9 items-center gap-1 rounded-lg bg-white/10 px-3 font-semibold cursor-pointer"><Download size={14} /> Export</button>
          <button type="button" aria-label="Clear selection" onClick={() => setSelected(new Set())} className="grid h-9 w-9 place-items-center rounded-lg bg-white/10 cursor-pointer"><X size={16} /></button>
          {busy && <span className="text-slate-300">Working…</span>}
        </div>
      )}

      {customizePanel}

      {toastLine}
    </div>
  );
}

/** Invisible marker: when it scrolls into view the next 10 leads load, so no button is needed. */
function LazyMore({ onVisible }: { onVisible: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && onVisible(), { rootMargin: '300px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [onVisible]);
  return <div ref={ref} className="h-10 w-full" aria-hidden="true" />;
}
