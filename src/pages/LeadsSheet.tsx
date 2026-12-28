import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, ChevronDown, Download, MessageCircle, Phone, RotateCcw, Search, SquareArrowOutUpRight, X } from 'lucide-react';
import DotsLoader from '../components/common/DotsLoader';
import UserAvatar from '../components/UserAvatar';
import NoteBox from '../components/leads/NoteBox';
import { staffChoices } from '../components/leads/PersonPicker';
import SheetPopup, { PickList, type PickOption } from '../components/leads/SheetPopup';
import { readSheetWidths, saveSheetWidths, SHEET_COLUMNS, type SheetColumn, type Widths } from '../components/leads/sheetColumns';
import { CANONICAL_LEAD_STATUSES, categoryOf, LEAD_CATEGORIES, LEAD_STATUSES } from '../config/constants';
import { useAlert } from '../context/AlertContext';
import { useAuth } from '../context/AuthContext';
import adminService from '../services/api/adminService';
import crmService from '../services/api/crmService';
import leadActivityService from '../services/api/leadActivityService';
import { useOwnCallStatuses } from '../services/ownCallStatuses';
import type { Lead } from '../types';
import { LEAD_SOURCES, leadSourceOf } from '../utils/leadSource';
import { CALL_RESULTS, lastCallResult, ownStatusValue } from '../utils/callResult';
import { encryptLeadId } from '../utils/leadIdCrypto';
import { leadListState } from '../utils/leadListState';
import { findStaff, toStaffList, toStaffPerson, type StaffPerson } from '../utils/staffList';
import { filterLeadsByUserRole, isAdmin as checkIsAdmin, isSupportStaff } from '../utils/rbac';
import { canGiveToSupport, giveToSupport, supportChoices, useSupportStaff } from '../utils/supportStaff';
import { addCallResult, buildRemarkEntry } from '../utils/remarks';

const ROW = 38;
const HEAD = 36;
const NUM_WIDTH = 48;
const EXTRA_ROWS = 8; // drawn above and below the screen so scrolling stays smooth

const normalize = (l: any): Lead => ({
  ...l,
  customerId: l.customerId || l.customer?.id,
  customerName: l.customerName || l.customer?.fullName || '',
  phoneNumber: l.phoneNumber || l.customer?.phoneNumber || '',
  email: l.email || l.customer?.email || '',
  city: l.city || l.location || l.customer?.location || '',
  visaType: l.visaType || l.leadPreference?.visaType || '',
  assignedTo: l.assignedTo || l.leadPreference?.assignedTo || '',
});
const statusOf = (l: Lead) => l.status || 'CREATED';
const callOf = (l: Lead) => lastCallResult(l)?.value || 'NONE';
const waNumber = (phone?: string) => {
  const d = (phone || '').replace(/\D/g, '');
  return d.length === 10 ? `91${d}` : d;
};

type Cell = { id: string; col: string };
type Sort = { col: string; down: boolean };

