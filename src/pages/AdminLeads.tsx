import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Columns3,
  Download,
  MessageCircle,
  Phone,
  RefreshCw,
  X,
} from 'lucide-react';
import crmService from '../services/api/crmService';
import adminService from '../services/api/adminService';
import leadActivityService from '../services/api/leadActivityService';
import { PAYMENT } from '../services/saveLeadEdits';
import { useAuth } from '../context/AuthContext';
import { CANONICAL_LEAD_STATUSES, PLATFORMS, visaTypeLabel } from '../config/constants';
import { encryptLeadId } from '../utils/leadIdCrypto';
import { leadNo } from '../utils/leadNumber';
import { leadListState } from '../utils/leadListState';
import { formatIndianDate, timeAgo as ago, toISTDateKey } from '../utils/dateTimeUtils';
import type { Lead } from '../types';
import UserAvatar from '../components/UserAvatar';
import PersonPicker from '../components/leads/PersonPicker';
import LeadSupportField from '../components/leads/LeadSupportField';
import { giveToSupport, supportChoices, supportResult, useSupportStaff } from '../utils/supportStaff';
import { followUpWhen, type FollowUp } from '../utils/followUps';
import { STAGE_STEPS, activityTitle, activityWhen, isOverdue, moreAbout, plainComment, stageStep, type NextActivity } from '../utils/leadOverview';
import CreateLead from '../components/leads/CreateLead';
import LeadViewTabs from '../components/leads/LeadViewTabs';
import PhoneLeads from '../components/leads/PhoneLeads';
import { SkeletonBlock, SkeletonCircle } from '../components/common/SkeletonLoader';
import LeadSearchPanel, { NO_FILTERS, type LeadFilters } from '../components/leads/LeadSearchPanel';
import { availableFields, matchesExtra } from '../utils/leadFilterFields';
import { formatAcademicScore } from '../utils/formatUtils';
import { cleanNote, getOriginLabel, humanizeAnswer, parseFormResponses } from '../utils/metaLead';
import { writtenComment } from '../utils/remarks';
import { qualityOf } from '../utils/leadQuality';
import { LEAD_SOURCES, leadSourceOf } from '../utils/leadSource';
import { findStaff, toLeadPeople, toStaffList, type StaffPerson } from '../utils/staffList';
import { isMarketing } from '../utils/rbac';

const PAGE = 40;
const PHONE = '(max-width: 767px)';
const WAITING_ROWS = [85, 70, 92, 65, 80, 75, 90, 60]; // while the leads are read: how wide the line of each grey row is, in %
const COLS_KEY = 'ssa_admin_leads_cols_v2';
const OLD_COLS_KEY = 'ssa_admin_leads_cols_v1'; // from before the follow-up columns

const COLUMNS = [
  { key: 'created', label: 'Created' },
  { key: 'owner', label: 'Responsible Person' },
  { key: 'stage', label: 'Stage' },
  { key: 'program', label: 'Program' },
  { key: 'comment', label: 'Comment' },
  { key: 'source', label: 'Source information' },
  { key: 'city', label: 'City' },
  { key: 'f1', label: 'Follow-up 1' },
  { key: 'f2', label: 'Follow-up 2' },
  { key: 'f3', label: 'Follow-up 3' },
  { key: 'f4', label: 'Follow-up 4' },
  { key: 'email', label: 'Email' },
] as const;

const answer = (v: unknown) => (v == null ? '' : humanizeAnswer(String(v)));

/** Every other field of a lead, worded as on its page. The marketing team can add them to the list; they are off at first. */
const MORE_FIELDS = {
  phone: { label: 'Phone', width: 130, text: (l: Lead) => l.phoneNumber },
  quality: { label: 'Lead quality', width: 110, text: (l: Lead) => qualityOf(l) },
  visa: { label: 'Visa type', width: 120, text: (l: Lead) => visaTypeLabel(l.visaType) },
  leadSource: { label: 'Source', width: 120, text: (l: Lead) => leadSourceOf(l) },
  salutation: { label: 'Salutation', width: 110, text: (l: Lead) => l.salutation && `${l.salutation}.` },
  address: { label: 'Address', width: 200, text: (l: Lead) => l.address },
  district: { label: 'District', width: 120, text: (l: Lead) => l.district },
  location: { label: 'Location', width: 120, text: (l: Lead) => l.location },
  age: { label: 'Age', width: 90, text: (l: Lead) => answer(l.age) },
  qualification: { label: 'Qualification', width: 150, text: (l: Lead) => answer(l.educationalQualification) },
  score: { label: 'Score / CGPA', width: 120, text: (l: Lead) => formatAcademicScore(l.studentPercentage || l.cgpa) },
  working: { label: 'Working status', width: 140, text: (l: Lead) => answer(l.areYouWorking) },
  interested: { label: 'Interested', width: 120, text: (l: Lead) => answer(l.areYouInterested) },
  confirm: { label: 'Confirmation', width: 130, text: (l: Lead) => answer(l.leadConfirm) },
  budget: { label: 'Client budget', width: 130, text: (l: Lead) => answer(l.budgetRange || l.clientBudget) },
  payment: { label: 'Payment status', width: 140, text: (l: Lead) => PAYMENT[String(l.paymentStatus || 'UNPAID').toUpperCase()] || answer(l.paymentStatus) },
  paymentDetails: { label: 'Payment remarks', width: 180, text: (l: Lead) => l.paymentDetails },
  closing: {
    label: 'Closing date',
    width: 130,
    text: (l: Lead) => {
      const day = l.closingDate || l.purchaseTimeline || '';
      return /^\d{4}-\d{2}-\d{2}/.test(day) ? formatIndianDate(`${day.slice(0, 10)}T12:00:00+05:30`) : day;
    },
  },
  platform: { label: 'Platform', width: 110, text: (l: Lead) => PLATFORMS[String(l.platform || '').toUpperCase()]?.label || l.platform },
  origin: { label: 'Lead type', width: 110, text: (l: Lead) => getOriginLabel(l.isOrganic).text },
  adSet: { label: 'Ad set', width: 190, text: (l: Lead) => l.adSetName },
  ad: { label: 'Ad', width: 190, text: (l: Lead) => l.adName },
  form: { label: 'Lead form', width: 190, text: (l: Lead) => l.leadFormName },
  answers: { label: 'Form answers', width: 260, text: (l: Lead) => parseFormResponses(l.metaFormResponses).map((a) => `${a.label}: ${humanizeAnswer(a.value)}`).join('\n') },
} satisfies Record<string, { label: string; width: number; text: (l: Lead) => string | null | undefined }>;
type MoreField = keyof typeof MORE_FIELDS;
const MORE_KEYS = Object.keys(MORE_FIELDS) as MoreField[];

