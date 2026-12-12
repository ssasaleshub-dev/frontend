import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, Bookmark, Check, Columns3, EyeOff, Filter, MessageCircle, MoreHorizontal, Phone, Search, Settings2, Table2, Trash2 } from 'lucide-react';
import crmService from '../services/api/crmService';
import { useAuth } from '../context/AuthContext';
import { CANONICAL_LEAD_STATUSES } from '../config/constants';
import { encryptLeadId } from '../utils/leadIdCrypto';
import type { Lead } from '../types';
import FilterPanel from '../components/board/FilterPanel';
import CustomizePanel from '../components/board/CustomizePanel';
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
  const [showColMenu, setShowColMenu] = useState(false);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  // Phones get a simpler layout: one column at a time, big tap targets, a bottom sheet to move a lead
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches);
  const [mobileStage, setMobileStage] = useState<string | null>(null);
  const [moveSheetFor, setMoveSheetFor] = useState<string | null>(null);
  const [mobileCount, setMobileCount] = useState(10);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = () => setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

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
      const data = await crmService.getDetailedLeads();
      const list = Array.isArray(data) ? data : (data as any)?.content || [];
      setLeads(list.map(normalize));
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load leads');
    } finally {
      setLoading(false);
    }
  }, []);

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

  const filtered = useMemo(() => applyFilters(leads, prefs.conditions, search), [leads, prefs.conditions, search]);
  const filterCount = activeConditionCount(prefs.conditions);

  const byStage = useMemo(() => {
    const map: Record<string, Lead[]> = {};
    for (const s of prefs.stages) map[s.status] = [];
    for (const lead of filtered) {
      const st = leadStatus(lead);
      (map[st] || (map[st] = [])).push(lead);
    }
    return map;
  }, [filtered, prefs.stages]);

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

  const openLead = (lead: Lead) => navigate(`/leads/${encryptLeadId(lead.id as any)}`);

  const dateText = (lead: Lead) => FIELD_BY_KEY.created.get(lead);

  /* ---------------------------- board view ---------------------------- */

  const renderCard = (lead: Lead) => {
    const id = String(lead.id);
    const campaign = FIELD_BY_KEY.campaign.get(lead);
    return (
      <div
        key={id}
        draggable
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
        className={`relative cursor-pointer rounded-xl border border-slate-200 bg-white p-3 shadow-sm hover:border-slate-300 ${
          draggingId === id ? 'opacity-40' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="text-[14px] font-semibold text-slate-900 truncate">{lead.customerName || 'No name'}</p>
          <button
            type="button"
            aria-label="Move to another column"
            title="Move to…"
            onClick={(e) => {
              e.stopPropagation();
              setMenuFor(menuFor === id ? null : id);
            }}
            className="-mr-1 -mt-1 h-7 w-7 shrink-0 grid place-items-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <MoreHorizontal size={16} />
          </button>
        </div>
        {lead.phoneNumber && <p className="mt-0.5 text-[13px] text-slate-600">{lead.phoneNumber}</p>}
        <p className="mt-1 text-[12px] text-slate-500 truncate">
          {[lead.city, dateText(lead)].filter(Boolean).join(' · ')}
        </p>
        {campaign && <p className="mt-1 text-[12px] text-slate-500 truncate">{campaign}</p>}
        <div className="mt-2 flex items-center justify-between gap-2 text-[12px] text-slate-500">
          <span>{FIELD_BY_KEY.visa.get(lead)}</span>
          {lead.assignedTo && <span className="truncate">{lead.assignedTo}</span>}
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
          </div>
        )}
      </div>
    );
  };

  const board = (
    <div className="flex gap-3 overflow-x-auto pb-3 snap-x snap-mandatory sm:snap-none">
      {visibleStages.map((stage) => {
        const items = byStage[stage.status] || [];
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
            <div className="flex items-center justify-between px-2 py-1.5">
              <h3 className="text-[14px] font-semibold text-slate-900 truncate">{stage.label}</h3>
              <span className="text-[13px] text-slate-500">{items.length}</span>
            </div>
            <div className="flex max-h-[calc(100vh-280px)] min-h-[120px] flex-col gap-2 overflow-y-auto px-1 pb-1">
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
        <table className="text-left text-[13px]" style={{ tableLayout: 'fixed', width: visibleColumns.reduce((n, c) => n + widthOf(c), 0) }}>
          <colgroup>
            {visibleColumns.map((c) => (
              <col key={c.key} style={{ width: widthOf(c) }} />
            ))}
          </colgroup>
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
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
              <tr key={String(lead.id)} onClick={() => openLead(lead)} className="cursor-pointer hover:bg-slate-50">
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
                <td colSpan={visibleColumns.length || 1} className="px-3 py-10 text-center text-slate-500">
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

  const digitsOf = (lead: Lead) => {
    const d = String(lead.phoneNumber || '').replace(/\D/g, '');
    return d.length === 10 ? '91' + d : d;
  };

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
          <button type="button" aria-label="Move to another stage" onClick={() => setMoveSheetFor(id)} className="inline-flex h-10 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 cursor-pointer">
            <MoreHorizontal size={18} />
          </button>
        </div>
      </div>
    );
  };

  const currentStage = visibleStages.find((st) => st.status === mobileStage) || visibleStages[0];
  const mobileItems = currentStage ? byStage[currentStage.status] || [] : [];

  const mobileBoard = (
    <div className="space-y-3">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" style={{ scrollbarWidth: 'none' }}>
        {visibleStages.map((st) => {
          const active = currentStage?.status === st.status;
          return (
            <button
              key={st.status}
              type="button"
              onClick={() => {
                setMobileStage(st.status);
                setMobileCount(10);
              }}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold cursor-pointer ${
                active ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 border border-slate-200'
              }`}
            >
              {st.label}
              <span className={`rounded-full px-1.5 text-[11px] ${active ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>{(byStage[st.status] || []).length}</span>
            </button>
          );
        })}
      </div>
      {mobileItems.slice(0, mobileCount).map((l) => renderMobileCard(l, false))}
      {mobileItems.length === 0 && <p className="py-12 text-center text-[14px] text-slate-400">No leads in this stage</p>}
      {mobileItems.length > mobileCount && <LazyMore onVisible={() => setMobileCount((c) => c + 10)} />}
      {visibleStages.length === 0 && <p className="py-10 text-sm text-slate-500">All columns are hidden. Open Customize to show them.</p>}
    </div>
  );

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

  return (
    <div className="space-y-4">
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
        <button
          type="button"
          onClick={() => setShowCustomize(true)}
          className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 cursor-pointer sm:h-9 sm:flex-none"
        >
          <Settings2 size={15} /> Customize
        </button>
      </div>

      {showFilters && (
        <div className="space-y-3">
          <FilterPanel conditions={prefs.conditions} leads={leads} onChange={(conditions) => updatePrefs({ ...prefs, conditions })} />

          <div className="flex flex-wrap items-center gap-2">
            {prefs.savedViews.map((v) => (
              <span key={v.id} className="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white text-[13px]">
                <button
                  type="button"
                  onClick={() => updatePrefs({ ...prefs, conditions: v.conditions.map((c) => ({ ...c, id: newId('c') })) })}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-slate-800 cursor-pointer"
                >
                  <Bookmark size={13} /> {v.name}
                </button>
                <button
                  type="button"
                  aria-label={`Delete saved filter ${v.name}`}
                  title="Delete"
                  onClick={() => updatePrefs({ ...prefs, savedViews: prefs.savedViews.filter((x) => x.id !== v.id) })}
                  className="border-l border-slate-200 px-2 py-1.5 text-slate-500 cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </span>
            ))}
            {prefs.conditions.length > 0 && (
              <span className="inline-flex items-center gap-2">
                <input
                  aria-label="Name for this saved filter"
                  title="Name this filter to save it"
                  value={viewName}
                  onChange={(e) => setViewName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && saveView()}
                  className="h-8 w-40 rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] focus:outline-none focus:border-blue-500"
                />
                <button type="button" onClick={saveView} disabled={!viewName.trim()} className="text-[13px] font-semibold text-[#007aff] disabled:text-slate-300 cursor-pointer">
                  Save filter
                </button>
              </span>
            )}
          </div>
        </div>
      )}

      <p className="text-[13px] text-slate-500">
        {filtered.length} of {leads.length} leads
        {prefs.view === 'board' && hiddenCount > 0 && ` · ${hiddenCount} in hidden columns`}
      </p>

      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-[13px] text-red-700">{error}</p>}

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
      ) : isMobile ? (
        prefs.view === 'board' ? mobileBoard : mobileTable
      ) : prefs.view === 'board' ? (
        board
      ) : (
        table
      )}
      {isMobile && moveSheet}

      {showCustomize && (
        <CustomizePanel prefs={prefs} onChange={updatePrefs} onClose={() => setShowCustomize(false)} originalStageLabel={originalStageLabel} />
      )}

      {toast && (
        <div className="fixed bottom-24 left-1/2 z-[70] -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-[13px] text-white shadow-lg">
          {toast}
        </div>
      )}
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