const barSelect = 'sheet-filter h-8 max-w-[170px] text-[13px]';
const barButton =
  'inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const rowLink = 'shrink-0 cursor-pointer p-0.5 text-slate-400 hover:text-[#107c41]';

/** The same leads as everywhere else, in rows and cells like an Excel sheet. A changed cell is saved on the lead. */
export default function LeadsSheet() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showAlert } = useAlert();
  const login = (user?.login || '').toLowerCase();
  const admin = checkIsAdmin(user);
  const author = user?.firstName || user?.login || 'Counselor';
  const ownStatuses = useOwnCallStatuses(login);

  const [allLeads, setAllLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [staff, setStaff] = useState<StaffPerson[]>([]);
  const support = useSupportStaff();
  // The support staff column is there only for people who have support staff
  const showSupport = support.length > 0 && !isSupportStaff(user);
  const columns = useMemo(() => SHEET_COLUMNS.filter((c) => c.key !== 'support' || showSupport), [showSupport]);

  const [status, setStatus] = useState('ALL');
  const [category, setCategory] = useState('ALL');
  const [call, setCall] = useState('ALL');
  const [owner, setOwner] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort | null>(null);
  const [widths, setWidths] = useState<Widths>(() => readSheetWidths(login));

  const [popup, setPopup] = useState<(Cell & { anchor: HTMLElement }) | null>(null);
  const [typing, setTyping] = useState<(Cell & { text: string }) | null>(null);
  const cancelled = useRef(false);
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);

  /* ---------- loading ---------- */

  const changes = useRef(0); // a list that was asked for before a change must not undo it on screen
  const load = useCallback(async () => {
    const before = changes.current;
    try {
      const data: any = await crmService.getDetailedLeads();
      if (before !== changes.current) return;
      setAllLeads((Array.isArray(data) ? data : data?.content || []).map(normalize));
      setLoadError('');
    } catch (err: any) {
      setLoadError(err?.message || 'Could not load leads.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60000);
    window.addEventListener('crm-data-updated', load);
    window.addEventListener('app:pull-to-refresh', load);
    return () => {
      clearInterval(timer);
      window.removeEventListener('crm-data-updated', load);
      window.removeEventListener('app:pull-to-refresh', load);
    };
  }, [load]);

  useEffect(() => {
    if (!admin) return; // The server gives the user list to admins only
    adminService
      .getUsers(0, 200)
      .then((u) => setStaff(toStaffList(u)))
      .catch(() => setStaff([]));
  }, [admin]);

  useEffect(() => {
    const reload = () => setWidths(readSheetWidths(login));
    reload();
    window.addEventListener('ssa-settings-loaded', reload);
    return () => window.removeEventListener('ssa-settings-loaded', reload);
  }, [login]);

  /* ---------- rows on screen ---------- */

  const nameOf = useCallback(
    (who: string) => (who ? (findStaff(staff, who) || findStaff(support, who))?.name || who : ''),
    [staff, support]
  );
  const myLeads = useMemo<Lead[]>(() => (admin ? allLeads : filterLeadsByUserRole(allLeads, user)), [allLeads, admin, user]);

  const categories = useMemo(
    () => LEAD_CATEGORIES.filter((c) => myLeads.some((l) => categoryOf(l.visaType)?.type === c.type)),
    [myLeads]
  );
  const callChoices = useMemo<PickOption[]>(
    () => [
      ...CALL_RESULTS.filter((r) => r.saveAs || r.plain).map((r) => ({ value: r.value, label: r.label, color: r.color })),
      ...ownStatuses.map((s) => ({ value: ownStatusValue(s), label: s })),
    ],
    [ownStatuses]
  );

  // Everything except the status tabs, so each tab can show its own count
  const beforeTabs = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return myLeads.filter((l) => {
      if (category !== 'ALL' && categoryOf(l.visaType)?.type !== category) return false;
      if (call !== 'ALL' && callOf(l) !== call) return false;
      if (owner !== 'ALL' && (l.assignedTo || '').toLowerCase() !== owner) return false;
      if (!words.length) return true;
      const text = columns.map((c) => c.text(l, nameOf)).join(' ').toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [myLeads, category, call, owner, search, nameOf, columns]);

  const counts = useMemo(() => {
    const n: Record<string, number> = {};
    for (const l of beforeTabs) n[statusOf(l)] = (n[statusOf(l)] || 0) + 1;
    return n;
  }, [beforeTabs]);

  const rows = useMemo(() => {
    const list = status === 'ALL' ? [...beforeTabs] : beforeTabs.filter((l) => statusOf(l) === status);
    const col = columns.find((c) => c.key === (sort?.col || 'received'))!;
    const way = sort && !sort.down ? 1 : -1; // newest first until a heading is pressed
    if (col.order) return list.sort((a, b) => (col.order!(a) - col.order!(b)) * way);
    const keyed = list.map((l) => ({ l, t: col.text(l, nameOf) }));
    keyed.sort((a, b) => {
      if (!a.t || !b.t) return a.t ? -1 : b.t ? 1 : 0; // empty cells always last
      return a.t.localeCompare(b.t, undefined, { numeric: true, sensitivity: 'base' }) * way;
    });
    return keyed.map((k) => k.l);
  }, [beforeTabs, status, sort, nameOf, columns]);

  const boxRef = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState({ top: 0, height: 800 });
  useLayoutEffect(() => {
    const box = boxRef.current!;
    const measure = () => setView({ top: box.scrollTop, height: box.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  const first = Math.max(0, Math.min(Math.floor(view.top / ROW) - EXTRA_ROWS, rows.length - 1));
  const last = Math.min(rows.length, Math.ceil((view.top + view.height) / ROW) + EXTRA_ROWS);

  const toTop = () => {
    if (boxRef.current) boxRef.current.scrollTop = 0;
  };

  /* ---------- saving a cell ---------- */

  /** Runs one save; the cell shows the new value only when the server has taken it. */
  const save = async (lead: Lead, col: SheetColumn, job: () => Promise<Partial<Lead>>) => {
    const key = `${lead.id}:${col.key}`;
    if (saving.has(key)) return;
    setSaving((s) => new Set(s).add(key));
    changes.current++;
    try {
      const change = await job();
      changes.current++;
      setAllLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, ...change } : l)));
    } catch (err: any) {
      showAlert({
        title: `${col.title} not changed`,
        message: err?.message || 'Could not save. Please try again.',
        icon: 'error',
        buttonText: 'OK',
      });
    } finally {
      setSaving((s) => {
        const next = new Set(s);
        next.delete(key);
        return next;
      });
    }
  };

  const log = (
    lead: Lead,
    actionType: 'STATUS_CHANGE' | 'ASSIGNMENT' | 'OUTREACH' | 'DATA_MODIFY',
    title: string,
    description: string,
    change: { fieldChanged?: string; oldValue?: string; newValue?: string } = {}
  ) =>
    leadActivityService.logActivity(lead.id, {
      userName: user?.login || author,
      userRole: user?.authorities?.[0],
      actionType,
      title,
      description,
      ...change,
    });

  const pick = (lead: Lead, col: SheetColumn, value: string) => {
    const oldValue = col.text(lead, nameOf) || 'Not set';
    if (col.key === 'status') {
      if (value === statusOf(lead)) return;
      const newValue = LEAD_STATUSES[value]?.label || value;
      save(lead, col, async () => {
        await crmService.updateLeadStatus(lead.id, value);
        log(lead, 'STATUS_CHANGE', 'Lead status changed', `${oldValue} to ${newValue}`, { fieldChanged: 'status', oldValue, newValue });
        return { status: value } as Partial<Lead>;
      });
    } else if (col.key === 'owner') {
      if (value.toLowerCase() === (lead.assignedTo || '').toLowerCase()) return;
      const newValue = nameOf(value) || 'Not assigned';
      save(lead, col, async () => {
        await crmService.assignLead(lead.id, value);
        log(lead, 'ASSIGNMENT', 'Responsible person changed', `${oldValue} to ${newValue}`, { fieldChanged: 'assignedTo', oldValue, newValue });
        return { assignedTo: value, supportStaff: null };
      });
    } else if (col.key === 'source') {
      if (value === oldValue) return;
      save(lead, col, async () => {
        await crmService.updateLeadSource(lead.id, value);
        log(lead, 'DATA_MODIFY', 'Source changed', `${oldValue} to ${value}`, { fieldChanged: 'source', oldValue, newValue: value });
        return { source: value };
      });
    } else if (col.key === 'support') {
      if (value.toLowerCase() === (lead.supportStaff || '').toLowerCase()) return;
      save(lead, col, async () => {
        // The server also writes it in the activity log
        if (!(await giveToSupport([lead], value))) throw new Error('This lead cannot be given to that person.');
        return { supportStaff: value || null };
      });
    } else {
      const ready = CALL_RESULTS.find((r) => r.value === value);
      const text = ready ? ready.saveAs || ready.label : ownStatuses.find((s) => ownStatusValue(s) === value);
      if (!text) return;
      save(lead, col, async () => {
        // Read the lead again first, so notes saved by someone else are not overwritten
        const fresh = await crmService.getDetailedLeadById(lead.id);
        const notes = addCallResult(fresh.notes, text, '', author);
        await crmService.patchLead(lead.id, { notes });
        log(lead, 'OUTREACH', `Call Logged: ${text}`, 'Call status updated from the Leads Sheet');
        return { notes };
      });
    }
  };

  const addNote = (lead: Lead, col: SheetColumn, text: string) =>
    save(lead, col, async () => {
      const fresh = await crmService.getDetailedLeadById(lead.id);
      const entry = buildRemarkEntry(text, author);
      const notes = fresh.notes ? `${fresh.notes} | ${entry}` : entry;
      await crmService.patchLead(lead.id, { notes });
      return { notes };
    });

  const saveText = (lead: Lead, col: SheetColumn, typed: string) => {
    const text = typed.trim();
    const oldValue = col.text(lead, nameOf);
    if (text === oldValue) return;
    const refuse = (message: string) => showAlert({ title: `${col.title} not changed`, message });
    if (!text) return refuse(`${col.title} cannot be empty.`);
    if (col.key === 'phone' && text.replace(/\D/g, '').length < 8) return refuse('Enter a full phone number.');
    if (col.key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return refuse('Enter a correct email address.');
    const customerId = lead.customerId;
    if (!customerId) return refuse('Open this lead to change it.');
    save(lead, col, async () => {
      const field = { name: 'fullName', phone: 'phoneNumber', email: 'email', city: 'location' }[col.key]!;
      await crmService.patchCustomer(customerId, { id: Number(customerId), [field]: text } as any);
      log(lead, 'DATA_MODIFY', `${col.title} changed`, `${oldValue || 'Empty'} to ${text}`);
      if (col.key === 'city') return { city: text, location: text };
      return { [col.key === 'name' ? 'customerName' : field]: text };
    });
  };

  /* ---------- columns ---------- */

  const widthOf = (c: SheetColumn) => widths[c.key] || c.width;
  const total = NUM_WIDTH + columns.reduce((n, c) => n + widthOf(c), 0);

  const onGripDown = (e: React.PointerEvent<HTMLElement>, col: SheetColumn) => {
    e.preventDefault();
    const grip = e.currentTarget;
    const from = e.clientX;
    const start = widthOf(col);
    let now = start;
    grip.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      now = Math.round(Math.max(60, Math.min(900, start + ev.clientX - from)));
      setWidths((w) => ({ ...w, [col.key]: now }));
    };
    const end = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      if (now !== start) saveSheetWidths(login, { ...widths, [col.key]: now });
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  };

  const resetWidths = () => {
    setWidths({});
    saveSheetWidths(login, {});
  };

  /** First press sorts up, second down, third goes back to newest first. */
  const pressHeading = (col: SheetColumn) => {
    setSort((s) => (s?.col !== col.key ? { col: col.key, down: false } : s.down ? null : { col: col.key, down: true }));
    toTop();
  };

  /* ---------- moving between cells ---------- */

  const canEdit = (col: SheetColumn, lead: Lead) =>
    Boolean(col.edit) &&
    (col.key !== 'owner' || admin) &&
    (col.key !== 'support' || (canGiveToSupport(user, lead) && (!!lead.supportStaff || supportChoices(support, lead).length > 0)));
  const cellAt = (at: Cell) => boxRef.current?.querySelector<HTMLElement>(`td[data-id="${at.id}"][data-col="${at.col}"]`);
  const waiting = useRef<Cell | null>(null);

  /** Puts the selection on a cell, scrolling so that the headings never cover it. */
  const goTo = (toRow: number, toCol: number) => {
    const box = boxRef.current!;
    const row = Math.max(0, Math.min(toRow, rows.length - 1));
    const colIndex = Math.max(0, Math.min(toCol, columns.length - 1));
    const at = { id: String(rows[row].id), col: columns[colIndex].key };
    const y = row * ROW;
    if (y < box.scrollTop) box.scrollTop = y;
    else if (y + ROW + HEAD > box.scrollTop + box.clientHeight) box.scrollTop = y + ROW + HEAD - box.clientHeight;
    if (colIndex === 0) box.scrollLeft = 0;
    else {
      const x = NUM_WIDTH + columns.slice(0, colIndex).reduce((n, c) => n + widthOf(c), 0);
      const w = widthOf(columns[colIndex]);
      const fixed = window.innerWidth >= 768 ? NUM_WIDTH + widthOf(columns[0]) : NUM_WIDTH;
      if (x - fixed < box.scrollLeft) box.scrollLeft = x - fixed;
      else if (x + w > box.scrollLeft + box.clientWidth) box.scrollLeft = x + w - box.clientWidth;
    }
    const cell = cellAt(at);
    if (cell) cell.focus({ preventScroll: true });
    else {
      waiting.current = at; // drawn in a moment, then focused below
      setView({ top: box.scrollTop, height: box.clientHeight });
    }
  };
  useEffect(() => {
    if (!waiting.current) return;
    const cell = cellAt(waiting.current);
    waiting.current = null;
    cell?.focus({ preventScroll: true });
  });

  const openCell = (lead: Lead, col: SheetColumn, cell: HTMLElement, text?: string) => {
    const id = String(lead.id);
    if (!canEdit(col, lead) || saving.has(`${id}:${col.key}`)) return;
    if (col.edit === 'text') {
      cancelled.current = false;
      setTyping({ id, col: col.key, text: text ?? col.text(lead, nameOf) });
    } else setPopup({ id, col: col.key, anchor: cell });
  };

  /** Closes the list or note box. After a choice or Escape the selection goes back to the cell. */
  const closePopup = (backToCell: boolean) => {
    const cell = popup?.anchor;
    setPopup(null);
    if (backToCell) requestAnimationFrame(() => cell?.focus({ preventScroll: true }));
  };

  const onCellKey = (e: React.KeyboardEvent<HTMLElement>, lead: Lead, row: number, colIndex: number) => {
    if (e.target !== e.currentTarget) return;
    const col = columns[colIndex];
    if (e.ctrlKey || e.metaKey) {
      if (e.key.toLowerCase() === 'c' && !window.getSelection()?.toString()) {
        navigator.clipboard?.writeText(col.text(lead, nameOf)).catch(() => {});
      }
      return;
    }
    const page = Math.max(1, Math.floor(view.height / ROW) - 2);
    const moves: Record<string, [number, number]> = {
      ArrowDown: [row + 1, colIndex],
      ArrowUp: [row - 1, colIndex],
      ArrowRight: [row, colIndex + 1],
      ArrowLeft: [row, colIndex - 1],
      PageDown: [row + page, colIndex],
      PageUp: [row - page, colIndex],
      Home: [row, 0],
      End: [row, columns.length - 1],
    };
    if (moves[e.key]) {
      e.preventDefault();
      goTo(...moves[e.key]);
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      openCell(lead, col, e.currentTarget);
    } else if (e.key.length === 1 && e.key !== ' ' && !e.altKey && col.edit === 'text') {
      e.preventDefault();
      openCell(lead, col, e.currentTarget, e.key); // typing replaces the value, like in Excel
    }
  };

  const onTypingKey = (e: React.KeyboardEvent<HTMLInputElement>, row: number, colIndex: number) => {
    const box = e.currentTarget;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (row === rows.length - 1) box.closest('td')?.focus({ preventScroll: true });
      else goTo(row + 1, colIndex);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      goTo(row, colIndex + (e.shiftKey ? -1 : 1));
    } else if (e.key === 'Escape') {
      cancelled.current = true;
      box.closest('td')?.focus({ preventScroll: true });
    }
    // Moving the selection away takes the focus off the box, and that saves what was typed
  };

  /* ---------- toolbar ---------- */

  const downloadExcel = async () => {
    setExporting(true);
    try {
      const XLSX = await import('xlsx');
      const sheet = XLSX.utils.aoa_to_sheet([
        ['#', ...columns.map((c) => c.title)],
        ...rows.map((l, i) => [i + 1, ...columns.map((c) => c.text(l, nameOf).slice(0, 32000))]),
      ]);
      sheet['!cols'] = [{ wpx: NUM_WIDTH }, ...columns.map((c) => ({ wpx: widthOf(c) }))];
      sheet['!autofilter'] = { ref: sheet['!ref']! };
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, 'Leads');
      XLSX.writeFile(book, 'leads.xlsx');
    } catch (err: any) {
      showAlert({ title: 'Download Excel', message: err?.message || 'Could not make the Excel file.' });
    } finally {
      setExporting(false);
    }
  };

  const filtered = status !== 'ALL' || category !== 'ALL' || call !== 'ALL' || owner !== 'ALL' || search.trim() !== '';
  const clearFilters = () => {
    setStatus('ALL');
    setCategory('ALL');
    setCall('ALL');
    setOwner('ALL');
    setSearch('');
    toTop();
  };
  const onFilter = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    set(e.target.value);
    toTop();
  };

  const ownerChoices = staffChoices(staff, 'Not assigned');
  const personOf = (who: string) => findStaff(staff, who) || findStaff(support, who) || (user && who.toLowerCase() === login ? toStaffPerson(user) : undefined);
  const popupLead = popup && myLeads.find((l) => String(l.id) === popup.id);
  const popupCol = popup && columns.find((c) => c.key === popup.col);
  const choicesOf = (key: string, l: Lead): PickOption[] =>
    key === 'support'
      ? staffChoices(supportChoices(support, l), 'Not assigned')
      : key === 'source' ? LEAD_SOURCES.map((s) => ({ value: s, label: s }))
      : key === 'status' ? CANONICAL_LEAD_STATUSES.map((s) => ({ value: s.value, label: s.label })) : key === 'owner' ? ownerChoices : callChoices;
  const chosenOf = (key: string, l: Lead) =>
    key === 'support' ? findStaff(support, l.supportStaff)?.login || l.supportStaff || '' : key === 'source' ? leadSourceOf(l) : key === 'status' ? statusOf(l) : key === 'owner' ? staff.find((s) => s.login.toLowerCase() === (l.assignedTo || '').toLowerCase())?.login || l.assignedTo || '' : callOf(l);

  const cellBody = (lead: Lead, c: SheetColumn, text: string, isSaving: boolean) => {
    if (c.key === 'name') {
      return (
        <span className="flex items-center gap-1">
          <span className="min-w-0 flex-1 truncate">{isSaving ? 'Saving…' : text || 'No name'}</span>
          {lead.phoneNumber && (
            <>
              <a href={`tel:${lead.phoneNumber}`} tabIndex={-1} aria-label={`Call ${text}`} title="Call" className={rowLink}>
                <Phone size={14} />
              </a>
              <a
                href={`https://wa.me/${waNumber(lead.phoneNumber)}`}
                target="_blank"
                rel="noreferrer"
                tabIndex={-1}
                aria-label={`WhatsApp ${text}`}
                title="WhatsApp"
                className={rowLink}
              >
                <MessageCircle size={14} />
              </a>
            </>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Open ${text}`}
            title="Open lead"
            onClick={() => navigate(`/leads/${encryptLeadId(lead.id)}`, { state: leadListState(rows, filtered || sort !== null) })}
            className={rowLink}
          >
            <SquareArrowOutUpRight size={14} />
          </button>
        </span>
      );
    }
    if (isSaving) return 'Saving…';
    if (c.edit !== 'pick') return text;
    return (
      <span className="flex items-center justify-between gap-1">
        {c.key === 'owner' && lead.assignedTo && <UserAvatar person={personOf(lead.assignedTo)} name={text} />}
        {c.key === 'support' && lead.supportStaff && <UserAvatar person={personOf(lead.supportStaff)} name={text} />}
        <span className={`min-w-0 flex-1 truncate ${c.key === 'call' ? `font-medium ${lastCallResult(lead)?.color || ''}` : ''} ${text ? '' : 'text-slate-500'}`}>
          {text || (c.key === 'owner' || c.key === 'support' ? 'Not assigned' : 'Not set')}
        </span>
        {canEdit(c, lead) && <ChevronDown size={14} className="shrink-0 text-slate-400" />}
      </span>
    );
  };

  return (
    <div className="flex h-[calc(100dvh-60px-env(safe-area-inset-bottom,0px))] flex-col bg-white md:h-[calc(100dvh-49px)]">
      <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 px-3 py-2" role="group" aria-label="Lead status">
        {[{ value: 'ALL', label: 'All leads' }, ...CANONICAL_LEAD_STATUSES].map((s) => (
          <button
            key={s.value}
            type="button"
            aria-pressed={status === s.value}
            onClick={() => {
              setStatus(s.value);
              toTop();
            }}
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium ${
              status === s.value ? 'bg-[#107c41] text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {s.label}
            <span className={`tabular-nums text-[12px] ${status === s.value ? 'text-white' : 'text-slate-500'}`}>
              {s.value === 'ALL' ? beforeTabs.length : counts[s.value] || 0}
            </span>
          </button>
        ))}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
        <div className="relative w-full sm:w-[240px]">
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            aria-label="Search leads"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              toTop();
            }}
            className="h-8 w-full rounded-md border border-slate-300 bg-white pl-8 pr-2 text-[13px] text-slate-900"
          />
        </div>
        {categories.length > 1 && (
          <select aria-label="Category" className={barSelect} value={category} onChange={onFilter(setCategory)}>
            <option value="ALL">All categories</option>
            {categories.map((c) => (
              <option key={c.type} value={c.type}>
                {c.label}
              </option>
            ))}
          </select>
        )}
        <select aria-label="Call status" className={barSelect} value={call} onChange={onFilter(setCall)}>
          <option value="ALL">All call statuses</option>
          <option value="NONE">Not set</option>
          {callChoices.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        {admin && (
          <select aria-label="Responsible person" className={barSelect} value={owner} onChange={onFilter(setOwner)}>
            <option value="ALL">All responsible persons</option>
            {ownerChoices.map((o) => (
              <option key={o.value} value={o.value.toLowerCase()}>
                {o.label}
              </option>
            ))}
          </select>
        )}
        {filtered && (
          <button type="button" onClick={clearFilters} className="inline-flex h-8 cursor-pointer items-center gap-1 px-1.5 text-[13px] font-medium text-[#0a6cff]">
            <X size={14} /> Clear filters
          </button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <span className="whitespace-nowrap text-[12.5px] text-slate-600">{rows.length === 1 ? '1 row' : `${rows.length} rows`}</span>
          {Object.keys(widths).length > 0 && (
            <button type="button" className={barButton} onClick={resetWidths}>
              <RotateCcw size={14} /> Reset column widths
            </button>
          )}
          <button type="button" className={barButton} disabled={exporting || !rows.length} onClick={downloadExcel}>
            <Download size={15} /> {exporting ? 'Preparing…' : 'Download Excel'}
          </button>
        </div>
      </div>

      {loadError && allLeads.length > 0 && (
        <p role="alert" className="shrink-0 bg-red-50 px-3 py-1.5 text-[12.5px] text-red-800">
          Could not refresh. Showing the last loaded leads.
        </p>
      )}

      <div
        ref={boxRef}
        className="leads-sheet relative min-h-0 flex-1 overflow-auto"
        onScroll={(e) => {
          const top = e.currentTarget.scrollTop;
          // Redraw only when another row comes into view
          if (Math.floor(top / ROW) !== Math.floor(view.top / ROW)) setView((v) => ({ ...v, top }));
        }}
      >
        <table role="grid" aria-label="Leads" aria-rowcount={rows.length + 1} style={{ width: total }}>
          <colgroup>
            <col style={{ width: NUM_WIDTH }} />
            {columns.map((c) => (
              <col key={c.key} style={{ width: widthOf(c) }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th className="stick" style={{ textAlign: 'center' }}>
                #
              </th>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={c.key === 'name' ? 'stick-name' : undefined}
                  aria-sort={sort?.col === c.key ? (sort.down ? 'descending' : 'ascending') : undefined}
                >
                  <button type="button" onClick={() => pressHeading(c)} title="Sort" className="flex h-full w-full cursor-pointer items-center gap-1 px-2.5 text-left">
                    <span className="truncate">{c.title}</span>
                    {sort?.col === c.key && (sort.down ? <ArrowDown size={13} className="shrink-0" /> : <ArrowUp size={13} className="shrink-0" />)}
                  </button>
                  <span className="grip" title="Drag to change width" onPointerDown={(e) => onGripDown(e, c)} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {first > 0 && <tr aria-hidden="true" style={{ height: first * ROW }} />}
            {rows.slice(first, last).map((lead, i) => {
              const row = first + i;
              const id = String(lead.id);
              const st = statusOf(lead);
              return (
                <tr key={id} aria-rowindex={row + 2} className={st === 'LOST' ? 'lost' : st === 'WON' || st === 'CONVERTED' ? 'won' : undefined}>
                  <td className="num stick">{row + 1}</td>
                  {columns.map((c, colIndex) => {
                    const text = c.text(lead, nameOf);
                    const isTyping = typing?.id === id && typing.col === c.key;
                    const isOpen = popup?.id === id && popup.col === c.key;
                    return (
                      <td
                        key={c.key}
                        role="gridcell"
                        tabIndex={i === 0 && colIndex === 0 ? 0 : -1}
                        data-id={id}
                        data-col={c.key}
                        data-open={isOpen || isTyping || undefined}
                        title={isTyping ? undefined : text || undefined}
                        className={c.key === 'name' ? 'stick-name font-semibold' : undefined}
                        onKeyDown={(e) => onCellKey(e, lead, row, colIndex)}
                        onClick={(e) => {
                          if (c.edit !== 'text') openCell(lead, c, e.currentTarget);
                        }}
                        onDoubleClick={(e) => {
                          if (c.edit === 'text' && !isTyping && !(e.target as HTMLElement).closest('a, button')) openCell(lead, c, e.currentTarget);
                        }}
                      >
                        {isTyping ? (
                          <input
                            type="text"
                            className="cell-edit"
                            aria-label={c.title}
                            autoFocus
                            maxLength={200}
                            value={typing.text}
                            onChange={(e) => setTyping({ ...typing, text: e.target.value })}
                            onBlur={() => {
                              setTyping(null);
                              if (!cancelled.current) saveText(lead, c, typing.text);
                            }}
                            onKeyDown={(e) => onTypingKey(e, row, colIndex)}
                          />
                        ) : (
                          cellBody(lead, c, text, saving.has(`${id}:${c.key}`))
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {last < rows.length && <tr aria-hidden="true" style={{ height: (rows.length - last) * ROW }} />}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="sticky left-0 flex h-1/2 w-full flex-col items-center justify-center gap-3 px-4 text-center text-[14px] text-slate-700">
            {loading ? (
              <DotsLoader size="md" label="Loading leads…" />
            ) : loadError ? (
              <>
                {loadError}
                <button type="button" className={barButton} onClick={load}>
                  Try again
                </button>
              </>
            ) : filtered ? (
              <>
                No leads match these filters.
                <button type="button" className={barButton} onClick={clearFilters}>
                  Clear filters
                </button>
              </>
            ) : (
              'No leads yet.'
            )}
          </div>
        )}
      </div>

      {popup && popupLead && popupCol && (
        <SheetPopup
          key={`${popup.id}:${popup.col}`}
          anchor={popup.anchor}
          label={popupCol.title}
          width={popupCol.edit === 'note' ? 340 : 210}
          onClose={closePopup}
        >
          {popupCol.edit === 'note' ? (
            <NoteBox
              lead={popupLead}
              onCancel={() => closePopup(true)}
              onSave={(text) => {
                closePopup(true);
                addNote(popupLead, popupCol, text);
              }}
            />
          ) : (
            <PickList
              options={choicesOf(popupCol.key, popupLead)}
              current={chosenOf(popupCol.key, popupLead)}
              onPick={(value) => {
                closePopup(true);
                pick(popupLead, popupCol, value);
              }}
            />
          )}
        </SheetPopup>
      )}
    </div>
  );
}