// The marketing team sees how far each lead is and what comes next
const MARKETING_COLUMNS: readonly { key: ColKey; label: string }[] = [
  { key: 'stage', label: 'Stage' },
  { key: 'activity', label: 'Activity' },
  { key: 'person', label: 'Full name' },
  { key: 'created', label: 'Created' },
  { key: 'owner', label: 'Responsible' },
  { key: 'more', label: 'More about this stage' },
  { key: 'comment', label: 'Comment' },
  { key: 'source', label: 'Source information' },
  { key: 'city', label: 'City' },
  { key: 'followup', label: 'Followup' },
  { key: 'f1', label: 'Follow-up 1' },
  { key: 'f2', label: 'Follow-up 2' },
  { key: 'f3', label: 'Follow-up 3' },
  { key: 'f4', label: 'Follow-up 4' },
  { key: 'f5', label: 'Follow-up 5' },
  { key: 'f6', label: 'Follow-up 6' },
  { key: 'email', label: 'Email' },
  ...MORE_KEYS.map((key) => ({ key, label: MORE_FIELDS[key].label })),
];

type ColKey = (typeof COLUMNS)[number]['key'] | 'activity' | 'person' | 'more' | 'followup' | 'f5' | 'f6' | MoreField;
const FOLLOW_UP_COLS = [
  { key: 'f1', step: 1 },
  { key: 'f2', step: 2 },
  { key: 'f3', step: 3 },
  { key: 'f4', step: 4 },
] as const;
const DEFAULT_COLS: ColKey[] = ['created', 'owner', 'stage', 'program', 'comment', 'source', 'city', 'f1', 'f2', 'f3', 'f4'];
const MARKETING_COLS: ColKey[] = ['stage', 'activity', 'person', 'created', 'owner', 'more', 'comment', 'source', 'city', 'followup'];
const MARKETING_COLS_KEY = 'ssa_marketing_leads_cols_v1';

// Column widths, dragged like in a spreadsheet
type WidthKey = 'name' | ColKey;
type Widths = Record<WidthKey, number>;
const WIDTHS_KEY = 'ssa_admin_leads_widths_v1';
const MARKETING_WIDTHS_KEY = 'ssa_marketing_leads_widths_v1';
const MIN_WIDTH = 60;
const MAX_WIDTH = 800;
const TICK_WIDTH = 32;
const DEFAULT_WIDTHS: Widths = {
  name: 215, created: 120, owner: 160, stage: 180, program: 100, comment: 140, source: 200, city: 110, f1: 150, f2: 150, f3: 150, f4: 150, f5: 150, f6: 150, email: 200,
  activity: 175, person: 215, more: 230, followup: 100,
  ...(Object.fromEntries(MORE_KEYS.map((key) => [key, MORE_FIELDS[key].width])) as Record<MoreField, number>),
};
const MARKETING_WIDTHS: Widths = { ...DEFAULT_WIDTHS, name: 120, stage: 170, owner: 150, comment: 200 };
const clampWidth = (w: number) => Math.round(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, w)));

/** The widths someone chose here before, or null: then the columns share the whole table. */
const savedWidths = (key: string, usual: Widths): Widths | null => {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    if (!raw || typeof raw !== 'object') return null;
    const all = { ...usual };
    for (const k of Object.keys(all) as WidthKey[]) if (Number(raw[k]) > 0) all[k] = clampWidth(Number(raw[k]));
    return all;
  } catch {
    return null;
  }
};

type SortKey = 'name' | 'created' | 'owner' | 'stage' | 'city';
type Sort = { key: SortKey; dir: 'asc' | 'desc' };

/** The search of this tab, so it is still there after a lead was opened. */
const keptSearch = (key: string): { filters?: Partial<LeadFilters>; sort?: Sort } => {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null') || {};
  } catch {
    return {};
  }
};

const statusOf = (l: Lead) => (l.status || 'CREATED').toUpperCase();
const stageLabel = (status?: string) => {
  const s = (status || 'CREATED').toUpperCase();
  return CANONICAL_LEAD_STATUSES.find((x) => x.value === s)?.label || s;
};
const whenOf = (lead: Lead): string => lead.createdTime || (lead as any).createdAt || '';

const exact = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

// Minutes a lead has been waiting with nobody working it (only for leads still at "New Lead")
const waitingMinutes = (l: Lead) => {
  if (statusOf(l) !== 'CREATED') return 0;
  const t = new Date(whenOf(l)).getTime();
  return Number.isNaN(t) ? 0 : Math.max(0, Math.round((Date.now() - t) / 60000));
};
const waitText = (min: number) => (min < 60 ? `${min}m` : min < 1440 ? `${Math.floor(min / 60)}h` : `${Math.floor(min / 1440)}d`);

const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export default function AdminLeads() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const viewOnly = isMarketing(user); // the marketing team adds leads here, and changes them on their own page
  const columns: readonly { key: ColKey; label: string }[] = viewOnly ? MARKETING_COLUMNS : COLUMNS;
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  const usualCols = viewOnly ? MARKETING_COLS : DEFAULT_COLS;
  const colsKey = viewOnly ? MARKETING_COLS_KEY : COLS_KEY;
  const usualWidths = viewOnly ? MARKETING_WIDTHS : DEFAULT_WIDTHS;
  const widthsKey = viewOnly ? MARKETING_WIDTHS_KEY : WIDTHS_KEY;
  const [leads, setLeads] = useState<Lead[]>([]);
  const [staff, setStaff] = useState<StaffPerson[]>([]);
  const support = useSupportStaff();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // By the lead's secret id; null until they are read
  const [followUps, setFollowUps] = useState<Record<string, FollowUp[]> | null>(null);
  // The same, for the marketing team: the reminder each lead is waiting for
  const [activities, setActivities] = useState<Record<string, NextActivity> | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number>(0);
  const [refreshing, setRefreshing] = useState(false);

  // The search box, the workload cards and the stage tabs all change these same filters
  const searchKey = `ssa_leads_search:${user?.login || ''}`;
  const [kept] = useState(() => keptSearch(searchKey));
  const [filters, setFilters] = useState<LeadFilters>({ ...NO_FILTERS, ...kept.filters });
  const patchFilters = useCallback((patch: Partial<LeadFilters>) => setFilters((f) => ({ ...f, ...patch })), []);
  const { stage, owner, month } = filters;
  const [showMonths, setShowMonths] = useState(false);
  const [sort, setSort] = useState<Sort>(kept.sort || { key: 'created', dir: 'desc' });
  const [shown, setShown] = useState(PAGE);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [showCols, setShowCols] = useState(false);
  const [cols, setCols] = useState<ColKey[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(colsKey) || 'null');
      const known = (list: string[]) => columns.map((c) => c.key).filter((k) => list.includes(k));
      if (Array.isArray(raw)) return known(raw);
      if (viewOnly) return usualCols;
      // Someone's own choice stays; the follow-ups are added to it once
      const old = JSON.parse(localStorage.getItem(OLD_COLS_KEY) || 'null');
      if (Array.isArray(old)) return known([...old, ...FOLLOW_UP_COLS.map((c) => c.key)]);
    } catch {
      /* use the default */
    }
    return usualCols;
  });
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(searchKey, JSON.stringify({ filters, sort }));
    } catch {
      /* not remembered, still works */
    }
  }, [searchKey, filters, sort]);

  useEffect(() => {
    const narrow = window.matchMedia(PHONE);
    const change = () => setPhone(narrow.matches);
    narrow.addEventListener('change', change);
    return () => narrow.removeEventListener('change', change);
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setRefreshing(true);
    // Read apart from the leads, so a problem here never stops the list
    crmService
      .getAllFollowUps()
      .then((all) => all && typeof all === 'object' && setFollowUps(all))
      .catch(() => {});
    if (viewOnly) {
      crmService
        .getNextActivities()
        .then((all) => all && typeof all === 'object' && setActivities(all))
        .catch(() => {});
    }
    try {
      const data = await crmService.getDetailedLeads();
      const list: any[] = Array.isArray(data) ? data : (data as any)?.content || [];
      setLeads(list as Lead[]);
      setUpdatedAt(Date.now());
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load leads');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [viewOnly]);

  useEffect(() => {
    load(true);
    const refresh = () => load(true);
    window.addEventListener('crm-data-updated', refresh);
    window.addEventListener('app:pull-to-refresh', refresh);
    const timer = setInterval(refresh, 60000);
    return () => {
      window.removeEventListener('crm-data-updated', refresh);
      window.removeEventListener('app:pull-to-refresh', refresh);
      clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    (viewOnly ? crmService.getLeadPeople().then(toLeadPeople) : adminService.getUsers(0, 200).then(toStaffList))
      .then(setStaff)
      .catch(() => setStaff([]));
  }, [viewOnly]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const [widths, setWidths] = useState<Widths | null>(() => savedWidths(widthsKey, usualWidths));
  const tableRef = useRef<HTMLTableElement | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);

  const saveWidths = (next: Widths | null) => {
    setWidths(next);
    try {
      if (next) localStorage.setItem(widthsKey, JSON.stringify(next));
      else localStorage.removeItem(widthsKey);
    } catch {
      /* not remembered, still works */
    }
  };

  // What is on the screen now, so the other columns stay as they are when one is changed
  const shownWidths = (): Widths => {
    const now = { ...(widths || usualWidths) };
    tableRef.current?.querySelectorAll<HTMLElement>('th[data-col]').forEach((th) => {
      now[th.dataset.col as WidthKey] = Math.round(th.getBoundingClientRect().width);
    });
    return now;
  };

  const startResize = (e: React.PointerEvent, key: WidthKey) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    stopDrag.current?.();
    const before = widths;
    const start = shownWidths();
    const startX = e.clientX;
    let width = start[key];
    setWidths(start);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    // The list can be long, so while dragging only the column itself is changed, not every row
    const move = (ev: PointerEvent) => {
      const table = tableRef.current;
      const col = table?.querySelector<HTMLElement>(`col[data-col="${key}"]`);
      if (!table || !col) return;
      width = clampWidth(start[key] + ev.clientX - startX);
      col.style.width = `${width}px`;
      table.style.width = tableWidth({ ...start, [key]: width });
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      stopDrag.current = null;
    };
    const up = () => {
      stop();
      if (width === start[key]) setWidths(before);
      else saveWidths({ ...start, [key]: width });
    };
    stopDrag.current = stop;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  // Double-click: as wide as the longest text in the column
  const fitColumn = (key: WidthKey) => {
    const cells = tableRef.current?.querySelectorAll<HTMLElement>(`[data-col="${key}"]:not(col)`);
    if (!cells?.length) return;
    const box = document.createElement('div');
    box.className = 'text-[13px]';
    box.style.cssText = 'position:absolute;visibility:hidden;left:-9999px;top:0;width:max-content;white-space:nowrap';
    cells.forEach((cell) => {
      const line = document.createElement('div');
      line.className = cell.className;
      line.innerHTML = cell.innerHTML;
      box.appendChild(line);
    });
    document.body.appendChild(box);
    const width = clampWidth(box.getBoundingClientRect().width + 4);
    box.remove();
    saveWidths({ ...shownWidths(), [key]: width });
  };

  const saveCols = (next: ColKey[]) => {
    setCols(next);
    try {
      localStorage.setItem(colsKey, JSON.stringify(next));
    } catch {
      /* not remembered, still works */
    }
  };

  const nameOf = useCallback(
    (login?: string) => {
      if (!login) return '';
      return (findStaff(staff, login) || findStaff(support, login))?.name || login;
    },
    [staff, support]
  );

  const today = toISTDateKey(Date.now());

  /* ------------------------------ numbers ------------------------------ */

  const unassigned = useMemo(() => leads.filter((l) => !l.assignedTo).length, [leads]);

  const stageCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const l of leads) m[statusOf(l)] = (m[statusOf(l)] || 0) + 1;
    return m;
  }, [leads]);

  // How busy each person is: leads they own and how many of those nobody has started
  const workload = useMemo(() => {
    const m = new Map<string, { login: string; total: number; fresh: number }>();
    for (const l of leads) {
      if (!l.assignedTo) continue;
      const key = l.assignedTo.toLowerCase();
      const row = m.get(key) || { login: l.assignedTo, total: 0, fresh: 0 };
      row.total += 1;
      if (statusOf(l) === 'CREATED') row.fresh += 1;
      m.set(key, row);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [leads]);

  const programs = useMemo(() => [...new Set(leads.map((l) => l.visaType).filter(Boolean))] as string[], [leads]);
  const campaigns = useMemo(
    () => ([...new Set(leads.map((l) => l.campaignName).filter(Boolean))] as string[]).sort((a, b) => a.localeCompare(b)),
    [leads]
  );

  const extraFields = useMemo(() => availableFields(leads), [leads]);

  // Every month that has leads, newest first, with how many
  const months = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of leads) {
      const k = toISTDateKey(whenOf(l)).slice(0, 7);
      if (k) m.set(k, (m.get(k) || 0) + 1);
    }
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [leads]);
  const monthLabel = (k: string) => new Date(k + '-15T12:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  /* ------------------------------ filtering ------------------------------ */

  const filtered = useMemo(() => {
    const { stage, owner, program, month, from, to, source, campaign, quality } = filters;
    const q = filters.search.trim().toLowerCase();
    const name = filters.name.trim().toLowerCase();
    const city = filters.city.trim().toLowerCase();
    const list = leads.filter((l) => {
      const st = statusOf(l);
      if (stage !== 'ALL' && st !== stage) return false;
      if (owner === 'NONE' && l.assignedTo) return false;
      if (owner !== 'ALL' && owner !== 'NONE' && (l.assignedTo || '').toLowerCase() !== owner.toLowerCase()) return false;
      if (program !== 'ALL' && (l.visaType || '') !== program) return false;
      if (month !== 'ALL' && toISTDateKey(whenOf(l)).slice(0, 7) !== month) return false;
      if (source !== 'ALL' && leadSourceOf(l) !== source) return false;
      if (campaign !== 'ALL' && l.campaignName !== campaign) return false;
      if (quality !== 'ALL' && qualityOf(l) !== quality) return false;
      if (name && !(l.customerName || '').toLowerCase().includes(name)) return false;
      if (!matchesExtra(l, filters.more)) return false;
      if (city && !(l.city || '').toLowerCase().includes(city)) return false;
      if (from || to) {
        const key = toISTDateKey(whenOf(l));
        if (!key) return false;
        if (from && key < from) return false;
        if (to && key > to) return false;
      }
      if (!q) return true;
      return [l.customerName, leadNo(l), l.phoneNumber, l.email, l.city, l.campaignName, l.adSetName, l.adName, l.notes, l.assignedTo, nameOf(l.assignedTo), nameOf(l.supportStaff || '')]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
    const dir = sort.dir === 'asc' ? 1 : -1;
    const val = (l: Lead): string | number => {
      switch (sort.key) {
        case 'name':
          return (l.customerName || '').toLowerCase();
        case 'owner':
          return nameOf(l.assignedTo).toLowerCase();
        case 'stage':
          return stageLabel(l.status);
        case 'city':
          return (l.city || '').toLowerCase();
        default:
          return new Date(whenOf(l) || 0).getTime();
      }
    };
    return list.sort((a, b) => {
      const x = val(a);
      const y = val(b);
      return x < y ? -dir : x > y ? dir : 0;
    });
  }, [leads, filters, sort, nameOf]);

  useEffect(() => {
    setShown(PAGE);
  }, [filters, sort]);

  // Lazy loading: 40 more rows each time the end of the list comes into view
  useEffect(() => {
    const el = moreRef.current;
    if (!el || shown >= filtered.length) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && setShown((n) => n + PAGE), {
      rootMargin: '400px',
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [shown, filtered.length, phone]);

  const visible = filtered.slice(0, shown);

  /* ------------------------------ actions ------------------------------ */

  const logAssign = (lead: Lead, before: string, login: string) => {
    try {
      leadActivityService.logActivity(lead.id, {
        userName: (user as any)?.login || 'Admin',
        userRole: (user as any)?.authorities?.[0],
        actionType: 'ASSIGNMENT',
        title: 'Counselor Assignment Updated',
        description: `Candidate dossier reassigned from ${before || 'Unassigned'} to ${login || 'Unassigned'}.`,
        fieldChanged: 'assignedTo',
        oldValue: before || 'Unassigned',
        newValue: login || 'Unassigned',
      } as any);
    } catch {
      /* the activity note is optional */
    }
  };

  const assignOne = async (lead: Lead, login: string, quiet = false) => {
    const before = lead.assignedTo || '';
    if (before === login) return true;
    setLeads((all) => all.map((l) => (l.id === lead.id ? { ...l, assignedTo: login, supportStaff: null } : l)));
    try {
      await crmService.assignLead(lead.id, login);
      logAssign(lead, before, login);
      if (!quiet) setToast(login ? `Assigned to ${nameOf(login)}` : 'Responsible person removed');
      return true;
    } catch (e: any) {
      setLeads((all) => all.map((l) => (l.id === lead.id ? { ...l, assignedTo: before, supportStaff: lead.supportStaff } : l)));
      if (!quiet) setToast(e?.message || 'Could not assign. Please try again.');
      return false;
    }
  };

  /** One lead or many; the server says how many it changed and leaves the rest as they were. */
  const giveSupport = async (items: Lead[], login: string) => {
    if (!items.length) return;
    const name = login ? nameOf(login) : '';
    if (items.length > 20 && !window.confirm(login ? `Give ${items.length} leads to ${name}?` : `Take back ${items.length} leads from support staff?`)) return;
    setBusy(true);
    try {
      const updated = await giveToSupport(items, login);
      setToast(supportResult(updated, items.length, name));
      setSelected(new Set());
    } catch (e: any) {
      setToast(e?.message || 'Could not save. Please try again.');
    } finally {
      setBusy(false);
      load(true);
    }
  };

  const changeStage = async (lead: Lead, status: string, quiet = false) => {
    const before = lead.status;
    if (statusOf(lead) === status) return true;
    setLeads((all) => all.map((l) => (l.id === lead.id ? { ...l, status } : l)));
    try {
      await crmService.updateLeadStatus(lead.id, status);
      if (!quiet) setToast(`Moved to ${stageLabel(status)}`);
      return true;
    } catch (e: any) {
      setLeads((all) => all.map((l) => (l.id === lead.id ? { ...l, status: before } : l)));
      if (!quiet) setToast(e?.message || 'Could not change the stage.');
      return false;
    }
  };

  // Run a change over many leads, five at a time, so the server is not flooded
  const runMany = async (items: Lead[], fn: (l: Lead) => Promise<boolean>) => {
    let ok = 0;
    for (let i = 0; i < items.length; i += 5) {
      const results = await Promise.all(items.slice(i, i + 5).map(fn));
      ok += results.filter(Boolean).length;
    }
    return ok;
  };

  const selectedLeads = useMemo(() => leads.filter((l) => selected.has(String(l.id))), [leads, selected]);

  const bulkAssign = async (login: string) => {
    if (!selectedLeads.length) return;
    if (selectedLeads.length > 20 && !window.confirm(`Assign ${selectedLeads.length} leads to ${login ? nameOf(login) : 'nobody'}?`)) return;
    setBusy(true);
    const ok = await runMany(selectedLeads, (l) => assignOne(l, login, true));
    setBusy(false);
    setToast(`${ok} of ${selectedLeads.length} leads ${login ? `assigned to ${nameOf(login)}` : 'unassigned'}`);
    setSelected(new Set());
  };

  const bulkStage = async (status: string) => {
    if (!selectedLeads.length) return;
    if (selectedLeads.length > 20 && !window.confirm(`Move ${selectedLeads.length} leads to ${stageLabel(status)}?`)) return;
    setBusy(true);
    const ok = await runMany(selectedLeads, (l) => changeStage(l, status, true));
    setBusy(false);
    setToast(`${ok} of ${selectedLeads.length} leads moved to ${stageLabel(status)}`);
    setSelected(new Set());
  };

  // The marketing team's list also holds the support people; the filter offers only who is responsible for a lead
  const responsible = useMemo(() => {
    if (!viewOnly) return staff;
    const owners = new Set(leads.map((l) => l.assignedTo?.trim().toLowerCase()));
    return staff.filter((p) => owners.has(p.login.toLowerCase()));
  }, [viewOnly, staff, leads]);

  const activityOf = (l: Lead) => activities?.[encryptLeadId(l.id as any)];
  const commentOf = (l: Lead) => (viewOnly ? plainComment(l.notes) : writtenComment(l.notes));
  /** Yes when a follow-up was filled in; empty until they are loaded. */
  const followUpText = (l: Lead) => (followUps ? (followUps[encryptLeadId(l.id as any)]?.length ? 'Yes' : 'No') : '');
  const activityText = (l: Lead) => {
    const a = activityOf(l);
    return a ? `${activityWhen(a)}, ${activityTitle(a)} for ${a.person}` : '';
  };

  const downloadCsv = (list: Lead[], name: string) => {
    const rows = list.map((l) => [
      toISTDateKey(whenOf(l)).slice(0, 7),
      leadNo(l),
      l.customerName,
      l.phoneNumber,
      l.email,
      exact(whenOf(l)),
      nameOf(l.assignedTo) || 'Unassigned',
      ...(support.length ? [nameOf(l.supportStaff || '')] : []),
      stageLabel(l.status),
      visaTypeLabel(l.visaType),
      leadSourceOf(l),
      cleanNote(l.notes),
      l.campaignName,
      l.adSetName,
      l.adName,
      l.city,
      ...(viewOnly ? [activityText(l), moreAbout(l).join(' · '), followUpText(l)] : []),
    ]);
    const head = ['Month', 'Lead No', 'Name', 'Phone', 'Email', 'Created on', 'Responsible', ...(support.length ? ['Support staff'] : []), 'Stage', 'Program', 'Source', 'Comment', 'Campaign', 'Ad set', 'Ad', 'City', ...(viewOnly ? ['Next activity', 'More about this stage', 'Followup'] : [])];
    const csv = [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    setToast(`Exported ${rows.length} leads`);
  };

  const exportCsv = () => downloadCsv(selectedLeads.length ? selectedLeads : filtered, `leads-${month !== 'ALL' ? month : today}.csv`);
  const exportMonth = (k: string) =>
    downloadCsv(
      leads.filter((l) => toISTDateKey(whenOf(l)).slice(0, 7) === k),
      `leads-${k}.csv`
    );

  const open = (lead: Lead) =>
    navigate(`/leads/${encryptLeadId(lead.id as any)}`, {
      state: leadListState(filtered, filtered.length !== leads.length || sort.key !== 'created' || sort.dir !== 'desc'),
    });
  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'created' ? 'desc' : 'asc' }));
  const toggleOne = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allVisibleSelected = visible.length > 0 && visible.every((l) => selected.has(String(l.id)));
  const toggleAllVisible = () =>
    setSelected((s) => {
      const n = new Set(s);
      if (allVisibleSelected) visible.forEach((l) => n.delete(String(l.id)));
      else visible.forEach((l) => n.add(String(l.id)));
      return n;
    });

  /* ------------------------------ pieces ------------------------------ */

  const personText = (login: string) => (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-[13px] text-slate-800">
      <UserAvatar person={findStaff(staff, login)} name={nameOf(login)} />
      <span className="truncate">{nameOf(login)}</span>
    </span>
  );

  const ownerSelect = (lead: Lead) => {
    if (viewOnly) return lead.assignedTo ? personText(lead.assignedTo) : <span className="text-[13px] text-slate-500">Unassigned</span>;
    return (
    <PersonPicker
      label="Responsible person"
      staff={staff}
      value={lead.assignedTo || ''}
      noneLabel="Unassigned"
      onPick={(login) => assignOne(lead, login)}
      className="inline-flex h-8 w-full max-w-[180px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-[13px] text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
    />
    );
  };

  // Shown under the responsible person, only where there is somebody to pick; the marketing team does not see it
  const supportSelect = (lead: Lead) => {
    if (viewOnly) return null;
    return (lead.supportStaff || supportChoices(support, lead).length > 0) && (
      <LeadSupportField
        lead={lead}
        support={support}
        saving={busy}
        onChange={(login) => giveSupport([lead], login)}
        className="inline-flex h-8 w-full max-w-[180px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-[13px] text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
      />
    );
  };

  const stageSelect = (lead: Lead) => {
    if (viewOnly) {
      const step = stageStep(lead.status);
      return (
        <div title={step ? `Stage ${step} of ${STAGE_STEPS}` : undefined}>
          <span className="text-[13px] font-medium text-slate-800">{stageLabel(lead.status)}</span>
          <span className="mt-1.5 flex max-w-[150px] gap-0.5" aria-hidden="true">
            {Array.from({ length: STAGE_STEPS }, (_, i) => (
              <i key={i} className={`h-1.5 flex-1 rounded-full ${!step ? 'bg-red-200' : i >= step ? 'bg-slate-200' : step === STAGE_STEPS ? 'bg-emerald-500' : 'bg-[#007aff]'}`} />
            ))}
          </span>
        </div>
      );
    }
    return (
    <select
      aria-label="Stage"
      value={statusOf(lead)}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => changeStage(lead, e.target.value)}
      className="h-8 w-full max-w-[200px] rounded-lg border border-slate-200 bg-white px-2 !py-0 !text-[13px] text-slate-800 focus:outline-none focus:border-blue-500"
    >
      {CANONICAL_LEAD_STATUSES.map((s) => (
        <option key={s.value} value={s.value}>
          {s.label}
        </option>
      ))}
    </select>
    );
  };

  // When, what and for whom; red when the time has passed
  const activityCell = (l: Lead) => {
    const a = activityOf(l);
    if (!a) return activities && <span className="text-slate-500">No activity</span>;
    const late = isOverdue(a);
    return (
      <>
        <p className={`font-medium ${late ? 'text-red-600' : 'text-slate-900'}`}>
          {activityWhen(a)}
          {late && ' · overdue'}
        </p>
        <p className="line-clamp-2 break-words text-slate-700">{activityTitle(a)}</p>
        <p className="truncate text-[12px] text-slate-500">for {a.person}</p>
      </>
    );
  };

  const contactButtons = (l: Lead) => {
    const d = String(l.phoneNumber || '').replace(/\D/g, '');
    if (!d) return null;
    const full = d.length === 10 ? '91' + d : d;
    return (
      <span className="inline-flex items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
        <a href={`https://wa.me/${full}`} target="_blank" rel="noreferrer" aria-label="WhatsApp" title="WhatsApp" className="text-emerald-600 hover:text-emerald-700">
          <MessageCircle size={15} />
        </a>
        <a href={`tel:+${full}`} aria-label="Call" title="Call" className="text-[#007aff] hover:text-blue-700">
          <Phone size={15} />
        </a>
      </span>
    );
  };

  const sortHead = (key: SortKey, label: string) => (
    <button type="button" onClick={() => toggleSort(key)} className="inline-flex items-center gap-1 cursor-pointer uppercase">
      {label}
      {sort.key === key && (sort.dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
    </button>
  );

  const has = (k: ColKey) => cols.includes(k);
  const tableCols: WidthKey[] = ['name', ...columns.map((c) => c.key).filter(has)];
  const tableWidth = (w: Widths) => `max(100%, ${tableCols.reduce((sum, k) => sum + w[k], TICK_WIDTH)}px)`;
  const headCell = (key: WidthKey, label: string, sortKey?: SortKey) => (
    <th key={key} data-col={key} className="relative overflow-hidden whitespace-nowrap py-3 pr-4">
      {sortKey ? sortHead(sortKey, label) : <span className="block truncate">{label}</span>}
      <span
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${label}`}
        title="Drag to resize, double-click to fit"
        onPointerDown={(e) => startResize(e, key)}
        onDoubleClick={() => fitColumn(key)}
        className="group/edge absolute right-0 top-0 flex h-full w-3 cursor-col-resize touch-none items-center justify-center"
      >
        <span className="h-4 w-px bg-slate-300 group-hover/edge:h-full group-hover/edge:w-0.5 group-hover/edge:bg-[#007aff]" />
      </span>
    </th>
  );

  // One cell of the table; the columns decide which are shown and in what order
  const cell = (key: ColKey, l: Lead) => {
    switch (key) {
      case 'created': {
        const wait = waitingMinutes(l);
        return (
          <td key="created" data-col="created" className="py-2.5 pr-4 text-slate-700" title={exact(whenOf(l))}>
            {ago(whenOf(l))}
            {wait >= 60 && (
              <p className={`mt-0.5 flex items-center gap-1 text-[11px] font-semibold ${wait >= 240 ? 'text-red-600' : 'text-amber-600'}`}>
                <Clock size={11} /> Waiting {waitText(wait)}
              </p>
            )}
          </td>
        );
      }
      case 'owner':
        return (
          <td key="owner" data-col="owner" className="py-2.5 pr-4">
            {ownerSelect(l)}
            {supportSelect(l) && (
              <div className="mt-1.5">
                <p className="mb-0.5 text-[11px] text-slate-500">Support staff</p>
                {supportSelect(l)}
              </div>
            )}
          </td>
        );
      case 'stage':
        return <td key="stage" data-col="stage" className="py-2.5 pr-4">{stageSelect(l)}</td>;
      case 'program':
        return <td key="program" data-col="program" className="py-2.5 pr-4 text-slate-700">{visaTypeLabel(l.visaType)}</td>;
      case 'activity':
        return <td key="activity" data-col="activity" className="py-2.5 pr-4">{activityCell(l)}</td>;
      case 'person':
        return (
          <td key="person" data-col="person" className="py-2.5 pr-4">
            <p className="font-semibold text-slate-900">{l.customerName || 'No name'}</p>
            <p className="mt-0.5 flex items-center gap-3 whitespace-nowrap text-slate-500">
              <span>{l.phoneNumber}</span>
              {contactButtons(l)}
            </p>
          </td>
        );
      case 'more': {
        const lines = moreAbout(l);
        return (
          <td key="more" data-col="more" className="py-2.5 pr-4 text-slate-700" title={lines.join('\n')}>
            {lines.slice(0, 3).map((line, i) => (
              <p key={i} className="line-clamp-2 break-words">{line}</p>
            ))}
            {lines.length === 0 && <span className="text-slate-300">—</span>}
          </td>
        );
      }
      case 'comment': {
        const note = commentOf(l);
        return (
          <td key="comment" data-col="comment" className="py-2.5 pr-4 text-slate-600">
            <span className={`${viewOnly ? 'line-clamp-4' : 'line-clamp-2'} break-words`}>{note || <span className="text-slate-300">—</span>}</span>
          </td>
        );
      }
      case 'source':
        return (
          <td
            key="source"
            data-col="source"
            className="py-2.5 pr-4 text-slate-600"
            title={[l.campaignName && `Campaign: ${l.campaignName}`, l.adSetName && `Ad set: ${l.adSetName}`, l.adName && `Ad: ${l.adName}`].filter(Boolean).join("\n")}
          >
            {l.campaignName ? <span className="line-clamp-2 break-words">{l.campaignName}</span> : <span className="text-slate-300">—</span>}
          </td>
        );
      case 'city':
        return <td key="city" data-col="city" className="break-words py-2.5 pr-4 text-slate-700">{l.city}</td>;
      case 'followup':
        return <td key="followup" data-col="followup" className="py-2.5 pr-4 text-slate-700">{followUpText(l)}</td>;
      case 'email':
        return <td key="email" data-col="email" className="truncate py-3 pr-4 text-slate-600">{l.email}</td>;
      case 'f1':
      case 'f2':
      case 'f3':
      case 'f4':
      case 'f5':
      case 'f6': {
        const f = followUps?.[encryptLeadId(l.id as any)]?.find((x) => `f${x.step}` === key);
        const when = followUpWhen(f);
        return (
          <td key={key} data-col={key} className="py-2.5 pr-4 text-slate-700" title={[when, f?.feedback].filter(Boolean).join('\n')}>
            {when && <p className="truncate text-[12px] text-slate-500">{when}</p>}
            {f?.feedback && <p className="line-clamp-2 break-words">{f.feedback}</p>}
            {!f && followUps && <span className="text-slate-300">—</span>}
          </td>
        );
      }
      default: {
        const text = MORE_FIELDS[key].text(l);
        return (
          <td key={key} data-col={key} className="py-2.5 pr-4 text-slate-700" title={text || undefined}>
            {text ? <span className="line-clamp-3 whitespace-pre-line break-words">{text}</span> : <span className="text-slate-300">—</span>}
          </td>
        );
      }
    }
  };

  const monthSheet = showMonths && (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 sm:items-center" onClick={() => setShowMonths(false)}>
      <div className="max-h-[85vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-[18px] font-semibold text-slate-900">Export by month</h2>
        <p className="mt-1 text-[13px] text-slate-500">Download one file for each month, or everything in one file.</p>
        <div className="mt-3 divide-y divide-slate-100">
            {viewOnly && phone && filtered.length > 0 && (
              <div className="flex h-12 items-center justify-between text-[14px] text-slate-900">
                <span>
                  Shown now <span className="text-slate-400">· {filtered.length} leads</span>
                </span>
                <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#007aff] cursor-pointer">
                  <Download size={14} /> Download
                </button>
              </div>
            )}
          {months.map(([k, n]) => (
            <div key={k} className="flex h-12 items-center justify-between text-[14px] text-slate-900">
              <span>
                {monthLabel(k)} <span className="text-slate-400">· {n} leads</span>
              </span>
              <button type="button" onClick={() => exportMonth(k)} className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#007aff] cursor-pointer">
                <Download size={14} /> Download
              </button>
            </div>
          ))}
          {months.length === 0 && <p className="py-4 text-[13px] text-slate-400">No leads yet.</p>}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setShowMonths(false)} className="h-11 rounded-xl px-4 text-[14px] font-semibold text-slate-600 cursor-pointer">
            Close
          </button>
          <button type="button" onClick={() => downloadCsv(leads, 'leads-all-months.csv')} className="h-11 rounded-xl bg-[#007aff] px-5 text-[14px] font-semibold text-white cursor-pointer">
            All months in one file
          </button>
        </div>
      </div>
    </div>
  );

  const toastLine = toast && (
    <div className="fixed bottom-24 left-1/2 z-[90] -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-[13px] text-white shadow-lg">
      {toast}
    </div>
  );

  const searchFields = {
    filters,
    onChange: patchFilters,
    staff: responsible,
    programs,
    sources: [...LEAD_SOURCES],
    campaigns,
    months: months.map(([k, n]) => ({ value: k, label: `${monthLabel(k)} (${n})` })),
    extra: extraFields,
    count: loading ? undefined : filtered.length,
  };
  const more = shown < filtered.length && <div ref={moreRef} className="h-12 w-full" aria-hidden="true" />;

  // A page of its own on phones, not the wide one made narrow
  if (viewOnly && phone) {
    return (
      <>
        <PhoneLeads
          leads={visible}
          found={filtered.length}
          total={leads.length}
          stageCounts={stageCounts}
          stage={stage}
          onStage={(value) => patchFilters({ stage: value })}
          workload={workload}
          owner={owner}
          onOwner={(login) => patchFilters({ owner: login })}
          staff={staff}
          activityOf={activityOf}
          search={<LeadSearchPanel compact {...searchFields} />}
          loading={loading}
          error={error}
          onRetry={() => load()}
          onReset={() => setFilters(NO_FILTERS)}
          onOpen={open}
          onExport={() => setShowMonths(true)}
          onCreated={() => load(true)}
          more={more}
        />
        {monthSheet}
        {toastLine}
      </>
    );
  }

  return (
    <div className="space-y-3 pb-24">
      {/* Search and every filter, in one box */}
      <LeadSearchPanel
        {...searchFields}
        before={
          viewOnly && <CreateLead onSaved={() => load(true)} />
        }
        actions={
          <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
            <button
              type="button"
              onClick={() => load()}
              className="hidden h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 md:inline-flex cursor-pointer"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> Refresh
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download size={14} /> Export
            </button>
            <button
              type="button"
              onClick={() => setShowMonths(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download size={14} /> Export by month
            </button>
            <div className="relative hidden md:block">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowCols((s) => !s);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Columns3 size={14} /> Columns
              </button>
              {showCols && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowCols(false)} />
                  <div className="absolute left-0 z-40 mt-1 w-52 rounded-xl lg:left-auto lg:right-0 border border-slate-200 bg-white py-1 shadow-lg">
                    <div className="max-h-[min(60vh,560px)] overflow-y-auto">
                    {columns.map((c) => (
                      <label key={c.key} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-[13px] text-slate-800 hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={has(c.key)}
                          onChange={() => saveCols(has(c.key) ? cols.filter((k) => k !== c.key) : columns.map((x) => x.key).filter((k) => k === c.key || cols.includes(k)))}
                        />
                        {c.label}
                      </label>
                    ))}
                    </div>
                    <button type="button" onClick={() => {
                        saveCols(usualCols);
                        saveWidths(null);
                      }} className="w-full px-3 py-2 text-left text-[12px] font-medium text-slate-500 cursor-pointer">
                      Reset columns
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        }
      />
      {viewOnly && <LeadViewTabs />}

      {/* Who is carrying how much */}
      {loading && (
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 p-2.5">
          <div className="hidden w-[92px] shrink-0 space-y-2 px-1 md:block">
            <SkeletonBlock dark className="h-3.5 w-16" />
            <SkeletonBlock dark className="h-2.5 w-20" />
          </div>
          {[1, 2, 3].map((i) => (
            <div key={i} className={`flex-1 rounded-xl border border-slate-200 px-3 py-2 ${i > 1 ? 'hidden md:block' : ''}`}>
              <span className="flex h-[22px] items-center gap-1.5">
                <SkeletonCircle dark size={22} />
                <SkeletonBlock dark className="h-3.5 w-24" />
                <SkeletonBlock dark className="ml-auto h-3 w-32" />
              </span>
              <SkeletonBlock dark className="mt-1.5 h-1.5 w-full" rounded="rounded-full" />
            </div>
          ))}
        </div>
      )}
      {(workload.length > 0 || unassigned > 0) && (
        <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 p-2.5 md:flex-row md:items-center md:gap-3">
          <div className="flex shrink-0 items-baseline gap-2 px-1 md:block" title="Tap a person to see their leads">
            <p className="text-[13px] font-semibold text-slate-800">Workload</p>
            {updatedAt > 0 && <p className="text-[12px] text-slate-500">Updated {ago(new Date(updatedAt).toISOString())}</p>}
          </div>
          <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
            {unassigned > 0 && (
              <button
                type="button"
                onClick={() => patchFilters({ owner: owner === 'NONE' ? 'ALL' : 'NONE' })}
                className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-2 text-left cursor-pointer ${owner === 'NONE' ? 'border-slate-900 bg-slate-50' : 'border-slate-200'}`}
              >
                <p className="text-[13px] font-semibold text-red-600">Unassigned</p>
                <p className="text-[12px] text-slate-500">{unassigned} leads</p>
              </button>
            )}
            {workload.map((w) => {
              const worked = w.total - w.fresh;
              const pct = w.total ? Math.round((worked / w.total) * 100) : 0;
              const active = owner.toLowerCase() === w.login.toLowerCase();
              return (
                <button
                  key={w.login}
                  type="button"
                  onClick={() => patchFilters({ owner: active ? 'ALL' : w.login })}
                  className={`min-w-[250px] flex-1 rounded-xl border px-3 py-2 text-left cursor-pointer ${active ? 'border-slate-900 bg-slate-50' : 'border-slate-200'}`}
                >
                  <p className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-900">
                    <UserAvatar person={findStaff(staff, w.login)} name={nameOf(w.login)} />
                    <span className="truncate">{nameOf(w.login)}</span>
                    <span className="ml-auto shrink-0 pl-2 text-[12px] font-normal text-slate-500">
                      {w.total} leads · <span className={w.fresh ? 'text-amber-600' : ''}>{w.fresh} not worked</span>
                    </span>
                  </p>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: pct + '%' }} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Stage tabs */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" style={{ scrollbarWidth: 'none' }}>
        {[{ value: 'ALL', label: 'All', count: leads.length }, ...CANONICAL_LEAD_STATUSES.map((s) => ({ value: s.value as string, label: s.label as string, count: stageCounts[s.value] || 0 }))].map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => patchFilters({ stage: t.value })}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold cursor-pointer ${
              stage === t.value ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            {t.label}
            <span className={`rounded-full px-1.5 text-[11px] ${stage === t.value ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>{loading ? '…' : t.count}</span>
          </button>
        ))}
      </div>

      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-[13px] text-red-700">{error}</p>}
      {/* Wide screens: a full list */}
      <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white px-4 md:block">
        <table ref={tableRef} className="table-fixed border-collapse text-left text-[13px] [&_td]:overflow-hidden" style={{ width: tableWidth(widths || usualWidths) }}>
          <colgroup>
            <col style={{ width: TICK_WIDTH }} />
            {tableCols.map((k) => (
              <col key={k} data-col={k} style={{ width: (widths || usualWidths)[k] }} />
            ))}
            {/* Takes the space that is left over, so the other columns keep their width */}
            {widths && <col />}
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <th className="w-8 py-3 pr-2">
                <input type="checkbox" aria-label="Select all shown" checked={allVisibleSelected} onChange={toggleAllVisible} />
              </th>
              {viewOnly ? headCell('name', 'Lead') : headCell('name', 'Full name', 'name')}
              {columns.filter((c) => has(c.key)).map((c) =>
                headCell(c.key, c.label, c.key === 'person' ? 'name' : c.key === 'created' || c.key === 'owner' || c.key === 'stage' || c.key === 'city' ? c.key : undefined)
              )}
              {widths && <th aria-hidden="true" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100" aria-busy={loading}>
            {loading &&
              WAITING_ROWS.map((w) => (
                <tr key={w} className="align-top">
                  <td className="py-3 pr-2">
                    <SkeletonBlock dark className="h-3.5 w-3.5" />
                  </td>
                  {tableCols.map((k) => (
                    <td key={k} data-col={k} className="py-3 pr-6">
                      {k === 'owner' ? (
                        <span className="flex items-center gap-1.5">
                          <SkeletonCircle dark size={22} />
                          <SkeletonBlock dark className="h-3.5 w-3/5" />
                        </span>
                      ) : (
                        <>
                          <SkeletonBlock dark className="h-3.5" width={`${w}%`} />
                          <SkeletonBlock dark className="mt-2 h-2.5" width={`${w - 25}%`} />
                        </>
                      )}
                    </td>
                  ))}
                  {widths && <td aria-hidden="true" />}
                </tr>
              ))}
            {visible.map((l) => {
              const id = String(l.id);
              return (
                <tr key={id} onClick={() => open(l)} className={`cursor-pointer align-top hover:bg-slate-50 ${selected.has(id) ? 'bg-blue-50/40' : ''}`}>
                  <td className="py-3 pr-2" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" aria-label={`Select ${l.customerName || 'lead'}`} checked={selected.has(id)} onChange={() => toggleOne(id)} />
                  </td>
                  {viewOnly ? (
                    <td data-col="name" className="py-2.5 pr-4">
                      <p className="font-semibold text-slate-900">{leadNo(l) ? `Lead ${leadNo(l)}` : 'Lead'}</p>
                      <p className="truncate text-[12px] text-slate-500">{visaTypeLabel(l.visaType)}</p>
                    </td>
                  ) : (
                    <td data-col="name" className="py-2.5 pr-4">
                      <p className="font-semibold text-slate-900">{l.customerName || 'No name'}</p>
                      <p className="mt-0.5 flex items-center gap-3 whitespace-nowrap text-slate-500">
                        {leadNo(l) && <span className="font-medium text-slate-700">{leadNo(l)}</span>}
                        <span>{l.phoneNumber}</span>
                        {contactButtons(l)}
                      </p>
                    </td>
                  )}
                  {columns.map((c) => has(c.key) && cell(c.key, l))}
                  {widths && <td aria-hidden="true" />}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Phones: one simple card per lead (the marketing team has PhoneLeads) */}
      <div className="divide-y divide-slate-100 md:hidden">
        {loading &&
          WAITING_ROWS.map((w) => (
            <div key={w} className="space-y-2.5 py-3.5">
              <SkeletonBlock dark className="h-4" width={`${w / 2}%`} />
              <SkeletonBlock dark className="h-3.5" width={`${w}%`} />
              <SkeletonBlock dark className="h-3.5" width={`${w - 15}%`} />
              <span className="flex items-center gap-2">
                <SkeletonCircle dark size={22} />
                <SkeletonBlock dark className="h-3.5 w-28" />
              </span>
            </div>
          ))}
        {visible.map((l) => {
          const wait = waitingMinutes(l);
          const note = commentOf(l);
          return (
            <div key={String(l.id)} onClick={() => open(l)} className="py-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold text-slate-900">{l.customerName || 'No name'}</p>
                  <p className="text-[14px] text-slate-500">{[leadNo(l), l.phoneNumber, l.city].filter(Boolean).join(' · ')}</p>
                </div>
                <span className="shrink-0 text-[12px] text-slate-500">{ago(whenOf(l))}</span>
              </div>
              <p className="mt-1 text-[13px] text-slate-600">
                {stageLabel(l.status)} · {visaTypeLabel(l.visaType)}
                {wait >= 60 && <span className={`ml-2 font-semibold ${wait >= 240 ? 'text-red-600' : 'text-amber-600'}`}>Waiting {waitText(wait)}</span>}
              </p>
              {l.campaignName && <p className="mt-0.5 truncate text-[12px] text-slate-400">{l.campaignName}</p>}
              {note && <p className="mt-1 line-clamp-2 text-[13px] text-slate-600">{note}</p>}
              <div className="mt-2 flex items-center gap-2">
                <span className="text-[12px] text-slate-500">Responsible</span>
                {ownerSelect(l)}
                {contactButtons(l)}
              </div>
              {supportSelect(l) && (
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-[12px] text-slate-500">Support staff</span>
                  {supportSelect(l)}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!loading && filtered.length === 0 && <p className="py-12 text-center text-[14px] text-slate-400">No leads match</p>}
      {more}

      {/* Bar that appears when leads are ticked */}
      {selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-[60] mx-auto flex w-fit max-w-[95vw] flex-wrap items-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-[13px] text-white shadow-2xl">
          <span className="font-semibold">{selected.size} selected</span>
          {!viewOnly && <PersonPicker
            label="Assign selected to"
            staff={staff}
            placeholder="Assign to…"
            noneLabel="Remove responsible person"
            disabled={busy}
            onPick={bulkAssign}
            className="inline-flex h-9 items-center gap-1 rounded-lg border-0 bg-white/10 px-2.5 text-[13px] text-white focus:outline-none cursor-pointer"
          />}
          {support.length > 0 && (
            <PersonPicker
              label="Give selected to support staff"
              staff={support}
              placeholder="Support staff…"
              noneLabel="Take back"
              disabled={busy}
              onPick={(login) => giveSupport(selectedLeads, login)}
              className="inline-flex h-9 items-center gap-1 rounded-lg border-0 bg-white/10 px-2.5 text-[13px] text-white focus:outline-none cursor-pointer"
            />
          )}
          {!viewOnly && <select
            aria-label="Move selected to stage"
            value=""
            disabled={busy}
            onChange={(e) => e.target.value && bulkStage(e.target.value)}
            className="h-9 rounded-lg border-0 bg-white/10 px-2 !py-0 !text-[13px] text-white focus:outline-none"
          >
            <option value="" className="text-slate-900">Move to stage…</option>
            {CANONICAL_LEAD_STATUSES.map((s) => (
              <option key={s.value} value={s.value} className="text-slate-900">
                {s.label}
              </option>
            ))}
          </select>}
          <button type="button" onClick={exportCsv} className="inline-flex h-9 items-center gap-1 rounded-lg bg-white/10 px-3 font-semibold cursor-pointer">
            <Download size={14} /> Export
          </button>
          <button type="button" aria-label="Clear selection" onClick={() => setSelected(new Set())} className="grid h-9 w-9 place-items-center rounded-lg bg-white/10 cursor-pointer">
            <X size={16} />
          </button>
          {busy && <span className="text-slate-300">Working…</span>}
        </div>
      )}

      {monthSheet}
      {toastLine}
    </div>
  );
}
