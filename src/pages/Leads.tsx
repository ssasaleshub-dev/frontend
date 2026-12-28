import { firstLetter } from '../utils/plainName';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import DotsLoader from '../components/common/DotsLoader';
import {
  Search,
  RefreshCw,
  Phone,
  MessageCircle,
  MapPin,
  Trash2,
  Edit3,
  AlertCircle,
  Eye,
  X,
  GraduationCap,
  Download,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  FileSpreadsheet,
  Shield,
  UserCheck,
  Plus,
  UploadCloud,
  CheckCircle2,
  FileUp,
  LayoutList,
  Table,
  Filter,
  Bell,
  UserPlus,
  Clock,
  Calendar,
  Mail,
  AlertTriangle,
} from 'lucide-react';
import IosLeadList, { IosPlatformSquircle } from '../components/leads/IosLeadList';
import StatusCell from '../components/leads/StatusCell';
import leadActivityService from '../services/api/leadActivityService';
import { CustomizeView, useLeadsView, type ViewChoice } from '../components/leads/leadsView';
import { LeadsMobileSkeleton, LeadsTableSkeleton, SkeletonBlock } from '../components/common/SkeletonLoader';
import { Capacitor } from '@capacitor/core';
import { firstPageHasData } from '../firstPage';
import crmService, { FIRST_LEADS_PAGE, readLeadPreferenceField } from '../services/api/crmService';
import adminService from '../services/api/adminService';
import {
  USER_ROLES,
  PLATFORMS,
  LEAD_STATUSES,
  LEAD_STATUS_LIST,
  CANONICAL_LEAD_STATUSES,
  AGE_BRACKETS,
  EDUCATION_QUALIFICATIONS,
  categoryOf,
  isStudyVisaType,
  isWorkVisaType,
  isOtherVisaType,
  LEAD_CATEGORIES,
  isLlbType,
  isMbaType,
  isMpharmType,
  isMptType,
  visaTypeLabel,
} from '../config/constants';
import {
  isAdmin as checkIsAdmin,
  filterLeadsByUserRole,
  getUserCategories,
  isSupportStaff,
} from '../utils/rbac';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { Lead, type LeadAnalytics } from '../types';
import { encryptLeadId } from '../utils/leadIdCrypto';
import { leadNo, leadNoMatches } from '../utils/leadNumber';
import { LEAD_SOURCES, leadSourceOf } from '../utils/leadSource';
import { SALUTATIONS } from '../utils/salutation';
import { toStaffList, type StaffPerson } from '../utils/staffList';
import NewLeadExtraFields, { EMPTY_EXTRA, type NewLeadExtra } from '../components/leads/NewLeadExtraFields';
import { LEAD_QUALITIES, qualityOf, QUALITY_TEXT, type LeadQuality } from '../utils/leadQuality';
import { leadListState } from '../utils/leadListState';
import { formatIndianDateTime, formatIndianDate, formatIndianTime, toISTDateKey } from '../utils/dateTimeUtils';
import { formatCurrencyDisplay, getLeadSourceLabel } from '../utils/formatUtils';
import { readFirstLeads, readSavedLeads, saveFirstLeads } from '../services/savedLeads';
import { addCallResult, buildRemarkEntry, sanitizeRemarkText } from '../utils/remarks';
import { useOwnCallStatuses } from '../services/ownCallStatuses';
import { CALL_RESULTS, lastCallResult, ownStatusValue, shownCallResult } from '../utils/callResult';
import { formResponsesFromSheetRow } from '../utils/metaLead';
import DateField from '../components/DateField';

export interface ParsedLeadPreview {
  id: number;
  externalId?: string;
  createdTime?: string;
  name: string;
  phone: string;
  email: string;
  visaType: string;
  city: string;
  qualification: string;
  age: string;
  platform: string;
  /** undefined = the spreadsheet did not say (unknown), not "paid". */
  isOrganic?: boolean;
  campaignName?: string;
  campaignId?: string;
  adSetName?: string;
  adSetId?: string;
  adName?: string;
  adId?: string;
  formName?: string;
  formId?: string;
  surveyStatus?: string;
  surveyCgpa?: string;
  leadStatus?: string;
  rawNotes?: string;
  /** Every answer column from the sheet row, as JSON (shown under "Lead Form Responses"). */
  metaFormResponses?: string;
  isDuplicate?: boolean;
  duplicateReason?: string;
  isValid: boolean;
}

interface ColumnFiltersState {
  leadId: string;
  campaignName: string;
  candidateName: string;
  mobileNumber: string;
  whatsapp: string;
  city: string;
  budget: string;
  quality: string;
  followUpDate: string;
  followUpStatus: string;
  remarks: string;
}

const DEFAULT_COLUMN_FILTERS: ColumnFiltersState = {
  leadId: '',
  campaignName: 'ALL',
  candidateName: '',
  mobileNumber: '',
  whatsapp: 'ALL',
  city: '',
  budget: 'ALL',
  quality: 'ALL',
  followUpDate: '',
  followUpStatus: 'ALL',
  remarks: '',
};

type TableColumnKey =
  | 'leadId'
  | 'leadSource'
  | 'campaignName'
  | 'candidateName'
  | 'mobileNumber'
  | 'callResult'
  | 'whatsapp'
  | 'city'
  | 'budget'
  | 'quality'
  | 'followUpDate'
  | 'followUpStatus'
  | 'currentStage'
  | 'remarks'
  | 'actions';

const TABLE_COLUMNS: Array<{ key: TableColumnKey; label: string; alignRight?: boolean }> = [
  // The number people use (lead number), never the database id
  { key: 'leadId', label: 'Lead ID' },
  { key: 'callResult', label: 'Call Status' },
  { key: 'leadSource', label: 'Lead Source' },
  { key: 'campaignName', label: 'Campaign Name' },
  { key: 'candidateName', label: 'Candidate Name' },
  { key: 'mobileNumber', label: 'Mobile Number' },
  { key: 'whatsapp', label: 'WhatsApp Number' },
  { key: 'city', label: 'City' },
  { key: 'budget', label: 'Budget / Payment' },
  { key: 'quality', label: 'Lead Quality' },
  { key: 'followUpDate', label: 'Follow-up Date' },
  { key: 'followUpStatus', label: 'Follow-up Status' },
  { key: 'currentStage', label: 'Current Stage' },
  { key: 'remarks', label: 'Remarks' },
  { key: 'actions', label: 'Actions', alignRight: true },
];

const DEFAULT_TABLE_COLUMN_WIDTHS: Record<TableColumnKey, number> = {
  leadId: 85,
  leadSource: 110,
  campaignName: 145,
  candidateName: 185,
  mobileNumber: 135,
  callResult: 135,
  whatsapp: 120,
  city: 115,
  budget: 130,
  quality: 100,
  followUpDate: 155,
  followUpStatus: 125,
  currentStage: 125,
  remarks: 180,
  actions: 175,
};

const TABLE_COL_WIDTHS_STORAGE_KEY = 'ssa_leads_table_col_widths_v1';
const MIN_COLUMN_WIDTH = 70;
const MAX_COLUMN_WIDTH = 640;

let textMeasureCtx: CanvasRenderingContext2D | null = null;
function measureTextPx(text: string, font = '500 13px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'): number {
  if (!text) return 0;
  if (typeof document === 'undefined') return text.length * 7;
  if (!textMeasureCtx) {
    const canvas = document.createElement('canvas');
    textMeasureCtx = canvas.getContext('2d');
  }
  if (!textMeasureCtx) return text.length * 7;
  textMeasureCtx.font = font;
  return textMeasureCtx.measureText(text).width;
}

interface LeadBudgetDetails {
  formattedBudget: string;
  paymentStatus: string;
  fallbackLabel: string;
}

/**
 * Resolves the formatted budget amount, payment status, or readiness label for a lead.
 */
function getLeadBudgetDetails(leadItem: Lead): LeadBudgetDetails {
  const cachedBudget = localStorage.getItem(`ssa_lead_budget_${leadItem.id}`);
  const cachedPayment = localStorage.getItem(`ssa_lead_payment_status_${leadItem.id}`);
  const rawBudget = (leadItem as any).budgetRange || (leadItem as any).clientBudget || cachedBudget;
  const formattedBudget = formatCurrencyDisplay(rawBudget);
  const paymentStatus = (readLeadPreferenceField(leadItem, 'paymentStatus') || cachedPayment || '').toUpperCase();

  if (formattedBudget || (paymentStatus && paymentStatus !== 'UNPAID')) {
    return { formattedBudget, paymentStatus, fallbackLabel: '' };
  }

  let fallbackLabel = '—';
  if (leadItem.budgetReady) {
    fallbackLabel = leadItem.budgetReady;
  } else {
    const notesLower = (leadItem.notes || '').toLowerCase();
    if (notesLower.includes('budget: no') || notesLower.includes('budget no') || notesLower.includes('budget_ready: no')) {
      fallbackLabel = 'No';
    } else if (notesLower.includes('budget: yes') || notesLower.includes('budget yes') || notesLower.includes('budget_ready: yes')) {
      fallbackLabel = 'Yes';
    } else if (leadItem.status === 'CONVERTED' || leadItem.status === 'WON' || leadItem.status === 'QUALIFIED') {
      fallbackLabel = 'Yes';
    }
  }

  return { formattedBudget: '', paymentStatus, fallbackLabel };
}

/** Hot, Warm or Cold as chosen by staff; '—' when nobody chose yet. */
const getLeadQualityText = (leadItem: Lead): string => qualityOf(leadItem) || '—';

/**
 * Computes the displayed follow-up status text for a lead.
 */
function getFollowUpStatusText(leadItem: Lead): string {
  return leadItem.followUpStatus || leadItem.leadConfirm || ((leadItem.status || 'CREATED') === 'CREATED' ? 'Pending' : 'Interested');
}

const TableTextFilterCell: React.FC<{
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  suggestions?: string[];
}> = ({ value, onChange, placeholder, ariaLabel, suggestions }) => {
  const active = value.trim().length > 0;
  const listId = React.useId();
  return (
    <th className="py-2 px-1.5 align-middle font-normal overflow-hidden border-r border-black/[0.04] last:border-r-0">
      <div className="relative w-full min-w-0">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={ariaLabel}
          list={suggestions ? listId : undefined}
          className={`h-[30px] w-full min-w-0 pl-2.5 pr-6 rounded-md text-[12px] font-normal border transition-colors bg-white ${active
              ? 'border-blue-600 text-slate-900 font-semibold shadow-2xs'
              : 'border-slate-300 hover:border-slate-400 text-slate-800 placeholder:text-slate-400 shadow-2xs'
            }`}
        />
        {suggestions && (
          <datalist id={listId}>
            {suggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        )}
        {active && (
          <button
            type="button"
            onClick={() => onChange('')}
            title={`Clear ${ariaLabel}`}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer"
          >
            <X size={12} />
          </button>
        )}
      </div>
    </th>
  );
};

const TableSelectFilterCell: React.FC<{
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  defaultValue?: string;
  ariaLabel: string;
}> = ({ value, onChange, options, defaultValue = 'ALL', ariaLabel }) => {
  const active = value !== defaultValue;
  return (
    <th className="py-2 px-1.5 align-middle font-normal overflow-hidden border-r border-black/[0.04] last:border-r-0">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={ariaLabel}
        className={`h-[30px] w-full min-w-0 pl-2 pr-6 rounded-md text-[12px] border transition-colors cursor-pointer bg-white ${active
            ? 'border-blue-600 text-slate-900 font-semibold shadow-2xs'
            : 'border-slate-300 hover:border-slate-400 text-slate-700 font-normal shadow-2xs'
          }`}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-white text-slate-800 font-normal">
            {opt.label}
          </option>
        ))}
      </select>
    </th>
  );
};

const SOURCE_OPTIONS = [
  { value: 'ALL', label: 'All' },
  ...LEAD_SOURCES.map((s) => ({ value: s as string, label: s as string })),
  { value: 'IG', label: 'Meta Ads: Instagram' },
  { value: 'FB', label: 'Meta Ads: Facebook' },
];

/** What a lead is found by in the source filter: its source, and Instagram or Facebook. */
const sourcesOf = (lead: Lead): string[] => (lead.platform === 'IG' || lead.platform === 'FB' ? [lead.platform, leadSourceOf(lead)] : [leadSourceOf(lead)]);

const TOP_FILTERS: Array<[string, string]> = [
  ['stage', 'Lead status'],
  ['callResult', 'Call status'],
  ['category', 'Category'],
  ['source', 'Source'],
  ['sort', 'Sort order'],
  ['dateRange', 'Date range'],
];

// The name and the action buttons always stay, so a row can still be recognised and opened
const FIXED_COLUMNS: TableColumnKey[] = ['candidateName', 'actions'];

/** Leaves only the choices some lead really has (plus "All" and whatever is picked now). */
function onlyAvailable<T extends { value: string }>(options: T[], available: Set<string>, picked: string): T[] {
  return options.filter((o) => o.value === 'ALL' || o.value === picked || available.has(o.value));
}

/** The next leads are asked for from a few places back; the ones already here are left out. */
const STEP_OVERLAP = 5;

function toLeadRow(l: any): Lead {
  return {
    ...l,
    customerName: l.customerName || l.customer?.fullName || l.customer?.name || l.name || '',
    phoneNumber: l.phoneNumber || l.customer?.phoneNumber || l.customer?.rawPhoneNumber || l.customer?.phone || '',
    email: l.email || l.customer?.email || '',
    city: l.city || l.location || l.customer?.location || l.customer?.city || '',
    visaType: l.visaType || l.leadPreference?.visaType || l.preference?.visaType || '',
    assignedTo: l.assignedTo || l.leadPreference?.assignedTo || l.preference?.assignedTo || '',
  };
}

/** Table columns grow together with the text sizes in ".leads-desk" (index.css). */
function useTableScale(): number {
  const read = () => (window.innerWidth >= 2200 ? 1.15 : window.innerWidth >= 1600 ? 1.05 : 1);
  const [scale, setScale] = useState(read);
  useEffect(() => {
    const onResize = () => setScale(read());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return scale;
}

export default function Leads() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user: currentUser } = useAuth();
  const { showAlert, showConfirm } = useAlert();

  const isAdmin = checkIsAdmin(currentUser);
  // Categories an admin gave this staff member (admins get all). Tabs and forms offer only these.
  const myCategories = useMemo(() => getUserCategories(currentUser), [currentUser]);
  const formCategories = myCategories.length > 0 ? myCategories : LEAD_CATEGORIES;
  // Support staff work only on leads given to them, of any category, and cannot add new ones
  const isSupport = isSupportStaff(currentUser);
  const noCategories = !isAdmin && !isSupport && myCategories.length === 0;
  const programTabs = useMemo<Array<[string, string]>>(
    () => [
      ['ALL', 'All Leads'],
      ...myCategories
        .filter((c) => !isAdmin || c.type !== 'DOMESTIC_COLLEGE_ADMISSION')
        .map((c): [string, string] => [c.type, c.label]),
    ],
    [myCategories, isAdmin]
  );

  const [rawLeads, setRawLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef<boolean>(false);

  // Filters & Search: Default visaTypeFilter according to role
  const [searchTerm, setSearchTerm] = useState<string>(searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get('status') || 'ALL');
  const [platformFilter, setPlatformFilter] = useState<string>('ALL');
  const [callResultFilter, setCallResultFilter] = useState<string>(searchParams.get('call') || 'ALL');
  const [visaTypeFilter, setVisaTypeFilter] = useState<string>(() => {
    const queryParam = searchParams.get('visaType');
    return queryParam && (isAdmin || programTabs.some(([v]) => v === queryParam)) ? queryParam : 'ALL';
  });
  const [sortBy, setSortBy] = useState<'NEWEST' | 'OLDEST' | 'NAME'>('NEWEST');
  // Leads that came in between two days, both included (admins only). One side may stay empty.
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const dateRangeOn = isAdmin && Boolean(dateFrom || dateTo);
  const clearDateRange = () => {
    setDateFrom('');
    setDateTo('');
  };

  // Pure Meta-style Mobile CRM states
  const [mobileVisibleCount, setMobileVisibleCount] = useState<number>(10);
  const mobileSentinelRef = useRef<HTMLDivElement | null>(null);
  const [showMobileFilterDrawer, setShowMobileFilterDrawer] = useState<boolean>(false);
  const [mobileToast, setMobileToast] = useState<string | null>(null);
  const mobileToastTimerRef = useRef<any>(null);

  const showMobileToast = (msg: string) => {
    setMobileToast(msg);
    if (mobileToastTimerRef.current) clearTimeout(mobileToastTimerRef.current);
    mobileToastTimerRef.current = setTimeout(() => {
      setMobileToast(null);
    }, 1500);
  };

  useEffect(() => {
    setMobileVisibleCount(10);
  }, [searchTerm, statusFilter, platformFilter, visaTypeFilter, dateFrom, dateTo]);

  const formatMobileStatus = (status?: string) => {
    const s = (status || 'CREATED').toUpperCase();
    if (s === 'NEW_LEAD' || s === 'CREATED') return 'New Lead';
    if (s === 'CONTACTED') return 'Contacted';
    if (s === 'QUALIFIED') return 'Qualified';
    if (s === 'COUNSELLING_COMPLETED') return 'Counselling Completed';
    if (s === 'PROPOSAL_SENT') return 'Documents Received';
    if (s === 'NEGOTIATION') return 'Application Started';
    if (s === 'CONVERTED') return 'Admission Confirmed';
    if (s === 'WON') return 'Visa Success';
    if (s === 'LOST') return 'Lost';
    return s;
  };

  const formatMobileDateTime = (d?: string | Date) => {
    if (!d) return 'Recently';
    try {
      const dt = new Date(d);
      if (isNaN(dt.getTime())) return String(d);
      const day = dt.getDate();
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const month = months[dt.getMonth()];
      let hours = dt.getHours();
      const minutes = dt.getMinutes();
      const ampm = hours >= 12 ? 'pm' : 'am';
      hours = hours % 12;
      hours = hours ? hours : 12;
      const strMinutes = minutes < 10 ? '0' + minutes : minutes;
      return day + ' ' + month + ', ' + hours + ':' + strMinutes + ' ' + ampm;
    } catch (e) {
      return 'Recently';
    }
  };

  // A category taken away from this user must not stay selected
  useEffect(() => {
    if (!isAdmin && visaTypeFilter !== 'ALL' && !programTabs.some(([v]) => v === visaTypeFilter)) {
      setVisaTypeFilter('ALL');
    }
  }, [isAdmin, visaTypeFilter, programTabs]);

  // Pagination for 1000s of data records
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);

  // Apple HIG View Mode: Inset Grouped List vs Table Grid (Default: table on desktop, list on mobile)
  const [viewMode, setViewMode] = useState<'list' | 'table'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('ssa_leads_view_mode_v2');
      if (saved === 'list' || saved === 'table') {
        return saved;
      }
      return window.innerWidth < 768 ? 'list' : 'table';
    }
    return 'table';
  });

  // Mobile secondary filters toggle (Desks, Sources, Sort)
  const [showMobileFilters, setShowMobileFilters] = useState<boolean>(false);

  // Active secondary filters count for badge
  const activeSecondaryFilterCount = useMemo(() => {
    let count = 0;
    if (visaTypeFilter !== 'ALL') count++;
    if (platformFilter !== 'ALL') count++;
    if (sortBy !== 'NEWEST') count++;
    return count;
  }, [visaTypeFilter, platformFilter, sortBy]);

  // Column-wise Table Filters
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>(DEFAULT_COLUMN_FILTERS);
  const [leadsView, setLeadsView] = useLeadsView(((currentUser as any)?.login || '').toLowerCase());
  const showColumnFilters = leadsView.columnFilterRow;
  const ownStatuses = useOwnCallStatuses(((currentUser as any)?.login || '').toLowerCase());

  const updateColumnFilter = useCallback(
    <K extends keyof ColumnFiltersState>(key: K, value: ColumnFiltersState[K]) => {
      setColumnFilters((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const isColumnShown = (key: TableColumnKey) => FIXED_COLUMNS.includes(key) || !leadsView.hiddenColumns.includes(key);
  const visibleColumns = TABLE_COLUMNS.filter((c) => isColumnShown(c.key));
  const columnFilterShown = (key: TableColumnKey) => viewMode === 'table' && showColumnFilters && isColumnShown(key);

  // With one category, "All Leads" and that category are the same list, so the buttons are left out,
  // unless a lead from another category is assigned to this person
  const categoryUseful = useMemo(
    () =>
      programTabs.length > 2 ||
      visaTypeFilter !== 'ALL' ||
      (programTabs.length === 2 && filterLeadsByUserRole(rawLeads, currentUser).some((l) => categoryOf(l.visaType)?.type !== programTabs[1][0])),
    [programTabs, visaTypeFilter, rawLeads, currentUser]
  );

  // A hidden filter comes back while it is in use (for example opened from a dashboard link),
  // so the list is never cut down without the user seeing why.
  const isFilterShown = (key: string): boolean => {
    if (key === 'category' && !categoryUseful) return false;
    if (key === 'dateRange' && !isAdmin) return false;
    if (!leadsView.hiddenFilters.includes(key)) return true;
    if (key === 'stage') return statusFilter !== 'ALL' && !columnFilterShown('currentStage');
    if (key === 'callResult') return callResultFilter !== 'ALL' && !columnFilterShown('callResult');
    if (key === 'source') return platformFilter !== 'ALL' && !columnFilterShown('leadSource');
    if (key === 'category') return visaTypeFilter !== 'ALL';
    if (key === 'dateRange') return dateRangeOn;
    return false;
  };

  // Lead status is the main choice and call status narrows it down. A new lead status starts with all
  // call statuses again, so the number on a button is always the number of leads shown after pressing it
  const pickStage = (value: string) => {
    setStatusFilter(value);
    setCallResultFilter('ALL');
  };

  const toggleFilter = (key: string) => {
    const hide = !leadsView.hiddenFilters.includes(key);
    if (hide) {
      if (key === 'callResult') setCallResultFilter('ALL');
      if (key === 'stage') setStatusFilter('ALL');
      if (key === 'category') setVisaTypeFilter('ALL');
      if (key === 'source') setPlatformFilter('ALL');
      if (key === 'sort') setSortBy('NEWEST');
      if (key === 'dateRange') clearDateRange();
    }
    setLeadsView({
      ...leadsView,
      hiddenFilters: hide ? [...leadsView.hiddenFilters, key] : leadsView.hiddenFilters.filter((k) => k !== key),
    });
  };

  const toggleColumn = (key: TableColumnKey) => {
    const hide = !leadsView.hiddenColumns.includes(key);
    if (hide) {
      if (key === 'leadSource') setPlatformFilter('ALL');
      else if (key === 'currentStage') setStatusFilter('ALL');
      else if (key === 'callResult') setCallResultFilter('ALL');
      else if (key in DEFAULT_COLUMN_FILTERS) {
        const k = key as keyof ColumnFiltersState;
        updateColumnFilter(k, DEFAULT_COLUMN_FILTERS[k]);
      }
    }
    setLeadsView({
      ...leadsView,
      hiddenColumns: hide ? [...leadsView.hiddenColumns, key] : leadsView.hiddenColumns.filter((k) => k !== key),
    });
  };

  const toggleColumnFilterRow = () => {
    if (showColumnFilters) setColumnFilters(DEFAULT_COLUMN_FILTERS);
    setLeadsView({ ...leadsView, columnFilterRow: !showColumnFilters });
  };

  const topFilterChoices: ViewChoice[] = TOP_FILTERS.filter(
    ([key]) => (key !== 'category' || categoryUseful) && (key !== 'dateRange' || isAdmin)
  ).map(([key, label]) => ({
    key,
    label,
    on: !leadsView.hiddenFilters.includes(key),
    onToggle: () => toggleFilter(key),
  }));
  const filterChoices: ViewChoice[] =
    viewMode === 'table'
      ? [
          ...topFilterChoices,
          { key: 'columnFilterRow', label: 'Filter boxes in the table', on: showColumnFilters, onToggle: toggleColumnFilterRow },
        ]
      : topFilterChoices;
  const columnChoices: ViewChoice[] =
    viewMode === 'table'
      ? TABLE_COLUMNS.filter((c) => !FIXED_COLUMNS.includes(c.key)).map((c) => ({
          key: c.key,
          label: c.label,
          on: isColumnShown(c.key),
          onToggle: () => toggleColumn(c.key),
        }))
      : [];

  // Mobile accordion card expansion tracking (Zero horizontal scroll on mobile)
  const [expandedLeadIds, setExpandedLeadIds] = useState<Set<number>>(new Set());

  const toggleLeadExpand = useCallback((leadId: number) => {
    setExpandedLeadIds((prev) => {
      const next = new Set(prev);
      if (next.has(leadId)) {
        next.delete(leadId);
      } else {
        next.add(leadId);
      }
      return next;
    });
  }, []);

  // Excel-like Adjustable Column Widths (persisted in localStorage)
  const tableRef = useRef<HTMLTableElement | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);
  const [resizingCol, setResizingCol] = useState<TableColumnKey | null>(null);
  const [columnWidths, setColumnWidths] = useState<Record<TableColumnKey, number>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(TABLE_COL_WIDTHS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<Record<TableColumnKey, unknown>>;
          const merged = { ...DEFAULT_TABLE_COLUMN_WIDTHS };
          (Object.keys(DEFAULT_TABLE_COLUMN_WIDTHS) as TableColumnKey[]).forEach((k) => {
            const val = Number(parsed[k]);
            if (Number.isFinite(val) && val >= MIN_COLUMN_WIDTH && val <= MAX_COLUMN_WIDTH) {
              merged[k] = Math.round(val);
            }
          });
          return merged;
        }
      } catch {
        // Ignore malformed saved widths
      }
    }
    return { ...DEFAULT_TABLE_COLUMN_WIDTHS };
  });

  useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
    };
  }, []);

  const tableScale = useTableScale();

  const persistColumnWidths = useCallback((widths: Record<TableColumnKey, number>) => {
    try {
      localStorage.setItem(TABLE_COL_WIDTHS_STORAGE_KEY, JSON.stringify(widths));
    } catch {
      // ignore storage errors
    }
  }, []);

  const totalTableWidth = visibleColumns.reduce((sum, c) => sum + Math.round(columnWidths[c.key] * tableScale), 0);

  const hasCustomColumnWidths = useMemo(
    () =>
      (Object.keys(DEFAULT_TABLE_COLUMN_WIDTHS) as TableColumnKey[]).some(
        (k) => columnWidths[k] !== DEFAULT_TABLE_COLUMN_WIDTHS[k]
      ),
    [columnWidths]
  );

  const resetColumnWidths = useCallback(() => {
    const defaults = { ...DEFAULT_TABLE_COLUMN_WIDTHS };
    setColumnWidths(defaults);
    try {
      localStorage.removeItem(TABLE_COL_WIDTHS_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleStartColumnResize = useCallback(
    (colKey: TableColumnKey, e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      resizeCleanupRef.current?.();

      const startX = e.clientX;
      const startWidth = columnWidths[colKey] ?? DEFAULT_TABLE_COLUMN_WIDTHS[colKey];
      const minWidth = colKey === 'actions' ? 110 : MIN_COLUMN_WIDTH;
      let latestWidth = startWidth;

      setResizingCol(colKey);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const handlePointerMove = (moveEvent: PointerEvent) => {
        const deltaX = (moveEvent.clientX - startX) / tableScale;
        const nextWidth = Math.round(
          Math.max(minWidth, Math.min(MAX_COLUMN_WIDTH, startWidth + deltaX))
        );
        latestWidth = nextWidth;
        setColumnWidths((prev) =>
          prev[colKey] === nextWidth ? prev : { ...prev, [colKey]: nextWidth }
        );
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        setResizingCol(null);
        resizeCleanupRef.current = null;
      };

      const handlePointerUp = () => {
        cleanup();
        if (latestWidth !== startWidth) {
          persistColumnWidths({ ...columnWidths, [colKey]: latestWidth });
        }
      };

      resizeCleanupRef.current = cleanup;
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerUp);
    },
    [columnWidths, persistColumnWidths, tableScale]
  );

  const handleAutoFitColumn = useCallback(
    (colKey: TableColumnKey) => {
      let targetWidth = DEFAULT_TABLE_COLUMN_WIDTHS.actions;

      if (colKey !== 'actions') {
        const headerDef = TABLE_COLUMNS.find((c) => c.key === colKey);
        let maxTextPx = measureTextPx(headerDef?.label || '');

        const tableEl = tableRef.current;
        if (tableEl) {
          const cells = tableEl.querySelectorAll<HTMLElement>(`tbody td[data-col="${colKey}"]`);
          cells.forEach((cell) => {
            const lines = (cell.innerText || cell.textContent || '')
              .split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean);
            lines.forEach((line) => {
              const px = measureTextPx(line);
              if (px > maxTextPx) maxTextPx = px;
            });
          });
        }

        targetWidth = Math.round(
          Math.max(MIN_COLUMN_WIDTH, Math.min(MAX_COLUMN_WIDTH, maxTextPx + 36))
        );
      }

      const next = { ...columnWidths, [colKey]: targetWidth };
      setColumnWidths(next);
      persistColumnWidths(next);
    },
    [columnWidths, persistColumnWidths]
  );

  // Slide-over Drawer Dossier & Modals
  const [dossierLead, setDossierLead] = useState<Lead | null>(null);
  const [statusModalLead, setStatusModalLead] = useState<Lead | null>(null);
  const [statusForm, setStatusForm] = useState<{ status: string; notes: string }>({
    status: 'CONTACTED',
    notes: '',
  });
  const [showAddModal, setShowAddModal] = useState<boolean>(
    !isSupport && (searchParams.get('action') === 'create' || searchParams.get('action') === 'import')
  );
  const [modalTab, setModalTab] = useState<'manual' | 'excel'>(
    searchParams.get('action') === 'import' ? 'excel' : 'manual'
  );
  const [importFile, setImportFile] = useState<File | null>(null);
  const [previewRows, setPreviewRows] = useState<ParsedLeadPreview[]>([]);
  const [importLoading, setImportLoading] = useState<boolean>(false);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number }>({ current: 0, total: 0 });
  const [importError, setImportError] = useState<string | null>(null);
  const [excelDefaultVisaType, setExcelDefaultVisaType] = useState<string>('AUTO');
  const [importMethod, setImportMethod] = useState<'direct' | 'server'>('direct');
  const [skipDuplicates, setSkipDuplicates] = useState<boolean>(true);

  const duplicateStats = useMemo(() => {
    const duplicates = previewRows.filter((r) => r.isDuplicate);
    return {
      duplicateCount: duplicates.length,
      newCount: previewRows.length - duplicates.length,
      hasDuplicates: duplicates.length > 0,
      allDuplicates: previewRows.length > 0 && duplicates.length === previewRows.length,
    };
  }, [previewRows]);

  useEffect(() => {
    const idParam = searchParams.get('id');
    if (idParam) {
      navigate(`/leads/${encryptLeadId(idParam)}`, { replace: true });
      return;
    }
    const searchParam = searchParams.get('search');
    if (searchParam !== null) {
      setSearchTerm(searchParam);
    }
  }, [searchParams, navigate]);

  // Available staff for admin inline assignment (loaded dynamically from database)
  const [availableStaff, setAvailableStaff] = useState<Array<{ login: string; name?: string }>>([]);
  const [responsibleChoices, setResponsibleChoices] = useState<StaffPerson[]>([]);
  const [assigningLeadId, setAssigningLeadId] = useState<number | string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    adminService
      .getUsers(0, 100)
      .then((users) => {
        setResponsibleChoices(toStaffList(users));
        const list = Array.isArray(users) ? users : (users as any)?.content || [];
        if (Array.isArray(list)) {
          setAvailableStaff(
            list.map((u) => ({
              login: u.login,
              name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.login,
            }))
          );
        }
      })
      .catch(() => {
        setAvailableStaff([]);
      });
  }, [isAdmin]);

  const handleAssignStaff = async (leadId: number | string, assignedTo: string) => {
    setAssigningLeadId(leadId);
    try {
      await crmService.assignLead(leadId, assignedTo);
      setRawLeads((prev) =>
        prev.map((l) => (l.id === leadId ? { ...l, assignedTo } : l))
      );
      if (dossierLead && dossierLead.id === leadId) {
        setDossierLead((prev) => (prev ? { ...prev, assignedTo } : null));
      }
    } catch (err: any) {
      showAlert({ title: 'App', message: `Staff assignment failed: ${err?.message || 'Server error'}` });
    } finally {
      setAssigningLeadId(null);
    }
  };

  const defaultVisaType: string = myCategories[0]?.type || 'WORK_VISA';

  const [newLeadExtra, setNewLeadExtra] = useState<NewLeadExtra>(EMPTY_EXTRA);
  const [newLeadForm, setNewLeadForm] = useState<{
    salutation: string;
    customerName: string;
    phoneNumber: string;
    email: string;
    visaType: string;
    source: string;
  }>({
    salutation: '',
    customerName: '',
    phoneNumber: '',
    email: '',
    source: '',
    visaType: defaultVisaType,
  });

  // Real-time Duplicate Lead Detection for Candidate Intake
  const duplicateCandidate = useMemo(() => {
    const rawPhone = (newLeadForm.phoneNumber || '').replace(/\D/g, '');
    const rawEmail = (newLeadForm.email || '').trim().toLowerCase();
    if (rawPhone.length < 7 && !rawEmail) return null;

    return rawLeads.find((l) => {
      const lPhone = (l.phoneNumber || l.phone || (l as any).mobile || '').replace(/\D/g, '');
      const lEmail = (l.email || '').trim().toLowerCase();
      const phoneMatch =
        rawPhone.length >= 7 &&
        lPhone.length >= 7 &&
        (lPhone.endsWith(rawPhone.slice(-10)) || rawPhone.endsWith(lPhone.slice(-10)));
      const emailMatch = Boolean(rawEmail && lEmail && lEmail === rawEmail);
      return phoneMatch || emailMatch;
    });
  }, [newLeadForm.phoneNumber, newLeadForm.email, rawLeads]);

  const [submitting, setSubmitting] = useState<boolean>(false);

  // ── Android app on a phone: the list loads step by step while scrolling ──
  // Search, filters and sorting must look at every lead, so the rest is downloaded only when one is used.
  const [phoneApp, setPhoneApp] = useState<boolean>(() => Capacitor.isNativePlatform() && window.innerWidth < 768);
  useEffect(() => {
    if (!phoneApp) return;
    const onResize = () => window.innerWidth >= 768 && setPhoneApp(false);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [phoneApp]);
  const [allLoaded, setAllLoaded] = useState<boolean>(!phoneApp);
  const [serverCounts, setServerCounts] = useState<LeadAnalytics | null>(null);
  const [stepFailed, setStepFailed] = useState<boolean>(false);
  const needsAll =
    !phoneApp ||
    searchTerm.trim() !== '' ||
    statusFilter !== 'ALL' ||
    platformFilter !== 'ALL' ||
    callResultFilter !== 'ALL' ||
    visaTypeFilter !== 'ALL' ||
    sortBy !== 'NEWEST' ||
    dateRangeOn ||
    showMobileFilterDrawer ||
    showAddModal ||
    Boolean(searchParams.get('id')) ||
    Boolean((location.state as { searchName?: string } | null)?.searchName) ||
    (Object.keys(DEFAULT_COLUMN_FILTERS) as Array<keyof ColumnFiltersState>).some((k) => columnFilters[k] !== DEFAULT_COLUMN_FILTERS[k]);
  const needsAllRef = useRef(needsAll);
  needsAllRef.current = needsAll;
  const visibleRef = useRef(0);
  visibleRef.current = mobileVisibleCount;
  const loadedRef = useRef(0); // how many leads the server has sent, in its order
  const loadRunRef = useRef(0); // a newer load makes the answer of an older one worthless
  const loadingAllRef = useRef(false);
  const loadingStepRef = useRef(false);

  const fetchFirstStep = useCallback(async () => {
    const run = ++loadRunRef.current;
    loadingStepRef.current = true;
    loadingAllRef.current = false;
    setLoading(true);
    setError(null);
    setStepFailed(false);
    // After a change, the part that is on the screen is read again
    const size = Math.max(FIRST_LEADS_PAGE, Math.min(visibleRef.current + 10, 200));
    let arrived = false;
    readFirstLeads().then((saved) => {
      if (saved.length && !arrived && run === loadRunRef.current) setRawLeads((now) => (now.length ? now : saved.map(toLeadRow)));
    });
    crmService
      .getLeadAnalytics()
      .then((counts) => counts && setServerCounts(counts))
      .catch(() => {});
    try {
      const leads = await crmService.getLeadsStep(0, size);
      arrived = true;
      if (run !== loadRunRef.current) return;
      saveFirstLeads(leads);
      loadedRef.current = leads.length;
      setRawLeads(leads.map(toLeadRow));
      setAllLoaded(leads.length < size);
    } catch (err: any) {
      if (run === loadRunRef.current) setError(err?.message || 'Failed to load candidate leads');
    } finally {
      if (run === loadRunRef.current) {
        loadingStepRef.current = false;
        setLoading(false);
      }
      firstPageHasData();
    }
  }, []);

  const fetchNextStep = useCallback(async () => {
    if (loadingStepRef.current || loadingAllRef.current || loadedRef.current === 0) return;
    const run = loadRunRef.current;
    loadingStepRef.current = true;
    setStepFailed(false);
    try {
      // Starts a few leads back: when somebody deletes a lead, the ones after it move up and would be missed
      const from = Math.max(0, loadedRef.current - STEP_OVERLAP);
      const size = FIRST_LEADS_PAGE + STEP_OVERLAP;
      const leads = await crmService.getLeadsStep(from, size);
      if (run !== loadRunRef.current) return;
      loadedRef.current = from + leads.length;
      setRawLeads((now) => {
        const have = new Set(now.map((l) => String(l.id)));
        return [...now, ...leads.filter((l) => !have.has(String(l.id))).map(toLeadRow)];
      });
      if (leads.length < size) setAllLoaded(true);
    } catch {
      if (run === loadRunRef.current) setStepFailed(true);
    } finally {
      if (run === loadRunRef.current) loadingStepRef.current = false;
    }
  }, []);

  const fetchLeads = useCallback(async (typeParam?: string) => {
    if (!needsAllRef.current) return fetchFirstStep();
    const run = ++loadRunRef.current;
    loadingStepRef.current = false;
    loadingAllRef.current = true;
    setLoading(true);
    setError(null);
    let downloaded = false;
    // Until the new list is here, show the last one instead of an empty page
    readSavedLeads().then((saved) => {
      if (saved && !downloaded && run === loadRunRef.current) setRawLeads((now) => (now.length ? now : saved.leads.map(toLeadRow)));
    });
    try {
      const activeParam = phoneApp ? 'ALL' : typeof typeParam === 'string' ? typeParam : visaTypeFilter;
      const data = await crmService.getDetailedLeads(
        activeParam && activeParam !== 'ALL' ? activeParam : undefined,
        // The first page shows at once; the rest is added when it arrives
        (firstPage) => {
          if (run !== loadRunRef.current) return;
          setRawLeads((now) => (now.length > firstPage.length ? now : firstPage.map(toLeadRow)));
          setLoading(false);
          firstPageHasData();
        }
      );
      const list = Array.isArray(data) ? data : (data as any)?.content || [];
      downloaded = true;
      if (run !== loadRunRef.current) return;
      loadedRef.current = list.length;
      setRawLeads(list.map(toLeadRow));
      // The list of one program only is not the whole list
      if (!activeParam || activeParam === 'ALL') setAllLoaded(true);
    } catch (err: any) {
      downloaded = true;
      if (run === loadRunRef.current) setError(err?.message || 'Failed to load candidate leads');
    } finally {
      if (run === loadRunRef.current) {
        loadingAllRef.current = false;
        setLoading(false);
      }
    }
  }, [visaTypeFilter, fetchFirstStep, phoneApp]);

  const handleVisaTabChange = (vt: string) => {
    setVisaTypeFilter(vt);
    fetchLeads(vt);
  };

  useEffect(() => {
    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true;
      fetchLeads();
    }

    const handleUpdate = () => fetchLeads();
    window.addEventListener('crm-data-updated', handleUpdate);
    window.addEventListener('app:pull-to-refresh', handleUpdate);
    return () => {
      window.removeEventListener('crm-data-updated', handleUpdate);
      window.removeEventListener('app:pull-to-refresh', handleUpdate);
    };
  }, [fetchLeads]);

  // A search or filter was started on the phone: now every lead is needed
  useEffect(() => {
    if (needsAll && !allLoaded && !loadingAllRef.current) fetchLeads('ALL');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsAll, allLoaded]);

  // Handle URL query lead inspect
  useEffect(() => {
    const idParam = searchParams.get('id');
    if (idParam && rawLeads.length > 0) {
      const found = rawLeads.find((l) => String(l.id) === idParam);
      if (found) setDossierLead(found);
    }
  }, [searchParams, rawLeads]);

  // 1. Role Scoping: Ensure user only accesses leads within their role permissions
  const roleScopedLeads = useMemo(() => {
    return filterLeadsByUserRole(rawLeads, currentUser);
  }, [rawLeads, currentUser]);

  // Auto-open lead profile page when navigated from a single-lead notification without numeric ID
  const handledNotifSearchRef = useRef<string | null>(null);
  useEffect(() => {
    const navState = (location.state as { fromNotification?: boolean; searchName?: string } | null) || null;
    const targetName = navState?.fromNotification ? navState.searchName?.trim() : undefined;
    if (!targetName || roleScopedLeads.length === 0) return;
    if (handledNotifSearchRef.current === `${location.key}:${targetName}`) return;

    const lower = targetName.toLowerCase();
    const getName = (l: Lead) => (l.customerName || l.fullName || '').trim().toLowerCase();
    const match =
      roleScopedLeads.find((l) => getName(l) === lower) ||
      roleScopedLeads.find((l) => getName(l).startsWith(lower)) ||
      roleScopedLeads.find((l) => getName(l).includes(lower));

    handledNotifSearchRef.current = `${location.key}:${targetName}`;
    if (match?.id) {
      navigate(`/leads/${encryptLeadId(match.id)}`, { replace: true });
    }
  }, [location.key, location.state, roleScopedLeads, navigate]);

  // Date range first, so every count on the page is for the chosen days
  const dateScopedLeads = useMemo(() => {
    if (!dateRangeOn) return roleScopedLeads;
    const [from, to] = dateFrom && dateTo && dateFrom > dateTo ? [dateTo, dateFrom] : [dateFrom, dateTo];
    return roleScopedLeads.filter((lead) => {
      const day = toISTDateKey(lead.createdTime || lead.createdAt);
      return day !== '' && (!from || day >= from) && (!to || day <= to);
    });
  }, [roleScopedLeads, dateRangeOn, dateFrom, dateTo]);

  // 2. Desk & Platform Scoping: Used for Status Tabs counts and preserving counselor-assigned candidates
  const deskAndPlatformScopedLeads = useMemo(() => {
    return dateScopedLeads.filter((lead) => {
      if (visaTypeFilter === 'OTHER_VISA') {
        if (!isOtherVisaType(lead.visaType)) return false;
      } else if (visaTypeFilter !== 'ALL' && categoryOf(lead.visaType)?.type !== visaTypeFilter) {
        return false;
      }

      // Platform filter
      if (platformFilter !== 'ALL') {
        if (!sourcesOf(lead).includes(platformFilter)) return false;
      }

      return true;
    });
  }, [dateScopedLeads, visaTypeFilter, platformFilter]);

  const mobileStages = useMemo(() => {
    return [
      { label: 'New Lead', value: 'CREATED', count: deskAndPlatformScopedLeads.filter(l => (l.status || 'CREATED') === 'CREATED' || l.status === 'NEW' || l.status === 'NEW_LEAD').length },
      { label: 'Contacted', value: 'CONTACTED', count: deskAndPlatformScopedLeads.filter(l => l.status === 'CONTACTED').length },
      { label: 'Qualified', value: 'QUALIFIED', count: deskAndPlatformScopedLeads.filter(l => l.status === 'QUALIFIED').length },
      { label: 'Counselling Completed', value: 'COUNSELLING_COMPLETED', count: deskAndPlatformScopedLeads.filter(l => l.status === 'COUNSELLING_COMPLETED').length },
      { label: 'Documents Received', value: 'PROPOSAL_SENT', count: deskAndPlatformScopedLeads.filter(l => l.status === 'PROPOSAL_SENT').length },
      { label: 'Application Started', value: 'NEGOTIATION', count: deskAndPlatformScopedLeads.filter(l => l.status === 'NEGOTIATION').length },
      { label: 'Admission Confirmed', value: 'CONVERTED', count: deskAndPlatformScopedLeads.filter(l => l.status === 'CONVERTED').length },
      { label: 'Visa Success', value: 'WON', count: deskAndPlatformScopedLeads.filter(l => l.status === 'WON').length },
      { label: 'Lost', value: 'LOST', count: deskAndPlatformScopedLeads.filter(l => l.status === 'LOST').length },
    ];
  }, [deskAndPlatformScopedLeads]);

  // While the phone has only a part of the list, the numbers on the buttons come from the server
  const partOnly = phoneApp && !allLoaded;
  const countsFromServer = partOnly && visaTypeFilter === 'ALL' && platformFilter === 'ALL' && !dateRangeOn;
  const phoneTotal: number | string = countsFromServer ? serverCounts?.totalLeads ?? '…' : deskAndPlatformScopedLeads.length;
  const phoneStages = useMemo(() => {
    if (!countsFromServer || !serverCounts) return mobileStages;
    const by = serverCounts.leadsByStatus || {};
    return mobileStages.map((s) => ({
      ...s,
      count: s.value === 'CREATED' ? (by.CREATED || 0) + (by.NEW || 0) + (by.NEW_LEAD || 0) : by[s.value] || 0,
    }));
  }, [countsFromServer, serverCounts, mobileStages]);
  const phoneProgramCount = (value: string): number | string => {
    if (!countsFromServer) return value === 'ALL' ? dateScopedLeads.length : dateScopedLeads.filter((l) => categoryOf(l.visaType)?.type === value).length;
    if (!serverCounts) return '…';
    if (value === 'ALL') return serverCounts.totalLeads ?? '…';
    return Object.entries(serverCounts.leadsByVisaType || {}).reduce((sum, [type, n]) => (categoryOf(type)?.type === value ? sum + Number(n) : sum), 0);
  };

  // Cache resolved budget/payment metadata once per scoped lead list so typing in column filters stays instant
  const budgetMetaByLeadId = useMemo(() => {
    const map = new Map<string | number, LeadBudgetDetails>();
    dateScopedLeads.forEach((lead) => {
      map.set(lead.id, getLeadBudgetDetails(lead));
    });
    return map;
  }, [dateScopedLeads]);

  // Dynamic dropdown option lists derived from active desk/platform scope
  const { campaignFilterOptions, budgetFilterOptions, followUpStatusFilterOptions } = useMemo(() => {
    const campaigns = new Set<string>();
    let hasEmptyCampaign = false;
    let hasOrganic = false;
    const budgetAmounts = new Set<string>();
    const budgetKinds = new Set<string>();
    const followUpStatuses = new Set<string>();

    deskAndPlatformScopedLeads.forEach((lead) => {
      const camp = (lead.campaignName || '').trim();
      if (camp) campaigns.add(camp);
      else if (lead.isOrganic === true) hasOrganic = true;
      else hasEmptyCampaign = true;

      const meta = budgetMetaByLeadId.get(lead.id) ?? getLeadBudgetDetails(lead);
      if (meta.formattedBudget) budgetAmounts.add(meta.formattedBudget);
      const word = meta.fallbackLabel.trim().toLowerCase();
      const paid = meta.paymentStatus === 'PAID' || meta.paymentStatus === 'PARTIAL';
      if (paid) budgetKinds.add(meta.paymentStatus as string);
      if (word === 'yes') budgetKinds.add('YES');
      if (word === 'no') budgetKinds.add('NO');
      if (meta.formattedBudget || paid || word === 'yes') budgetKinds.add('HAS_VALUE');
      else if (meta.fallbackLabel === '—') budgetKinds.add('NONE');

      followUpStatuses.add(getFollowUpStatusText(lead));
    });

    const sortedCampaigns = Array.from(campaigns).sort((a, b) => a.localeCompare(b));
    if (
      columnFilters.campaignName !== 'ALL' &&
      columnFilters.campaignName !== '__NONE__' &&
      columnFilters.campaignName !== '__ORGANIC__' &&
      !campaigns.has(columnFilters.campaignName)
    ) {
      sortedCampaigns.unshift(columnFilters.campaignName);
    }

    const campaignOpts: Array<{ value: string; label: string }> = [
      { value: 'ALL', label: 'All' },
      ...sortedCampaigns.map((c) => ({ value: c, label: c })),
      ...(hasOrganic ? [{ value: '__ORGANIC__', label: 'Organic' }] : []),
      ...(hasEmptyCampaign ? [{ value: '__NONE__', label: 'No campaign recorded' }] : []),
    ];

    const sortedAmounts = Array.from(budgetAmounts).sort((a, b) => a.localeCompare(b));
    const budgetOpts: Array<{ value: string; label: string }> = [
      ...onlyAvailable(
        [
          { value: 'ALL', label: 'All' },
          { value: 'HAS_VALUE', label: 'Has Budget / Yes' },
          { value: 'PAID', label: 'Paid' },
          { value: 'PARTIAL', label: 'Partial' },
          { value: 'YES', label: 'Yes' },
          { value: 'NO', label: 'No' },
          { value: 'NONE', label: 'Not Set (—)' },
        ],
        budgetKinds,
        columnFilters.budget
      ),
      ...sortedAmounts.map((amt) => ({ value: `AMT:${amt}`, label: amt })),
    ];

    const sortedFollowUps = Array.from(followUpStatuses).sort((a, b) => a.localeCompare(b));
    if (
      columnFilters.followUpStatus !== 'ALL' &&
      !followUpStatuses.has(columnFilters.followUpStatus)
    ) {
      sortedFollowUps.unshift(columnFilters.followUpStatus);
    }
    const followUpOpts: Array<{ value: string; label: string }> = [
      { value: 'ALL', label: 'All' },
      ...sortedFollowUps.map((st) => ({ value: st, label: st })),
    ];

    return {
      campaignFilterOptions: campaignOpts,
      budgetFilterOptions: budgetOpts,
      followUpStatusFilterOptions: followUpOpts,
    };
  }, [deskAndPlatformScopedLeads, budgetMetaByLeadId, columnFilters.campaignName, columnFilters.budget, columnFilters.followUpStatus]);

  // The other dropdowns also offer only what the leads in this category really have
  const { stageOptions, statusChips, qualityOptions, whatsappOptions, cityOptions } = useMemo(() => {
    const stages = new Set<string>();
    const calls = new Map<string, number>();
    const qualities = new Set<string>();
    const whatsapp = new Set<string>();
    const cities = new Map<string, string>();
    deskAndPlatformScopedLeads.forEach((lead) => {
      const st = lead.status || 'CREATED';
      stages.add(st === 'NEW' || st === 'NEW_LEAD' ? 'CREATED' : st);
      // Call statuses are counted inside the chosen lead status
      if (statusFilter === 'ALL' || st === statusFilter) {
        const call = lastCallResult(lead)?.value || 'NONE';
        calls.set(call, (calls.get(call) || 0) + 1);
      }
      const q = getLeadQualityText(lead);
      qualities.add(q === '—' ? 'NONE' : q);
      whatsapp.add(lead.phoneNumber && String(lead.phoneNumber).trim() ? 'YES' : 'NO');
      const city = (lead.city || lead.location || '').trim();
      if (city && !cities.has(city.toLowerCase())) cities.set(city.toLowerCase(), city);
    });

    return {
      stageOptions: onlyAvailable(LEAD_STATUS_LIST, stages, statusFilter),
      // Interested, Not interested and RNR are always offered; the rest only when some lead has them
      statusChips: [
        ...CALL_RESULTS.filter((r) => r.main || calls.has(r.value) || callResultFilter === r.value).map((r) => ({
          value: r.value,
          label: r.label,
          count: calls.get(r.value) || 0,
        })),
        // Statuses this person added are a filter for them only
        ...ownStatuses.map((label) => ({
          value: ownStatusValue(label),
          label,
          count: calls.get(ownStatusValue(label)) || 0,
        })),
        ...(calls.has('NONE') || callResultFilter === 'NONE'
          ? [{ value: 'NONE', label: 'Not set', count: calls.get('NONE') || 0 }]
          : []),
      ],
      qualityOptions: onlyAvailable(
        [
          { value: 'ALL', label: 'All' },
          { value: 'Hot', label: 'Hot' },
          { value: 'Warm', label: 'Warm' },
          { value: 'Cold', label: 'Cold' },
          { value: 'NONE', label: 'Not Set (—)' },
        ],
        qualities,
        columnFilters.quality
      ),
      whatsappOptions: onlyAvailable(
        [
          { value: 'ALL', label: 'All' },
          { value: 'YES', label: 'Yes' },
          { value: 'NO', label: 'None (—)' },
        ],
        whatsapp,
        columnFilters.whatsapp
      ),
      cityOptions: Array.from(cities.values()).sort((a, b) => a.localeCompare(b)),
    };
  }, [deskAndPlatformScopedLeads, statusFilter, callResultFilter, ownStatuses, columnFilters.quality, columnFilters.whatsapp]);

  const activeColumnFilterCount = useMemo(() => {
    let count = 0;
    if (platformFilter !== 'ALL') count += 1;
    if (statusFilter !== 'ALL') count += 1;
    if (callResultFilter !== 'ALL') count += 1;
    if (columnFilters.leadId.trim()) count += 1;
    if (columnFilters.campaignName !== 'ALL') count += 1;
    if (columnFilters.candidateName.trim()) count += 1;
    if (columnFilters.mobileNumber.trim()) count += 1;
    if (columnFilters.whatsapp !== 'ALL') count += 1;
    if (columnFilters.city.trim()) count += 1;
    if (columnFilters.budget !== 'ALL') count += 1;
    if (columnFilters.quality !== 'ALL') count += 1;
    if (columnFilters.followUpDate) count += 1;
    if (columnFilters.followUpStatus !== 'ALL') count += 1;
    if (columnFilters.remarks.trim()) count += 1;
    return count;
  }, [platformFilter, statusFilter, callResultFilter, columnFilters]);

  const clearColumnFilters = useCallback((clearGlobalSearch = false) => {
    setColumnFilters(DEFAULT_COLUMN_FILTERS);
    setPlatformFilter('ALL');
    setStatusFilter('ALL');
    setCallResultFilter('ALL');
    if (clearGlobalSearch) {
      setSearchTerm('');
    }
  }, []);

  // 3. Multi-Dimension Filtering (Status, Global Search & Column Filters) & Sorting
  const filteredLeads = useMemo(() => {
    const candQuery = columnFilters.candidateName.trim().toLowerCase();
    const mobileQuery = columnFilters.mobileNumber.trim().toLowerCase();
    const mobileDigits = columnFilters.mobileNumber.replace(/\D/g, '');
    const cityQuery = columnFilters.city.trim().toLowerCase();
    const remarksQuery = columnFilters.remarks.trim().toLowerCase();

    let result = deskAndPlatformScopedLeads.filter((lead) => {
      // Status / Current Stage filter
      const leadStatus = lead.status || 'CREATED';
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'CREATED' || statusFilter === 'NEW' || statusFilter === 'NEW_LEAD') {
          if (leadStatus !== 'CREATED' && leadStatus !== 'NEW' && leadStatus !== 'NEW_LEAD') {
            return false;
          }
        } else if (statusFilter === 'CONVERTED') {
          if (leadStatus !== 'CONVERTED' && leadStatus !== 'WON') {
            return false;
          }
        } else if (leadStatus !== statusFilter) {
          return false;
        }
      }

      // Global search term
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const nameMatch = (lead.customerName || '').toLowerCase().includes(query);
        const phoneMatch = (lead.phoneNumber || '').toLowerCase().includes(query);
        const emailMatch = (lead.email || '').toLowerCase().includes(query);
        const cityMatch = (lead.city || lead.location || '').toLowerCase().includes(query);
        const campMatch = (lead.campaignName || '').toLowerCase().includes(query);
        const qualMatch = (lead.educationalQualification || '').toLowerCase().includes(query);
        const idMatch = leadNoMatches(lead, query) || (lead.externalId || '').toLowerCase().includes(query);
        const notesMatch = (lead.notes || '').toLowerCase().includes(query);
        if (!(nameMatch || phoneMatch || emailMatch || cityMatch || campMatch || qualMatch || idMatch || notesMatch)) {
          return false;
        }
      }

      // Result of the last call
      if (callResultFilter !== 'ALL' && (lastCallResult(lead)?.value || 'NONE') !== callResultFilter) return false;

      // Column: Lead ID
      if (columnFilters.leadId.trim() && !leadNoMatches(lead, columnFilters.leadId)) return false;

      // Column: Campaign Name
      if (columnFilters.campaignName !== 'ALL') {
        const camp = (lead.campaignName || '').trim();
        if (columnFilters.campaignName === '__ORGANIC__') {
          if ((lead.campaignName || '').trim() || lead.isOrganic !== true) return false;
        } else if (columnFilters.campaignName === '__NONE__') {
          if ((lead.campaignName || '').trim() || lead.isOrganic === true) return false;
        } else if (camp !== columnFilters.campaignName) {
          return false;
        }
      }

      // Column: Candidate Name / Email / ID
      if (candQuery) {
        const nameMatch = (lead.customerName || '').toLowerCase().includes(candQuery);
        const emailMatch = (lead.email || '').toLowerCase().includes(candQuery);
        const idMatch =
          leadNoMatches(lead, candQuery) ||
          (lead.externalId || '').toLowerCase().includes(candQuery);
        if (!nameMatch && !emailMatch && !idMatch) return false;
      }

      // Column: Mobile Number
      if (mobileQuery) {
        const phoneStr = (lead.phoneNumber || '').toLowerCase();
        const rawDigits = phoneStr.replace(/\D/g, '');
        const textMatches = phoneStr.includes(mobileQuery);
        const digitMatches =
          mobileDigits.length > 0 &&
          /^[\d+\s()-]+$/.test(mobileQuery) &&
          rawDigits.includes(mobileDigits);
        if (!textMatches && !digitMatches) return false;
      }

      // Column: WhatsApp Number
      if (columnFilters.whatsapp !== 'ALL') {
        const hasPhone = Boolean(lead.phoneNumber && String(lead.phoneNumber).trim());
        if (columnFilters.whatsapp === 'YES' && !hasPhone) return false;
        if (columnFilters.whatsapp === 'NO' && hasPhone) return false;
      }

      // Column: City
      if (cityQuery) {
        const leadCity = (lead.city || lead.location || '').toLowerCase();
        if (!leadCity.includes(cityQuery)) return false;
      }

      // Column: Budget / Payment
      if (columnFilters.budget !== 'ALL') {
        const meta = budgetMetaByLeadId.get(lead.id) ?? getLeadBudgetDetails(lead);
        const fBudget = columnFilters.budget;
        if (fBudget === 'NONE') {
          if (meta.formattedBudget || (meta.paymentStatus && meta.paymentStatus !== 'UNPAID') || meta.fallbackLabel !== '—') {
            return false;
          }
        } else if (fBudget === 'PAID') {
          if (meta.paymentStatus !== 'PAID') return false;
        } else if (fBudget === 'PARTIAL') {
          if (meta.paymentStatus !== 'PARTIAL') return false;
        } else if (fBudget === 'YES') {
          if (meta.fallbackLabel.trim().toLowerCase() !== 'yes') return false;
        } else if (fBudget === 'NO') {
          if (meta.fallbackLabel.trim().toLowerCase() !== 'no') return false;
        } else if (fBudget === 'HAS_VALUE') {
          const hasPositive =
            Boolean(meta.formattedBudget) ||
            meta.paymentStatus === 'PAID' ||
            meta.paymentStatus === 'PARTIAL' ||
            meta.fallbackLabel.toLowerCase() === 'yes';
          if (!hasPositive) return false;
        } else if (fBudget.startsWith('AMT:')) {
          if (meta.formattedBudget !== fBudget.slice(4)) return false;
        }
      }

      // Column: Lead Quality
      if (columnFilters.quality !== 'ALL') {
        const q = getLeadQualityText(lead);
        if (columnFilters.quality === 'NONE') {
          if (q !== '—') return false;
        } else if (q !== columnFilters.quality) {
          return false;
        }
      }

      // Column: Follow-up Date
      if (columnFilters.followUpDate) {
        const dateKey = toISTDateKey(lead.followUpDate || lead.createdTime || lead.createdAt);
        if (dateKey !== columnFilters.followUpDate) return false;
      }

      // Column: Follow-up Status
      if (columnFilters.followUpStatus !== 'ALL') {
        if (getFollowUpStatusText(lead) !== columnFilters.followUpStatus) return false;
      }

      // Column: Remarks
      if (remarksQuery) {
        const notesStr = (lead.notes || '').toLowerCase();
        if (!notesStr.includes(remarksQuery)) return false;
      }

      return true;
    });

    // Sorting
    result = [...result].sort((a, b) => {
      if (sortBy === 'NAME') {
        return (a.customerName || '').localeCompare(b.customerName || '');
      }
      const timeA = new Date(a.createdTime || a.createdAt || 0).getTime();
      const timeB = new Date(b.createdTime || b.createdAt || 0).getTime();
      return sortBy === 'OLDEST' ? timeA - timeB : timeB - timeA;
    });

    return result;
  }, [deskAndPlatformScopedLeads, statusFilter, searchTerm, callResultFilter, sortBy, columnFilters, budgetMetaByLeadId]);

  // The lead page shows this same filtered list on its left side
  const listState = useMemo(
    () =>
      leadListState(
        filteredLeads,
        visaTypeFilter !== 'ALL' || activeColumnFilterCount > 0 || searchTerm.trim() !== '' || sortBy !== 'NEWEST' || dateRangeOn
      ),
    [filteredLeads, visaTypeFilter, activeColumnFilterCount, searchTerm, sortBy, dateRangeOn]
  );

  // Reset to page 1 on filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, platformFilter, callResultFilter, visaTypeFilter, pageSize, columnFilters, dateFrom, dateTo]);

  // 3. Pagination Slicing for 1000s of records
  const totalPages = Math.ceil(filteredLeads.length / pageSize) || 1;
  const paginatedLeads = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredLeads.slice(start, start + pageSize);
  }, [filteredLeads, currentPage, pageSize]);

  const displayedMobileLeads = useMemo(() => {
    return filteredLeads.slice(0, mobileVisibleCount);
  }, [filteredLeads, mobileVisibleCount]);

  // Phone list loads 10 more each time you scroll near the end
  useEffect(() => {
    const el = mobileSentinelRef.current;
    const moreOnServer = partOnly && !needsAll;
    if (!el || (displayedMobileLeads.length >= filteredLeads.length && !moreOnServer)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        if (displayedMobileLeads.length < filteredLeads.length) setMobileVisibleCount((prev) => prev + 10);
        // Near the end of what is here: get the next leads from the server
        if (moreOnServer && filteredLeads.length - displayedMobileLeads.length <= 10) fetchNextStep();
      },
      { rootMargin: '300px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [displayedMobileLeads.length, filteredLeads.length, rawLeads.length, partOnly, needsAll, loading, fetchNextStep]);



  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModalLead) return;
    const targetStatusLabel = LEAD_STATUSES[statusForm.status]?.label || statusForm.status;
    try {
      await crmService.updateLeadStatus(statusModalLead.id, statusForm.status, statusForm.notes);
      setStatusModalLead(null);
      if (dossierLead && dossierLead.id === statusModalLead.id) {
        setDossierLead({ ...dossierLead, status: statusForm.status, notes: statusForm.notes });
      }
      await fetchLeads();

      showAlert({
        title: 'Status Updated',
        message: `Candidate status updated to "${targetStatusLabel}".`,
        icon: 'success',
        buttonText: 'Done',
        autoCloseMs: 2200,
      });
    } catch (err: any) {
      showAlert({
        title: 'Update Failed',
        message: err?.message || 'Server error while updating status.',
        icon: 'error',
        buttonText: 'OK',
      });
    }
  };

  const [savingStatusId, setSavingStatusId] = useState<Lead['id'] | null>(null);

  /** Call status picked in the table: added to the notes. The lead status stays as it is. */
  const handlePickStatus = async (leadItem: Lead, result: string) => {
    const saveAs = CALL_RESULTS.find((r) => r.value === result)?.saveAs;
    if (!saveAs || savingStatusId !== null) return;
    setSavingStatusId(leadItem.id);
    try {
      // Read the lead again first, so notes saved by someone else are not overwritten
      const fresh = await crmService.getDetailedLeadById(leadItem.id);
      const notes = addCallResult(fresh.notes, saveAs, '', currentUser?.firstName || currentUser?.login || 'Counselor');
      await crmService.patchLead(leadItem.id, { notes });
      leadActivityService.logActivity(leadItem.id, {
        userName: currentUser?.login || currentUser?.firstName || 'Counselor',
        userRole: currentUser?.authorities?.[0],
        actionType: 'OUTREACH',
        title: `Call Logged: ${saveAs}`,
        description: 'Call status updated from the Candidates table',
      });
      setRawLeads((prev) => prev.map((l) => (l.id === leadItem.id ? { ...l, notes } : l)));
    } catch (err: any) {
      showAlert({
        title: 'Call status not changed',
        message: err?.message || 'Could not save. Please try again.',
        icon: 'error',
        buttonText: 'OK',
      });
    } finally {
      setSavingStatusId(null);
    }
  };

  const [savingQualityId, setSavingQualityId] = useState<Lead['id'] | null>(null);

  /** Hot / Warm / Cold picked in the table. */
  const handlePickQuality = async (leadItem: Lead, next: LeadQuality | null) => {
    const old = qualityOf(leadItem);
    if (old === next || savingQualityId !== null) return;
    setSavingQualityId(leadItem.id);
    try {
      await crmService.updateLeadQuality(leadItem.id, next);
      leadActivityService.logActivity(leadItem.id, {
        userName: currentUser?.login || currentUser?.firstName || 'Counselor',
        userRole: currentUser?.authorities?.[0],
        actionType: 'DATA_MODIFY',
        title: 'Lead quality changed',
        description: `${old || 'Not set'} to ${next || 'Not set'}`,
        fieldChanged: 'leadQuality',
        oldValue: old || 'Not set',
        newValue: next || 'Not set',
      });
      setRawLeads((prev) => prev.map((l) => (l.id === leadItem.id ? { ...l, leadQuality: next } : l)));
    } catch (err: any) {
      showAlert({ title: 'Lead quality not changed', message: err?.message || 'Could not save. Please try again.', icon: 'error', buttonText: 'OK' });
    } finally {
      setSavingQualityId(null);
    }
  };

  const handleToggleContacted = async (leadItem: Lead, e: React.MouseEvent) => {
    e.stopPropagation();
    const isCurrentlyActive = leadItem.status !== 'CREATED' && leadItem.status !== 'LOST';
    const newStatus = isCurrentlyActive ? 'CREATED' : 'CONTACTED';
    const targetLabel = LEAD_STATUSES[newStatus]?.label || (newStatus === 'CONTACTED' ? 'Contacted' : 'New Lead');

    // Optimistically update raw leads
    setRawLeads((prev) =>
      prev.map((l) => (l.id === leadItem.id ? { ...l, status: newStatus } : l))
    );

    try {
      await crmService.updateLeadStatus(leadItem.id, newStatus);
      showAlert({
        title: 'Status Updated',
        message: `Candidate marked as "${targetLabel}".`,
        icon: 'success',
        buttonText: 'Done',
        autoCloseMs: 2000,
      });
    } catch (err: any) {
      // Revert on failure
      setRawLeads((prev) =>
        prev.map((l) => (l.id === leadItem.id ? { ...l, status: leadItem.status } : l))
      );
      showAlert({
        title: 'Update Failed',
        message: err?.message || 'Server error while updating status.',
        icon: 'error',
        buttonText: 'OK',
      });
    }
  };

  const handleDeleteLead = async (id: number | string, name?: string) => {
    if (!isAdmin) {
      showAlert({ title: 'Access Denied', message: 'Only administrators can delete candidate leads.' });
      return;
    }
    const confirmed = await showConfirm({
      title: 'App',
      message: `Delete candidate ${name ? `"${name}"` : 'record'}? This action cannot be undone.`,
      confirmText: 'Delete',
      isDestructive: true,
    });
    if (!confirmed) return;
    try {
      await crmService.deleteLead(id);
      if (dossierLead && dossierLead.id === id) setDossierLead(null);
      await fetchLeads();
    } catch (err: any) {
      showAlert({ title: 'App', message: `Delete failed: ${err?.message || 'Server error'}` });
    }
  };

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (duplicateCandidate) {
      const cName = duplicateCandidate.customerName || duplicateCandidate.fullName || 'Candidate';
      const cContact = duplicateCandidate.phoneNumber || duplicateCandidate.email || '';
      const proceed = window.confirm(
        `Duplicate Warning:\n\nA candidate named "${cName}" (${cContact}) is already registered in the CRM.\n\nClick OK to create a separate duplicate record, or Cancel to go back.`
      );
      if (!proceed) return;
    }
    setSubmitting(true);
    const extra = newLeadExtra;
    const score = sanitizeRemarkText(extra.score);
    const notes = [
      score && `CGPA: ${score}`,
      extra.notes.trim() && buildRemarkEntry(extra.notes, currentUser?.firstName || currentUser?.login || 'Counselor'),
    ]
      .filter(Boolean)
      .join(' | ');
    // A lead that a staff member adds stays with that person; an admin may pick someone
    const responsible = (isAdmin ? extra.assignedTo : currentUser?.login) || undefined;
    try {
      const newCustomer = await crmService.createCustomer({
        fullName: newLeadForm.customerName,
        phoneNumber: newLeadForm.phoneNumber,
        email: newLeadForm.email || undefined,
        location: extra.city.trim() || undefined,
      });

      let newLead: Lead;
      try {
        newLead = await crmService.createLead({
          externalId: 'lead_' + Date.now(),
          createdTime: new Date().toISOString(),
          platform: 'OTHER',
          status: 'CREATED',
          isOrganic: true,
          visaType: newLeadForm.visaType,
          assignedTo: responsible,
          notes: notes || undefined,
          customer: { id: newCustomer.id },
        });
      } catch (leadErr) {
        // Roll back the customer we just created so a failed save doesn't leave an orphan contact
        if (newCustomer?.id) {
          await crmService.deleteCustomer(newCustomer.id).catch(() => { });
        }
        throw leadErr;
      }

      // The lead itself is saved; a part that fails here is named, so it can be filled in on the lead page
      const notSaved: string[] = [];
      const savePart = async (label: string, save: () => Promise<any>) => {
        try {
          await save();
        } catch {
          notSaved.push(label);
        }
      };
      await savePart('visa program, responsible person, education, age, budget, closing date and payment', () =>
        crmService.upsertLeadPreference({ id: newLead.id } as Lead, {
          visaType: newLeadForm.visaType,
          assignedTo: responsible,
          educationalQualification: extra.educationalQualification || undefined,
          age: extra.age || undefined,
          budgetRange: extra.budgetRange.trim() || undefined,
          closingDate: extra.closingDate || undefined,
          paymentStatus: extra.paymentStatus || undefined,
          paymentDetails: extra.paymentDetails.trim() || undefined,
        })
      );
      await savePart('source', () => crmService.updateLeadSource(newLead.id, newLeadForm.source));
      if (newLeadForm.salutation || extra.address.trim() || extra.district) {
        await savePart('salutation, address and district', () =>
          crmService.updateLeadPersonal(newLead.id, { salutation: newLeadForm.salutation, address: extra.address.trim(), district: extra.district })
        );
      }
      if (extra.leadQuality) await savePart('lead quality', () => crmService.updateLeadQuality(newLead.id, extra.leadQuality));
      if (notSaved.length > 0) {
        showAlert({
          title: 'Some details not saved',
          message: `The lead was added, but these could not be saved: ${notSaved.join('; ')}. Open the lead and fill them in again.`,
        });
      }

      setShowAddModal(false);
      if (searchParams.get('action') === 'create') {
        navigate('/leads', { replace: true });
      }
      setNewLeadExtra(EMPTY_EXTRA);
      setNewLeadForm({
        salutation: '',
        customerName: '',
        phoneNumber: '',
        email: '',
        source: '',
        visaType: defaultVisaType,
      });
      await fetchLeads();
    } catch (err: any) {
      showAlert({ title: 'App', message: `Failed to save candidate: ${err?.message || 'Server error'}` });
    } finally {
      setSubmitting(false);
    }
  };

  const parseMetaDate = (raw: any): string => {
    if (!raw) return new Date().toISOString();
    if (typeof raw === 'number') {
      const date = new Date(Math.round((raw - 25569) * 86400 * 1000));
      return !isNaN(date.getTime()) ? date.toISOString() : new Date().toISOString();
    }
    const s = String(raw).trim();
    // Match "10-18-24 12:52:17" or "10/18/24 12:52"
    const parts = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (parts) {
      let year = parseInt(parts[3], 10);
      if (year < 100) year += 2000;
      const m = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10);
      const hh = parts[4] ? parseInt(parts[4], 10) : 0;
      const mm = parts[5] ? parseInt(parts[5], 10) : 0;
      const ss = parts[6] ? parseInt(parts[6], 10) : 0;
      const dt = new Date(Date.UTC(year, m, d, hh, mm, ss));
      if (!isNaN(dt.getTime())) return dt.toISOString();
    }
    const direct = new Date(s);
    if (!isNaN(direct.getTime())) return direct.toISOString();
    return new Date().toISOString();
  };

  const formatMetaPhone = (raw: any): string => {
    if (!raw) return '';
    let s = String(raw).trim().replace(/[^\d+]/g, '');
    if (!s.startsWith('+')) {
      if (s.startsWith('91') && s.length === 12) {
        s = '+' + s;
      } else if (s.length === 10) {
        s = '+91' + s;
      } else if (s) {
        s = '+' + s;
      }
    }
    return s;
  };

  const formatEducation = (currentStatus: string, rawQual: string): string => {
    const s = (currentStatus || '').toLowerCase().trim();
    if (s.includes('completed_ug') || s.includes('complete_ug') || s.includes('graduate')) {
      return 'Bachelor Degree / UG Graduate';
    }
    if (s.includes('finallyear') || s.includes('final_year') || s.includes('final year')) {
      return 'Final Year UG Student';
    }
    if (s.includes('master') || s.includes('pg') || s.includes('post_graduate')) {
      return 'Master Degree / Post Graduate';
    }
    if (s.includes('diploma')) {
      return 'Diploma / Poly';
    }
    if (s.includes('12th') || s.includes('hsc')) {
      return '12th Standard / HSC';
    }
    if (s.includes('10th') || s.includes('sslc')) {
      return '10th Standard';
    }
    if (s && s !== 'other') {
      return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    }
    return rawQual || 'Bachelor Degree';
  };

  const detectVisaType = (
    adsetName: string,
    campaignName: string,
    formName: string,
    rawVisa: string,
    fallback: string
  ): string => {
    const combined = `${adsetName} ${campaignName} ${formName} ${rawVisa}`.toUpperCase();
    if (
      combined.includes('WORK') ||
      combined.includes('PERMIT') ||
      combined.includes('EMPLOY') ||
      combined.includes('JOB')
    ) {
      return 'WORK_VISA';
    }
    if (
      combined.includes('STUDY') ||
      combined.includes('STUDENT') ||
      combined.includes('ADMISSION') ||
      combined.includes('COLLEGE') ||
      combined.includes('UNIV')
    ) {
      return 'STUDY_VISA';
    }
    if (
      combined.includes('TOURIST') ||
      combined.includes('VISIT') ||
      combined.includes('OTHER')
    ) {
      return 'OTHER_VISA';
    }
    return fallback || 'WORK_VISA';
  };

  const normalizePlatform = (
    val?: string,
    context?: string
  ): 'IG' | 'FB' | 'WHATSAPP' | 'OTHER' => {
    if (!val) return 'IG';
    const s = String(val).toUpperCase().trim();
    if (s === 'IG' || s === 'FB' || s === 'WHATSAPP' || s === 'OTHER') {
      return s as any;
    }
    if (s.includes('IG') || s.includes('INSTA')) return 'IG';
    if (s.includes('FB') || s.includes('FACEBOOK')) return 'FB';
    if (s.includes('WHATSAPP') || s.includes('WA')) return 'WHATSAPP';
    if (s.includes('META') || s.includes('ADS')) {
      const ctx = (context || '').toLowerCase();
      if (ctx.includes('ig') || ctx.includes('insta')) return 'IG';
      return 'FB';
    }
    return 'OTHER';
  };

  const handleExcelFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFile(file);
    setImportError(null);

    // Pre-fetch all existing leads from DB so preview accurately flags duplicates upfront
    const dbLeads: any[] = [...rawLeads];
    try {
      const res = await crmService.getDetailedLeads();
      const list = Array.isArray(res) ? res : (res as any)?.content || [];
      if (Array.isArray(list) && list.length > 0) dbLeads.push(...list);
    } catch {
      // non-fatal
    }
    try {
      const pageRes = await crmService.getLeads(0, 1000);
      const pageList = Array.isArray(pageRes) ? pageRes : (pageRes as any)?.content || [];
      if (Array.isArray(pageList) && pageList.length > 0) dbLeads.push(...pageList);
    } catch {
      // non-fatal
    }

    const dbExtMap = new Map<string, any>();
    const dbPhoneMap = new Map<string, any>();
    dbLeads.forEach((l) => {
      const ext = (l.externalId || '').trim();
      if (ext) dbExtMap.set(ext, l);
      const p = (l.phoneNumber || l.customer?.phoneNumber || '').replace(/[^\d]/g, '');
      if (p.length >= 10) dbPhoneMap.set(p.slice(-10), l);
    });

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const XLSX = await import('xlsx');
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const rawJson: any[] = XLSX.utils.sheet_to_json(ws, { defval: '' });

        if (!rawJson || rawJson.length === 0) {
          setImportError('The selected spreadsheet appears to have no data rows.');
          setPreviewRows([]);
          return;
        }

        const parsed: ParsedLeadPreview[] = rawJson.map((row, idx) => {
          const getVal = (...keys: string[]) => {
            // 1. Direct exact key match
            for (const k of keys) {
              if (row[k] !== undefined && String(row[k]).trim() !== '') {
                return String(row[k]).trim();
              }
            }
            // 2. Normalized alphanumeric key match (ignores _, -, spaces, ?, parentheses)
            const cleanTargets = keys.map((k) => k.toLowerCase().replace(/[^a-z0-9]/g, ''));
            for (const rk of Object.keys(row)) {
              const cleanRk = rk.toLowerCase().replace(/[^a-z0-9]/g, '');
              for (const ct of cleanTargets) {
                if (cleanRk === ct && String(row[rk]).trim() !== '') {
                  return String(row[rk]).trim();
                }
              }
            }
            // 3. Substring matching for questionnaire keys like 'what_is_your_current_status?'
            for (const rk of Object.keys(row)) {
              const lowerRk = rk.toLowerCase();
              for (const k of keys) {
                if (lowerRk.includes(k.toLowerCase()) && String(row[rk]).trim() !== '') {
                  return String(row[rk]).trim();
                }
              }
            }
            return '';
          };

          const externalId = getVal('id', 'lead_id', 'leadid', 'external_id');
          const createdTimeRaw = getVal('created_time', 'createdtime', 'created_at', 'timestamp', 'date');
          const createdTime = parseMetaDate(createdTimeRaw);

          const adId = getVal('ad_id', 'adid');
          const adName = getVal('ad_name', 'adname');
          const adSetId = getVal('adset_id', 'adsetid');
          const adSetName = getVal('adset_name', 'adsetname');
          const campaignId = getVal('campaign_id', 'campaignid');
          const campaignName = getVal('campaign_name', 'campaignname', 'campaign');
          const formId = getVal('form_id', 'formid');
          const formName = getVal('form_name', 'formname', 'leadform');

          const rawOrganic = getVal('is_organic', 'isorganic', 'organic').toLowerCase();
          // Keep "not stated" as unknown instead of silently recording it as a paid-ad lead
          const isOrganic: boolean | undefined = ['true', '1', 'yes'].includes(rawOrganic)
            ? true
            : ['false', '0', 'no'].includes(rawOrganic)
              ? false
              : undefined;

          const rawPlat = getVal('platform', 'source', 'channel');
          const platform = normalizePlatform(rawPlat, `${adSetName} ${campaignName} ${formName}`);

          // Custom questionnaire fields from Meta lead forms (matching user's Excel)
          const surveyStatus = getVal(
            'what_is_your_current_status',
            'current_status',
            'currentstatus',
            'status_ug'
          );
          const surveyCgpa = getVal(
            'what_is_your_cgpa_or_current_percentage',
            'cgpa',
            'current_percentage',
            'percentage',
            'marks'
          );

          const rawQual = getVal(
            'educationalqualification',
            'educational_qualification',
            'qualification',
            'education',
            'degree'
          );
          const qualification = formatEducation(surveyStatus, rawQual);

          const name = getVal('full_name', 'fullname', 'name', 'customername', 'candidatename', 'candidate');
          const rawPhone = getVal('phone_number', 'phonenumber', 'phone', 'mobile', 'contact', 'mobilenumber');
          const phone = formatMetaPhone(rawPhone);
          const email = getVal('email', 'emailaddress', 'mail');
          const city = getVal('city', 'location', 'place', 'town', 'district');
          const age = getVal('age', 'agebracket', 'age_bracket') || AGE_BRACKETS[0];
          const leadStatus = getVal('lead_status', 'leadstatus', 'status') || 'complete';

          const rawVisa = getVal('visatype', 'visa_type', 'visa', 'visaprogram', 'program');
          const visaType = detectVisaType(adSetName, campaignName, formName, rawVisa, defaultVisaType);

          const notesParts: string[] = [];
          if (surveyStatus) notesParts.push(`Status: ${surveyStatus}`);
          if (surveyCgpa) notesParts.push(`CGPA: ${surveyCgpa}`);
          if (campaignName) notesParts.push(`Campaign: ${campaignName}`);
          if (adSetName) notesParts.push(`AdSet: ${adSetName}`);
          if (formName) notesParts.push(`Form: ${formName}`);
          if (leadStatus) notesParts.push(`Meta Status: ${leadStatus}`);

          const cleanExt = (externalId || '').trim();
          const cleanP = (phone || '').replace(/[^\d]/g, '');
          const last10 = cleanP.length >= 10 ? cleanP.slice(-10) : '';

          let matchedLead: any;
          if (cleanExt && dbExtMap.has(cleanExt)) {
            matchedLead = dbExtMap.get(cleanExt);
          } else if (last10 && dbPhoneMap.has(last10)) {
            matchedLead = dbPhoneMap.get(last10);
          }

          const isDuplicate = Boolean(matchedLead);
          const duplicateReason = matchedLead
            ? matchedLead.externalId && String(matchedLead.externalId).trim() === cleanExt
              ? 'Already saved in CRM'
              : 'Phone matches existing candidate'
            : undefined;

          return {
            id: idx + 1,
            externalId: externalId || undefined,
            createdTime,
            name: name || `Candidate #${idx + 1}`,
            phone: phone || '',
            email: email || '',
            visaType,
            city: city || '',
            qualification,
            age,
            platform,
            isOrganic,
            campaignName: campaignName || undefined,
            campaignId: campaignId || undefined,
            adSetName: adSetName || undefined,
            adSetId: adSetId || undefined,
            adName: adName || undefined,
            adId: adId || undefined,
            formName: formName || undefined,
            formId: formId || undefined,
            surveyStatus: surveyStatus || undefined,
            surveyCgpa: surveyCgpa || undefined,
            leadStatus: leadStatus || undefined,
            rawNotes: notesParts.join(' | '),
            metaFormResponses: formResponsesFromSheetRow(row),
            isDuplicate,
            duplicateReason,
            isValid: Boolean(name || phone),
          };
        });

        // Filter out blank/junk Excel rows (candidates must have a phone number or valid contact)
        const validCandidates = parsed.filter((r) => {
          const digits = (r.phone || '').replace(/[^\d]/g, '');
          const hasPhone = digits.length >= 7;
          const hasEmail = Boolean(r.email && r.email.includes('@'));
          const hasRealName = Boolean(r.name && !r.name.startsWith('Candidate #') && r.name.trim().length > 1);
          return hasPhone || (hasRealName && hasEmail);
        });

        if (validCandidates.length === 0) {
          setImportError('No candidate records with valid names or phones found. Please check your Excel headers.');
          setPreviewRows([]);
        } else {
          setPreviewRows(validCandidates);
        }
      } catch (err: any) {
        setImportError(`Could not read Excel file: ${err?.message || 'Unsupported format'}`);
        setPreviewRows([]);
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleDownloadSampleTemplate = async () => {
    const XLSX = await import('xlsx');
    const sampleRows = [
      {
        id: '1282110291197702',
        created_time: '10-18-24 12:52:17',
        ad_id: '120203712472010612',
        ad_name: 'SSA_A01_SSA-01_feed_PVC_G110203712472010612',
        adset_id: '120203712472010612',
        adset_name: 'SSA_A01_WorkPermit_20-30_TN',
        campaign_id: '120203712472010612',
        campaign_name: 'SSA_LeadGen_USA+UK_TN_12',
        form_id: '10000017290030499',
        form_name: 'SSA_Form_A01_UG/USM-CG',
        is_organic: 'false',
        platform: 'ig',
        'what_is_your_current_status?': 'completed_ug',
        'what_is_your_cgpa_or_current_percentage?': '60-70% /6.0-7.0 CGPA',
        full_name: 'Bhuvanesh R',
        email: 'bhuvanesh.sample@gmail.com',
        phone_number: '+919025099944',
        city: 'Coimbatore',
        lead_status: 'complete',
      },
      {
        id: '21773179453315223',
        created_time: '10-18-24 12:47:20',
        ad_id: '120203712472010612',
        ad_name: 'SSA_A01_SSA-01_feed_PVC_G110203712472010612',
        adset_id: '120203712472010612',
        adset_name: 'SSA_A01_WorkPermit_20-30_TN',
        campaign_id: '120203712472010612',
        campaign_name: 'SSA_LeadGen_USA+UK_TN_12',
        form_id: '10000017290030499',
        form_name: 'SSA_Form_A01_UG/USM-CG',
        is_organic: 'false',
        platform: 'ig',
        'what_is_your_current_status?': 'completed_ug',
        'what_is_your_cgpa_or_current_percentage?': '70% and above /7.0+ cgpa',
        full_name: 'Kavitha R',
        email: 'kavitha.sample@gmail.com',
        phone_number: '+919788057933',
        city: 'Chennai',
        lead_status: 'complete',
      },
      {
        id: '1810156249179606',
        created_time: '10-18-24 12:30:15',
        ad_id: '120203712472010612',
        ad_name: 'SSA_A02_StudyAbroad_UG',
        adset_id: '120203712472010612',
        adset_name: 'SSA_A02_StudyAbroad_18-25_TN',
        campaign_id: '120203712472010612',
        campaign_name: 'SSA_LeadGen_Study_Canada+UK',
        form_id: '10000017290030500',
        form_name: 'SSA_Form_A02_StudyVisa',
        is_organic: 'false',
        platform: 'ig',
        'what_is_your_current_status?': 'finallyear_ug_student',
        'what_is_your_cgpa_or_current_percentage?': '70% and above /7.0+ cgpa',
        full_name: 'Soundaravel V',
        email: 'soundar.sample@gmail.com',
        phone_number: '+919840330773',
        city: 'Madurai',
        lead_status: 'complete',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'MetaLeadAds');
    XLSX.writeFile(wb, 'meta_lead_ads_import_template.xlsx');
  };

  const handleConfirmImport = async () => {
    if (previewRows.length === 0) return;
    setImportLoading(true);
    setImportProgress({ current: 0, total: previewRows.length });
    setImportError(null);

    // Option A: If server upload mode is explicitly selected and file is present
    if (importMethod === 'server' && importFile) {
      try {
        const res = await crmService.importLeadsFile(importFile);
        setShowAddModal(false);
        setPreviewRows([]);
        setImportFile(null);
        window.dispatchEvent(new CustomEvent('crm-data-updated'));
        await fetchLeads();
        await showAlert({
          title: 'App',
          message: `Server Ingestion Complete!\nProcessed: ${res.totalRowsProcessed || previewRows.length}, Successful: ${res.successfulRows || previewRows.length}, Failed: ${res.failedRows || 0}`,
        });
        return;
      } catch (serverErr: any) {
        const msg = serverErr?.response?.data?.message || serverErr?.message || 'Server upload failed';
        const fallbackDirect = await showConfirm({
          title: 'App',
          message: `Server upload endpoint returned:\n"${msg}"\n\nWould you like to proceed with Direct Browser Ingestion directly into your database instead?`,
          confirmText: 'Continue',
        });
        if (!fallbackDirect) {
          setImportLoading(false);
          return;
        }
        // Fall through to direct ingestion
      }
    }

    // Option B: Direct Browser-to-DB Ingestion with Duplicate Protection
    let successCount = 0;
    let skippedCount = 0;
    let failCount = 0;

    // Build fresh set of existing external IDs and phone numbers from database
    const existingExtIds = new Set<string>();
    const existingPhoneSet = new Set<string>();
    const phoneToCustomerMap = new Map<string, any>();

    try {
      const allLeads = await crmService.getDetailedLeads();
      const list = Array.isArray(allLeads) ? allLeads : (allLeads as any)?.content || [];
      list.forEach((l: any) => {
        if (l.externalId) existingExtIds.add(String(l.externalId).trim());
        const p = (l.phoneNumber || l.customer?.phoneNumber || '').replace(/[^\d]/g, '');
        if (p.length >= 10) existingPhoneSet.add(p.slice(-10));
      });
    } catch {
      // non-fatal
    }

    try {
      const pageRes = await crmService.getLeads(0, 1000);
      const pageList = Array.isArray(pageRes) ? pageRes : (pageRes as any)?.content || [];
      pageList.forEach((l: any) => {
        if (l.externalId) existingExtIds.add(String(l.externalId).trim());
        const p = (l.phoneNumber || l.customer?.phoneNumber || '').replace(/[^\d]/g, '');
        if (p.length >= 10) existingPhoneSet.add(p.slice(-10));
      });
    } catch {
      // non-fatal
    }

    rawLeads.forEach((l: any) => {
      if (l.externalId) existingExtIds.add(String(l.externalId).trim());
      const p = (l.phoneNumber || l.customer?.phoneNumber || '').replace(/[^\d]/g, '');
      if (p.length >= 10) existingPhoneSet.add(p.slice(-10));
    });

    // Fetch existing customers so we can REUSE existing customer IDs instead of creating duplicate customer records
    // Page through ALL customers (not just the first 500), stopping when a page is empty or
    // returns nothing new (guards against a backend that ignores the page parameter).
    try {
      const seenCustomerIds = new Set<string>();
      const MAX_CUSTOMER_PAGES = 200;
      for (let page = 0; page < MAX_CUSTOMER_PAGES; page++) {
        const custRes = await crmService.getCustomers(page, 500);
        const custList: any[] = Array.isArray(custRes) ? custRes : (custRes as any)?.content || [];
        if (custList.length === 0) break;
        let addedNew = false;
        custList.forEach((c: any) => {
          if (!c?.id || seenCustomerIds.has(String(c.id))) return;
          seenCustomerIds.add(String(c.id));
          addedNew = true;
          const p = (c.phoneNumber || c.rawPhoneNumber || c.phone || '').replace(/[^\d]/g, '');
          if (p.length >= 10) {
            phoneToCustomerMap.set(p.slice(-10), c.id);
          }
        });
        if (!addedNew) break;
      }
    } catch {
      // non-fatal: whatever pages loaded are still used for de-duplication
    }

    let completedRows = 0;
    const markRowDone = () => {
      completedRows++;
      setImportProgress({ current: completedRows, total: previewRows.length });
    };

    const processRow = async (row: ParsedLeadPreview, i: number): Promise<void> => {
      const rowExt = (row.externalId || '').trim();
      const rowPhone = (row.phone || '').replace(/[^\d]/g, '');
      const last10 = rowPhone.length >= 10 ? rowPhone.slice(-10) : '';

      const isKnownDuplicate =
        row.isDuplicate ||
        Boolean(rowExt && existingExtIds.has(rowExt)) ||
        Boolean(last10 && existingPhoneSet.has(last10));

      // If user enabled "Skip duplicate records", bypass insert entirely - 0 API calls!
      if (skipDuplicates && isKnownDuplicate) {
        skippedCount++;
        markRowDone();
        return;
      }

      try {
        const targetVisaType =
          excelDefaultVisaType === 'AUTO'
            ? row.visaType || 'WORK_VISA'
            : excelDefaultVisaType || row.visaType || 'WORK_VISA';

        // Effective phone number guaranteed non-null (satisfies backend Customer @NotNull validation)
        const effectivePhone =
          (row.phone || '').trim() ||
          (last10 ? `+91${last10}` : `+910000${String(100000 + i).slice(-6)}`);

        // Check if a customer record with this phone number already exists to avoid redundant createCustomer API calls
        let customerId: any = last10 ? phoneToCustomerMap.get(last10) : undefined;
        if (!customerId) {
          const customer = await crmService.createCustomer({
            fullName: row.name || 'Candidate Lead',
            name: row.name || 'Candidate Lead',
            phoneNumber: effectivePhone,
            phone: effectivePhone,
            rawPhoneNumber: effectivePhone,
            email: row.email || undefined,
            location: row.city || undefined,
            city: row.city || undefined,
          } as any);
          customerId = customer.id;
          if (last10 && customerId) {
            phoneToCustomerMap.set(last10, customerId);
          }
        }

        const targetPlatform = normalizePlatform(
          row.platform,
          `${row.adSetName || ''} ${row.campaignName || ''} ${row.formName || ''}`
        );

        const assignedStaffLogin = !isAdmin && currentUser?.login ? currentUser.login : undefined;

        const newLead = await crmService.createLead({
          externalId: row.externalId || ('meta_' + Date.now() + '_' + i),
          createdTime: row.createdTime || new Date().toISOString(),
          platform: targetPlatform,
          status: 'CREATED',
          isOrganic: row.isOrganic,
          visaType: targetVisaType,
          campaignName: row.campaignName,
          adSetName: row.adSetName,
          adName: row.adName,
          leadFormName: row.formName,
          notes: row.rawNotes || undefined,
          metaFormResponses: row.metaFormResponses,
          assignedTo: assignedStaffLogin,
          customer: { id: customerId },
          customerId: customerId,
        } as any);

        try {
          await crmService.createLeadPreference({
            lead: { id: newLead.id },
            leadId: newLead.id,
            visaType: targetVisaType,
            educationalQualification: row.qualification || EDUCATION_QUALIFICATIONS[2],
            age: row.age || AGE_BRACKETS[0],
            notes: row.surveyCgpa ? `CGPA: ${row.surveyCgpa}` : undefined,
          });
        } catch {
          // preference non-fatal
        }

        successCount++;
        if (rowExt) existingExtIds.add(rowExt);
        if (last10) existingPhoneSet.add(last10);
      } catch (rowErr: any) {
        const errMsg = String(
          rowErr?.response?.data?.message ||
          rowErr?.response?.data?.detail ||
          rowErr?.response?.data?.title ||
          rowErr?.message ||
          ''
        );
        const isConstraint =
          errMsg.includes('ux_lead__external_id') ||
          errMsg.includes('duplicate key') ||
          errMsg.includes('unique constraint') ||
          rowErr?.response?.status === 409 ||
          (rowErr?.response?.status === 500 &&
            (errMsg.includes('constraint') || errMsg.includes('external_id') || errMsg.includes('Failure during data access')));

        if (isConstraint) {
          skippedCount++;
        } else {
          failCount++;
        }
      }
      markRowDone();
    };

    // Rows sharing a phone number (or external ID) go into the same group and run in order,
    // so customer reuse and duplicate checks stay correct. Separate groups run in parallel
    // (a few at a time) instead of one API round-trip after another for the whole sheet.
    const rowGroups = new Map<string, Array<{ row: ParsedLeadPreview; index: number }>>();
    previewRows.forEach((row, index) => {
      const digits = (row.phone || '').replace(/[^\d]/g, '');
      const key =
        (digits.length >= 10 ? `p:${digits.slice(-10)}` : '') ||
        ((row.externalId || '').trim() ? `e:${(row.externalId || '').trim()}` : '') ||
        `r:${index}`;
      const group = rowGroups.get(key);
      if (group) group.push({ row, index });
      else rowGroups.set(key, [{ row, index }]);
    });

    const groupQueue = Array.from(rowGroups.values());
    const IMPORT_CONCURRENCY = 4;
    const runWorker = async () => {
      while (groupQueue.length > 0) {
        const group = groupQueue.shift();
        if (!group) break;
        for (const { row, index } of group) {
          await processRow(row, index);
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(IMPORT_CONCURRENCY, groupQueue.length) }, () => runWorker())
    );

    setImportLoading(false);
    setShowAddModal(false);
    setPreviewRows([]);
    setImportFile(null);
    window.dispatchEvent(new CustomEvent('crm-data-updated'));
    await fetchLeads();

    if (successCount === 0 && skippedCount > 0 && failCount === 0) {
      await showAlert({
        title: 'App',
        message: `All ${skippedCount} candidate leads in this spreadsheet already exist in your CRM database.\n\nDuplicate records were safely skipped without any database conflicts.`,
      });
    } else {
      await showAlert({
        title: 'App',
        message: `Import Summary:\n• ${successCount} new candidate lead${successCount === 1 ? '' : 's'} created\n• ${skippedCount} duplicate lead${skippedCount === 1 ? '' : 's'} skipped${failCount > 0 ? `\n• ${failCount} entries had unexpected errors` : ''
          }`,
      });
    }
  };

  const formatDate = (isoStr?: string): string => {
    if (!isoStr) return '—';
    return formatIndianDateTime(isoStr, { fallback: isoStr });
  };

  const renderVisaBadge = (type?: string) => {
    const t = (type || '').toUpperCase();
    if (t === 'WORK_VISA') {
      return (
        <span className="text-xs font-medium text-[#1c1c1e]">
          Work Visa
        </span>
      );
    }
    return (
      <span className="text-xs font-medium text-[#1c1c1e]">
        {visaTypeLabel(type)}
      </span>
    );
  };

  const renderStageBadge = (leadItem: Lead) => {
    const s = (leadItem.status || 'CREATED').toUpperCase();
    let label = 'New Lead';
    let dotColor = 'bg-slate-400';
    let textColor = 'text-slate-700';

    if (s === 'CONTACTED') {
      label = 'Contacted';
      dotColor = 'bg-[#007aff]';
      textColor = 'text-[#007aff]';
    } else if (s === 'QUALIFIED') {
      label = 'Qualified';
      dotColor = 'bg-[#5856d6]';
      textColor = 'text-[#5856d6]';
    } else if (s === 'CONVERTED') {
      label = 'Admission Confirmed';
      dotColor = 'bg-[#34c759]';
      textColor = 'text-emerald-700 font-semibold';
    } else if (s === 'WON') {
      label = 'Visa Success';
      dotColor = 'bg-[#34c759]';
      textColor = 'text-emerald-700 font-semibold';
    } else if (s === 'COUNSELLING_COMPLETED') {
      label = 'Counselling Completed';
      dotColor = 'bg-[#5856d6]';
      textColor = 'text-[#5856d6]';
    } else if (s === 'PROPOSAL_SENT') {
      label = 'Documents Received';
      dotColor = 'bg-[#0284c7]';
      textColor = 'text-[#0284c7]';
    } else if (s === 'NEGOTIATION') {
      label = 'Application Started';
      dotColor = 'bg-[#ff9500]';
      textColor = 'text-[#ff9500]';
    } else if (s === 'LOST') {
      label = 'Lost';
      dotColor = 'bg-[#ff3b30]';
      textColor = 'text-[#ff3b30]';
    }

    return (
      <span
        onClick={(e) => {
          e.stopPropagation();
          setStatusModalLead(leadItem);
          setStatusForm({
            status: leadItem.status || 'CONTACTED',
            notes: leadItem.notes || '',
          });
        }}
        className="text-xs hover:underline cursor-pointer"
        title="Click to update stage"
      >
        <span className={textColor}>{label}</span>
      </span>
    );
  };

  const getLeadQuality = useCallback((leadItem: Lead): string => {
    return getLeadQualityText(leadItem);
  }, []);

  const getBudgetReady = useCallback(
    (leadItem: Lead): React.ReactNode => {
      const meta = budgetMetaByLeadId.get(leadItem.id) ?? getLeadBudgetDetails(leadItem);
      const { formattedBudget, paymentStatus, fallbackLabel } = meta;

      if (formattedBudget || (paymentStatus && paymentStatus !== 'UNPAID')) {
        return (
          <div className="flex flex-col items-start gap-1">
            {formattedBudget && <span className="font-semibold text-[#007aff]">{formattedBudget}</span>}
            {paymentStatus === 'PAID' && (
              <span className="text-[11px] font-semibold text-emerald-700">
                Paid
              </span>
            )}
            {paymentStatus === 'PARTIAL' && (
              <span className="text-[11px] font-medium text-amber-700">
                Partial
              </span>
            )}
          </div>
        );
      }

      return fallbackLabel;
    },
    [budgetMetaByLeadId]
  );

  const excelStats = useMemo(() => {
    const work = previewRows.filter(
      (r) => (excelDefaultVisaType === 'AUTO' ? r.visaType : excelDefaultVisaType) === 'WORK_VISA'
    ).length;
    const study = previewRows.filter(
      (r) => (excelDefaultVisaType === 'AUTO' ? r.visaType : excelDefaultVisaType) === 'STUDY_VISA'
    ).length;
    const other = previewRows.filter(
      (r) => (excelDefaultVisaType === 'AUTO' ? r.visaType : excelDefaultVisaType) === 'OTHER_VISA'
    ).length;
    const ig = previewRows.filter((r) => r.platform === 'IG').length;
    const fb = previewRows.filter((r) => r.platform === 'FB').length;
    return { work, study, other, ig, fb };
  }, [previewRows, excelDefaultVisaType]);

  // Mobile candidate helpers
  const CRM_PAL = [
    ['#e6f6ea', '#1b8a3c'],
    ['#fdf1e4', '#b86a14'],
    ['#efecfa', '#5b47b5'],
    ['#e7f0ff', '#0866ff'],
    ['#fdecf2', '#c2255c'],
  ];

  const formatCrmKDate = (s?: string) => {
    if (!s) return '—';
    const d = new Date(s);
    if (isNaN(d.getTime())) return '—';
    return d
      .toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })
      .replace(',', ' ·')
      .replace(/ (am|pm)/i, (m) => m.toLowerCase());
  };

  const getCandidateInitial = (name?: string): string => {
    if (!name || !name.trim()) return 'C';
    try {
      const normalized = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim();
      const match = normalized.match(/[a-zA-Z0-9]/);
      if (match) return match[0].toUpperCase();
      return firstLetter(name);
    } catch {
      return 'C';
    }
  };

  const getCandidateAvatarColor = (str: string) => {
    const palettes = [
      { bg: '#EFF6FF', text: '#1D4ED8', border: '#BFDBFE' }, // Blue
      { bg: '#F5F3FF', text: '#6D28D9', border: '#DDD6FE' }, // Violet
      { bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' }, // Emerald
      { bg: '#FFF7ED', text: '#C2410C', border: '#FFEDD5' }, // Amber
      { bg: '#FDF2F8', text: '#BE185D', border: '#FBCFE8' }, // Rose
      { bg: '#F0FDFA', text: '#0F766E', border: '#99F6E4' }, // Teal
    ];
    let hash = 0;
    for (let i = 0; i < str.length; i++) hash = (hash << 5) - hash + str.charCodeAt(i);
    return palettes[Math.abs(hash) % palettes.length];
  };

  const getStatusBadgeConfig = (status?: string) => {
    const s = (status || 'CREATED').toUpperCase();
    switch (s) {
      case 'NEW':
      case 'NEW_LEAD':
      case 'CREATED':
        return { label: 'New Lead', bg: '#EFF6FF', text: '#1D4ED8', dot: '#3B82F6', border: '#DBEAFE' };
      case 'CONTACTED':
        return { label: 'Contacted', bg: '#FEF3C7', text: '#92400E', dot: '#F59E0B', border: '#FDE68A' };
      case 'QUALIFIED':
        return { label: 'Qualified', bg: '#F3E8FF', text: '#6B21A8', dot: '#A855F7', border: '#E9D5FF' };
      case 'COUNSELLING_COMPLETED':
        return { label: 'Counselling Completed', bg: '#F3E8FF', text: '#6B21A8', dot: '#A855F7', border: '#E9D5FF' };
      case 'PROPOSAL_SENT':
        return { label: 'Documents Received', bg: '#E0E7FF', text: '#3730A3', dot: '#6366F1', border: '#C7D2FE' };
      case 'NEGOTIATION':
        return { label: 'Application Started', bg: '#ECFDF5', text: '#065F46', dot: '#10B981', border: '#A7F3D0' };
      case 'CONVERTED':
        return { label: 'Admission Confirmed', bg: '#DCFCE7', text: '#166534', dot: '#22C55E', border: '#BBF7D0' };
      case 'WON':
        return { label: 'Visa Success', bg: '#DCFCE7', text: '#166534', dot: '#22C55E', border: '#BBF7D0' };
      case 'LOST':
        return { label: 'Lost', bg: '#FEE2E2', text: '#991B1B', dot: '#EF4444', border: '#FECACA' };
      default:
        return { label: formatMobileStatus(status), bg: '#F1F5F9', text: '#475569', dot: '#94A3B8', border: '#E2E8F0' };
    }
  };

  return (
    <div className="space-y-4">
      {/* ── MOBILE VIEW: Pure Candidates Directory (< 768px) ── */}
      <div className="block md:hidden">
        <div className="crm-k" id="crmK">
          {/* Header Bar */}
          <div className="top">
            <div className="hd">
              <h1>
                Candidates<span id="tot">{phoneTotal}</span>
              </h1>
              <i></i>
              <button className="ib" aria-label="Open board" onClick={() => navigate('/board')}>
                <svg viewBox="0 0 24 24">
                  <rect x="3.5" y="4" width="17" height="16" rx="2.5" />
                  <path d="M9.2 4v16M14.8 4v16" />
                </svg>
              </button>
              <button
                className={`ib ${visaTypeFilter !== 'ALL' || sortBy !== 'NEWEST' ? 'f' : ''}`}
                id="bf"
                aria-label="Filters"
                onClick={() => setShowMobileFilterDrawer(true)}
              >
                <svg viewBox="0 0 24 24">
                  <path d="M4 5h16l-6 8v6l-4-2v-5z" />
                </svg>
                <b></b>
              </button>
            </div>
            <div className="sr">
              <label className="sb">
                <svg viewBox="0 0 24 24">
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="M20 20l-4.5-4.5" />
                </svg>
                <input
                  id="q"
                  type="search"
                  placeholder="Search name, phone or city"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  className="!outline-none !ring-0 !border-0 focus:!outline-none focus:!ring-0 focus-visible:!outline-none focus-visible:!ring-0"
                  style={{ outline: 'none', boxShadow: 'none', border: 'none' }}
                />
              </label>
            </div>
            {(isFilterShown('category') || noCategories) && (
            <div className="tabs" aria-label="Program" style={{ paddingBottom: 2 }}>
              {programTabs.map(([value, label]) => (
                <button
                  key={value}
                  className={`tab ${visaTypeFilter === value ? 'on' : ''}`}
                  onClick={() => setVisaTypeFilter(value)}
                >
                  {label}
                  <i>{phoneProgramCount(value)}</i>
                </button>
              ))}
              {noCategories && <span style={{ alignSelf: 'center', fontSize: 13, color: '#8e8e93', whiteSpace: 'nowrap' }}>No category given to you yet. Ask your admin.</span>}
            </div>
            )}
            {isFilterShown('stage') && (
            <div className="tabs" id="tb" role="group" aria-label="Lead status">
              <button
                className={`tab ${statusFilter === 'ALL' ? 'on' : ''}`}
                onClick={() => pickStage('ALL')}
              >
                All<i>{phoneTotal}</i>
              </button>
              {phoneStages.filter((s) => s.count > 0 || statusFilter === s.value).map((s) => (
                <button
                  key={s.value}
                  className={`tab ${statusFilter === s.value ? 'on' : ''}`}
                  onClick={() => pickStage(s.value)}
                >
                  {s.label}<i>{s.count || (partOnly && needsAll ? '…' : 0)}</i>
                </button>
              ))}
            </div>
            )}
            {isFilterShown('callResult') && (
            <div className="tabs" role="group" aria-label="Call status">
              <span className="self-center shrink-0 pr-1 text-[12px] text-slate-500">Call status</span>
              <button className={`tab ${callResultFilter === 'ALL' ? 'on' : ''}`} onClick={() => setCallResultFilter('ALL')}>
                All
              </button>
              {statusChips.map((o) => (
                <button
                  key={o.value}
                  className={`tab ${callResultFilter === o.value ? 'on' : ''}`}
                  onClick={() => setCallResultFilter(o.value)}
                >
                  {o.label}{!partOnly && <i>{o.count}</i>}
                </button>
              ))}
            </div>
            )}
          </div>

          {/* Summary */}
          <div className="sum">
            <span id="sm">
              {partOnly && needsAll ? (error ? 'Not all leads are loaded' : 'Looking through all leads…') : `Showing ${displayedMobileLeads.length} of ${partOnly ? phoneTotal : filteredLeads.length} candidates`}
            </span>
            <button
              id="rs"
              style={{
                visibility:
                  visaTypeFilter !== 'ALL' ||
                  sortBy !== 'NEWEST' ||
                  statusFilter !== 'ALL' ||
                  callResultFilter !== 'ALL' ||
                  columnFilters.quality !== 'ALL' ||
                  dateRangeOn ||
                  searchTerm.trim().length > 0
                    ? 'visible'
                    : 'hidden',
              }}
              onClick={() => {
                setStatusFilter('ALL');
                setVisaTypeFilter('ALL');
                setPlatformFilter('ALL');
                setSortBy('NEWEST');
                setSearchTerm('');
                setCallResultFilter('ALL');
                updateColumnFilter('quality', 'ALL');
                clearDateRange();
              }}
            >
              Reset filters
            </button>
          </div>

          {/* List Rows */}
          {error && !loading && (
            <div className="mx-4 mb-2 flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700" role="alert">
              <span>{error}</span>
              <button type="button" className="shrink-0 font-semibold underline" onClick={() => fetchLeads()}>
                Retry
              </button>
            </div>
          )}
          <div id="ls">
            {(loading && rawLeads.length === 0) || (partOnly && needsAll && !error && displayedMobileLeads.length === 0) ? (
              <LeadsMobileSkeleton count={8} />
            ) : error && displayedMobileLeads.length === 0 ? null : displayedMobileLeads.length === 0 ? (
              <div className="em">
                <b>No candidates found</b>
                Try a different search or reset the filters.
              </div>
            ) : (
              displayedMobileLeads.map((lead) => {
                const rawPhone = (lead.phoneNumber || lead.phone || (lead as any).mobile || '').trim();
                const cleanPhone = rawPhone.replace(/\D/g, '');
                const waPhone = cleanPhone.startsWith('91')
                  ? cleanPhone
                  : cleanPhone.length === 10
                  ? `91${cleanPhone}`
                  : cleanPhone;
                const displayPhone = rawPhone
                  ? rawPhone.startsWith('+')
                    ? rawPhone
                    : `+${rawPhone}`
                  : '';
                const candidateName = (lead.customerName || lead.fullName || 'Candidate').trim();
                const initial = getCandidateInitial(candidateName);
                const p = CRM_PAL[(candidateName.charCodeAt(0) || 0) % CRM_PAL.length];

                const visaLabel = visaTypeLabel(lead.visaType);
                const statusLabel = formatMobileStatus(lead.status);
                const city = lead.city || lead.state || 'Tamil Nadu';
                const dateFormatted = formatCrmKDate(lead.createdAt || lead.createdTime || lead.inquiryDate);

                return (
                  <div
                    className="row"
                    key={lead.id}
                    onClick={() => navigate(`/leads/${encryptLeadId(lead.id)}`, { state: listState })}
                  >
                    <div className="av" style={{ background: p[0], color: p[1] }}>
                      {initial}
                    </div>
                    <div className="tx">
                      <div className="l1">
                        <span className="nm">{candidateName}</span>
                        <span className="vs">{visaLabel}</span>
                      </div>
                      <div className="l2">
                        {shownCallResult(lead) && (
                          <><span className={`font-medium ${shownCallResult(lead)?.color}`}>{shownCallResult(lead)?.label}</span> · </>
                        )}
                        {leadNo(lead) && `${leadNo(lead)} · `}{city} · {dateFormatted}
                      </div>
                      <div className="l3">
                        <span className="st">{statusLabel}</span>
                        {qualityOf(lead) && <span className={`text-[12px] font-semibold ${QUALITY_TEXT[qualityOf(lead)!]}`}>{qualityOf(lead)}</span>}
                        <span className="ph">{displayPhone}</span>
                      </div>
                    </div>
                    <div className="ac">
                      {cleanPhone ? (
                        <>
                          <a
                            className="w"
                            href={`https://wa.me/${waPhone}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="WhatsApp"
                            onClick={(e) => {
                              e.stopPropagation();
                              showMobileToast(`Opening WhatsApp for ${candidateName}…`);
                            }}
                          >
                            <img src="/icons/whatsapp.png" alt="WhatsApp" className="w-[22px] h-[22px] object-contain" />
                          </a>
                          <a
                            className="c"
                            href={`tel:${cleanPhone}`}
                            aria-label="Call"
                            onClick={(e) => {
                              e.stopPropagation();
                              showMobileToast(`Calling ${displayPhone || cleanPhone}…`);
                            }}
                          >
                            <img src="/icons/phone.png" alt="Call" className="w-[22px] h-[22px] object-contain" />
                          </a>
                        </>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Lazy loading: the next 10 leads load by themselves as you scroll */}
          {(displayedMobileLeads.length < filteredLeads.length || (partOnly && !needsAll && rawLeads.length > 0)) && (
            <div ref={mobileSentinelRef} className="h-10 w-full flex items-center justify-center text-[13px] text-slate-500">
              {partOnly && !needsAll && displayedMobileLeads.length >= filteredLeads.length &&
                (stepFailed ? (
                  <button type="button" className="h-10 px-4 font-medium text-[#007aff]" onClick={() => fetchNextStep()}>
                    Could not load more. Tap to try again
                  </button>
                ) : (
                  'Loading more leads…'
                ))}
            </div>
          )}

          {/* Floating Action Button (New Lead) */}
          {!isSupport && (
          <button
            className="fab"
            id="nw"
            aria-label="New lead"
            onClick={() => {
              setModalTab('manual');
              setShowAddModal(true);
            }}
            style={{ padding: 0, overflow: 'hidden', background: 'none', border: 0 }}
          >
            <img src="/icons/plus-fab.png" alt="Add lead" className="w-full h-full object-cover" />
          </button>
          )}

          {/* Bottom Filter Sheet */}
          <div
            className={`ov ${showMobileFilterDrawer ? 'show' : ''}`}
            id="ov"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowMobileFilterDrawer(false);
            }}
          >
            <div className="sheet" id="sh">
              <div className="gr"></div>
              <h2>Filters</h2>
              {categoryUseful && (
                <>
              <h4>Visa type</h4>
              <div className="chips">
                {programTabs.map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    className={`chip ${visaTypeFilter === v ? 'on' : ''}`}
                    onClick={() => setVisaTypeFilter(v)}
                  >
                    {label}
                  </button>
                ))}
              </div>
                </>
              )}
              {isAdmin && (
                <>
                  <h4>Lead date</h4>
                  <div className="date-range">
                    <label>
                      From
                      <DateField value={dateFrom} max={dateTo || undefined} onChange={setDateFrom} />
                    </label>
                    <label>
                      To
                      <DateField value={dateTo} min={dateFrom || undefined} onChange={setDateTo} />
                    </label>
                  </div>
                </>
              )}
              <h4>Lead quality</h4>
              <div className="chips">
                {[['ALL', 'All'], ...LEAD_QUALITIES.map((q) => [q, q]), ['NONE', 'Not set']].map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    className={`chip ${columnFilters.quality === v ? 'on' : ''}`}
                    onClick={() => updateColumnFilter('quality', v)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <h4>Sort by</h4>
              <div className="chips">
                {[
                  ['NEWEST', 'Newest'],
                  ['OLDEST', 'Oldest'],
                  ['NAME', 'Name A–Z'],
                ].map(([s, label]) => (
                  <button
                    key={s}
                    type="button"
                    className={`chip ${sortBy === s ? 'on' : ''}`}
                    onClick={() => setSortBy(s as any)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <h4>Show on this page</h4>
              <div className="chips">
                {topFilterChoices
                  .filter((c) => c.key === 'category' || c.key === 'stage' || c.key === 'callResult')
                  .map((c) => (
                    <button key={c.key} type="button" aria-pressed={c.on} className={`chip ${c.on ? 'on' : ''}`} onClick={c.onToggle}>
                      {c.label}
                    </button>
                  ))}
              </div>
              <div className="ft">
                <button
                  type="button"
                  onClick={() => {
                    setVisaTypeFilter('ALL');
                    setSortBy('NEWEST');
                    updateColumnFilter('quality', 'ALL');
                    clearDateRange();
                  }}
                >
                  Reset
                </button>
                <button
                  type="button"
                  className="p"
                  onClick={() => setShowMobileFilterDrawer(false)}
                >
                  Show results
                </button>
              </div>
            </div>
          </div>

          {/* Toast Notification */}
          <div className={`toast ${mobileToast ? 'show' : ''}`} id="toast">
            {mobileToast}
          </div>
        </div>
      </div>

      {/* ── DESKTOP VIEW: Full Cross-Device Enterprise Table & List (>= 768px) ── */}
      <div className="leads-desk hidden md:block space-y-4">
      {/* Executive Clean Header Bar */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 font-sf-display">
            Candidates
          </h1>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            onClick={() => fetchLeads()}
            disabled={loading}
            className="p-2 sm:px-2.5 sm:py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition cursor-pointer shadow-2xs"
            title="Refresh candidates"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin text-blue-600' : ''} />
          </button>

          {!isSupport && (
          <>
          <button
            onClick={() => {
              setModalTab('excel');
              setShowAddModal(true);
            }}
            className="px-2.5 py-1.5 sm:px-3 sm:py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
            title="Import candidate leads directly from Excel or CSV spreadsheet"
          >
            <FileSpreadsheet size={14} className="text-blue-600" />
            <span className="hidden sm:inline">Import Excel</span>
            <span className="sm:hidden text-xs">Import</span>
          </button>

          <button
            onClick={() => {
              setModalTab('manual');
              setShowAddModal(true);
            }}
            className="px-3 py-1.5 sm:px-3.5 sm:py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition cursor-pointer flex items-center gap-1.5"
          >
            <Plus size={14} />
            <span className="hidden xs:inline">New Candidate</span>
            <span className="xs:hidden">New</span>
          </button>
          </>
          )}
        </div>
      </div>

      {/* Filter & Search Bar Card (Mobile-First Clean Design) */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-2xs space-y-3">
        {/* Row 1: Search + Mobile Filter Toggle + View Mode Toggle */}
        <div className="flex items-center gap-2">
          {/* Instant Search Bar */}
          <div className="relative flex-1 min-w-0">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search candidate name, mobile, email..."
              className="w-full !pl-9 pr-8 py-1.5 h-[36px] bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 focus:border-blue-500 rounded-lg text-xs text-slate-900 shadow-2xs focus:outline-none focus:ring-1 focus:ring-blue-500 transition-all placeholder:text-slate-400"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Filter Toggle Button (Mobile) */}
          <button
            type="button"
            onClick={() => setShowMobileFilters((prev) => !prev)}
            className={`md:hidden h-[36px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
              showMobileFilters || activeSecondaryFilterCount > 0
                ? 'bg-blue-50 border-blue-300 text-blue-700'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
            title="Filter by Program, Source, or Sort"
          >
            <Filter size={13} />
            <span className="hidden xs:inline">Filters</span>
            {activeSecondaryFilterCount > 0 && (
              <span className="w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] flex items-center justify-center font-bold">
                {activeSecondaryFilterCount}
              </span>
            )}
          </button>

          <CustomizeView
            login={((currentUser as any)?.login || '').toLowerCase()}
            filters={filterChoices}
            columns={columnChoices}
            onShowAll={() => setLeadsView({ hiddenFilters: [], hiddenColumns: [], columnFilterRow: true })}
          />

          {/* View Toggle (List vs Table) */}
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg text-xs font-medium shrink-0 border border-slate-200 h-[36px]">
            <button
              type="button"
              onClick={() => {
                setViewMode('list');
                localStorage.setItem('ssa_leads_view_mode_v2', 'list');
                localStorage.setItem('ssa_leads_view_mode', 'list');
              }}
              className={`flex items-center gap-1 px-2 sm:px-2.5 h-[28px] rounded-md text-xs font-medium transition cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
              title="Grouped List View"
            >
              <LayoutList size={13} strokeWidth={2} />
              <span className="hidden sm:inline">List</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('table');
                localStorage.setItem('ssa_leads_view_mode_v2', 'table');
                localStorage.setItem('ssa_leads_view_mode', 'table');
              }}
              className={`flex items-center gap-1 px-2 sm:px-2.5 h-[28px] rounded-md text-xs font-medium transition cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
              title="Multi-column Table View"
            >
              <Table size={13} strokeWidth={2} />
              <span className="hidden sm:inline">Table</span>
            </button>
          </div>
        </div>

        {/* Row 2: lead status (the main one) */}
        {isFilterShown('stage') && (
        <div className="flex flex-wrap items-center gap-1.5 py-0.5" role="group" aria-label="Lead status">
          <span className="w-[76px] shrink-0 text-xs text-slate-500">Lead status</span>
          <button
            onClick={() => pickStage('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
              statusFilter === 'ALL'
                ? 'bg-slate-900 text-white font-semibold shadow-2xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            All ({deskAndPlatformScopedLeads.length})
          </button>
          {stageOptions.map((st) => {
            const count = deskAndPlatformScopedLeads.filter((l) => (l.status || 'CREATED') === st.value).length;
            const active = statusFilter === st.value;
            return (
              <button
                key={st.value}
                onClick={() => pickStage(st.value)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white font-semibold shadow-2xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                <span>{st.label}</span>
                {count > 0 && (
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-semibold ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-600 border border-slate-200'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        )}

        {/* Row 3: call status, set by staff after a call; it narrows down the chosen lead status */}
        {isFilterShown('callResult') && (
        <div className="flex flex-wrap items-center gap-1.5 py-0.5" role="group" aria-label="Call status">
          <span className="w-[76px] shrink-0 text-xs text-slate-500">Call status</span>
          <button
            onClick={() => setCallResultFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
              callResultFilter === 'ALL' ? 'bg-slate-900 text-white font-semibold shadow-2xs' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            All
          </button>
            {statusChips.map((o) => {
              const active = callResultFilter === o.value;
              return (
                <button
                  key={o.value}
                  onClick={() => setCallResultFilter(o.value)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
                    active ? 'bg-slate-900 text-white font-semibold shadow-2xs' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <span>{o.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-semibold ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-600 border border-slate-200'
                    }`}
                  >
                    {o.count}
                  </span>
                </button>
              );
            })}
        </div>
        )}

        {/* Collapsible Secondary Filters: Visa Desk + Platform + Sort */}
        {(noCategories || ['category', 'source', 'sort', 'dateRange'].some(isFilterShown)) && (
        <div className={`${showMobileFilters ? 'flex' : 'hidden'} md:flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100`}>
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            {/* Visa Desk Filter Buttons */}
            {isFilterShown('category') && (
              <div className="flex items-center h-[36px] bg-slate-100 p-0.5 rounded-lg border border-slate-200 overflow-x-auto no-scrollbar w-full sm:w-auto">
                {programTabs.map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => handleVisaTabChange(value)}
                    className={`px-2.5 !py-0 !h-full !min-h-0 !min-w-0 !leading-none text-[13px] rounded-md transition-all whitespace-nowrap ${
                      visaTypeFilter === value
                        ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {noCategories && <span className="text-[12px] text-slate-500">No category given to you yet. Ask your admin.</span>}

            {/* Platform Filter */}
            {isFilterShown('source') && (
            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="h-[32px] pl-2.5 pr-7 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 font-medium focus:outline-none focus:border-blue-500 shadow-2xs transition-colors cursor-pointer flex-1 sm:flex-initial"
            >
              {SOURCE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.value === 'ALL' ? 'All Sources' : o.label}</option>
              ))}
            </select>
            )}

            {/* Sort */}
            {isFilterShown('sort') && (
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="h-[32px] pl-2.5 pr-7 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 font-medium focus:outline-none focus:border-blue-500 shadow-2xs transition-colors cursor-pointer flex-1 sm:flex-initial"
            >
              <option value="NEWEST">Newest Inquiries</option>
              <option value="OLDEST">Oldest Inquiries</option>
              <option value="NAME">Name (A–Z)</option>
            </select>
            )}

            {/* Date range (admins): the day the lead came in */}
            {isFilterShown('dateRange') && (
              <div className="date-range" role="group" aria-label="Lead date">
                <label>
                  From
                  <DateField value={dateFrom} max={dateTo || undefined} onChange={setDateFrom} />
                </label>
                <label>
                  To
                  <DateField value={dateTo} min={dateFrom || undefined} onChange={setDateTo} />
                </label>
                {dateRangeOn && (
                  <button type="button" onClick={clearDateRange} className="text-xs font-medium text-blue-600 hover:underline cursor-pointer">
                    Clear dates
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} className="text-rose-600" />
            <span>{error}</span>
          </div>
          <button onClick={() => fetchLeads()} className="underline font-semibold hover:text-rose-900">
            Retry
          </button>
        </div>
      )}

      {/* ── Apple HIG Lists and Tables (https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) ── */}
      {viewMode === 'list' ? (
        /* ── Full Cross-Device Apple Inset Grouped List View ── */
        <div className="space-y-2.5">
          {activeColumnFilterCount > 0 && (
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-white border border-black/[0.06] text-[13px] font-sf">
              <span className="text-[#3c3c43]">
                Filtered to {filteredLeads.length} of {deskAndPlatformScopedLeads.length} candidates
              </span>
              <button
                type="button"
                onClick={() => clearColumnFilters(false)}
                className="text-[#007aff] font-normal hover:opacity-70 transition-opacity cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}
          <IosLeadList
            leads={paginatedLeads}
            listState={listState}
            loading={loading}
            totalLeads={filteredLeads.length}
            currentPage={currentPage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            onToggleContacted={handleToggleContacted}
            onOpenStatusModal={(lead, e) => {
              e.stopPropagation();
              setStatusModalLead(lead);
              setStatusForm({
                status: lead.status || 'CONTACTED',
                notes: lead.notes || '',
              });
            }}
            onDeleteLead={isAdmin ? handleDeleteLead : undefined}
            getLeadQuality={getLeadQuality}
            getBudgetReady={getBudgetReady}
            formatDate={formatDate}
          />
        </div>
      ) : (
        /* ── Candidate Table Directory (Responsive with smooth horizontal scroll) ── */
        <div className="space-y-2.5">
          {/* Candidate Table Directory Header */}
          <div className="flex items-center justify-between gap-2 px-2 sm:px-3 text-xs select-none">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold text-slate-800 uppercase tracking-wider text-[11px] truncate">
                Candidate Directory
              </span>
              <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md shrink-0">
                {filteredLeads.length}
              </span>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-4 shrink-0 text-xs">
              {activeColumnFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => clearColumnFilters(false)}
                  className="font-medium text-blue-600 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
              <span className="text-slate-500 font-medium">
                Page {currentPage} of {totalPages}
              </span>
            </div>
          </div>

          {/* Apple HIG Inset Grouped Table Container */}
          <div className="bg-white rounded-[18px] sm:rounded-[22px] border border-black/[0.08] shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden font-sf">
            <div className="hidden sm:block overflow-x-auto">
              <table
                ref={tableRef}
                style={{ width: `${totalTableWidth}px`, minWidth: '100%' }}
                className="text-left text-xs border-collapse table-fixed"
              >
                <colgroup>
                  {visibleColumns.map((col) => (
                    <col key={col.key} style={{ width: `${Math.round(columnWidths[col.key] * tableScale)}px` }} />
                  ))}
                </colgroup>
                <thead>
                  <tr className="bg-[#fbfbfd] border-b border-black/[0.06] text-[12px] font-medium text-[#8e8e93] select-none">
                    {visibleColumns.map((col) => {
                      const isColFiltered =
                        (col.key === 'leadId' && columnFilters.leadId.trim().length > 0) ||
                        (col.key === 'leadSource' && platformFilter !== 'ALL') ||
                        (col.key === 'campaignName' && columnFilters.campaignName !== 'ALL') ||
                        (col.key === 'candidateName' && columnFilters.candidateName.trim().length > 0) ||
                        (col.key === 'mobileNumber' && columnFilters.mobileNumber.trim().length > 0) ||
                        (col.key === 'callResult' && callResultFilter !== 'ALL') ||
                        (col.key === 'whatsapp' && columnFilters.whatsapp !== 'ALL') ||
                        (col.key === 'city' && columnFilters.city.trim().length > 0) ||
                        (col.key === 'budget' && columnFilters.budget !== 'ALL') ||
                        (col.key === 'quality' && columnFilters.quality !== 'ALL') ||
                        (col.key === 'followUpDate' && Boolean(columnFilters.followUpDate)) ||
                        (col.key === 'followUpStatus' && columnFilters.followUpStatus !== 'ALL') ||
                        (col.key === 'currentStage' && statusFilter !== 'ALL') ||
                        (col.key === 'remarks' && columnFilters.remarks.trim().length > 0);

                      return (
                        <th
                          key={col.key}
                          className={`py-3 px-3.5 whitespace-nowrap relative border-r border-black/[0.06] last:border-r-0 overflow-hidden ${col.alignRight ? 'text-right' : ''
                            } ${isColFiltered ? 'text-[#1c1c1e] font-semibold' : ''}`}
                        >
                          <div className={`truncate ${col.alignRight ? 'pr-1' : 'pr-1.5'}`}>
                            {col.label}
                          </div>
                          <div
                            role="separator"
                            aria-orientation="vertical"
                            aria-label={`Resize ${col.label} column`}
                            title="Drag to resize · Double-click to fit"
                            onPointerDown={(e) => handleStartColumnResize(col.key, e)}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              handleAutoFitColumn(col.key);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-0 right-0 h-full w-2.5 cursor-col-resize z-10 flex justify-end group/resize touch-none"
                          >
                            <span
                              className={`h-full transition-colors ${resizingCol === col.key
                                ? 'w-[2px] bg-[#007aff]'
                                : 'w-[2px] bg-transparent group-hover/resize:bg-[#007aff]/60'
                                }`}
                            />
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                  {showColumnFilters && (
                    <tr className="bg-[#fbfbfd] border-b border-black/[0.06]">
                      {isColumnShown('leadId') && (
                      <TableTextFilterCell
                        value={columnFilters.leadId}
                        onChange={(val) => updateColumnFilter('leadId', val)}
                        placeholder="Search"
                        ariaLabel="Filter by Lead ID"
                      />
                      )}
                      {isColumnShown('callResult') && (
                      <TableSelectFilterCell
                        value={callResultFilter}
                        onChange={setCallResultFilter}
                        ariaLabel="Filter by call status"
                        options={[{ value: 'ALL', label: 'All' }, ...statusChips.map((o) => ({ value: o.value, label: o.label }))]}
                      />
                      )}
                      {isColumnShown('leadSource') && (
                      <TableSelectFilterCell
                        value={platformFilter}
                        onChange={setPlatformFilter}
                        ariaLabel="Filter by Lead Source"
                        options={SOURCE_OPTIONS}
                      />
                      )}
                      {isColumnShown('campaignName') && (
                      <TableSelectFilterCell
                        value={columnFilters.campaignName}
                        onChange={(val) => updateColumnFilter('campaignName', val)}
                        ariaLabel="Filter by Campaign Name"
                        options={campaignFilterOptions}
                      />
                      )}
                      <TableTextFilterCell
                        value={columnFilters.candidateName}
                        onChange={(val) => updateColumnFilter('candidateName', val)}
                        placeholder="Search"
                        ariaLabel="Filter by Candidate Name"
                      />
                      {isColumnShown('mobileNumber') && (
                      <TableTextFilterCell
                        value={columnFilters.mobileNumber}
                        onChange={(val) => updateColumnFilter('mobileNumber', val)}
                        placeholder="Search"
                        ariaLabel="Filter by Mobile Number"
                      />
                      )}
                      {isColumnShown('whatsapp') && (
                      <TableSelectFilterCell
                        value={columnFilters.whatsapp}
                        onChange={(val) => updateColumnFilter('whatsapp', val)}
                        ariaLabel="Filter by WhatsApp Number"
                        options={whatsappOptions}
                      />
                      )}
                      {isColumnShown('city') && (
                      <TableTextFilterCell
                        value={columnFilters.city}
                        onChange={(val) => updateColumnFilter('city', val)}
                        placeholder="Search"
                        ariaLabel="Filter by City"
                        suggestions={cityOptions}
                      />
                      )}
                      {isColumnShown('budget') && (
                      <TableSelectFilterCell
                        value={columnFilters.budget}
                        onChange={(val) => updateColumnFilter('budget', val)}
                        ariaLabel="Filter by Budget / Payment"
                        options={budgetFilterOptions}
                      />
                      )}
                      {isColumnShown('quality') && (
                      <TableSelectFilterCell
                        value={columnFilters.quality}
                        onChange={(val) => updateColumnFilter('quality', val)}
                        ariaLabel="Filter by Lead Quality"
                        options={qualityOptions}
                      />
                      )}
                      {isColumnShown('followUpDate') && (
                      <th className="py-2 px-1.5 align-middle font-normal overflow-hidden border-r border-black/[0.04] last:border-r-0">
                        <div className="flex items-center gap-1 w-full min-w-0">
                          <DateField
                            value={columnFilters.followUpDate}
                            onChange={(value) => updateColumnFilter('followUpDate', value)}
                            aria-label="Filter by Follow-up Date"
                            className={`h-[30px] flex-1 min-w-0 px-2 rounded-md text-[12px] border transition-colors bg-white ${columnFilters.followUpDate
                                ? 'border-blue-600 text-slate-900 font-semibold shadow-2xs'
                                : 'border-slate-300 hover:border-slate-400 text-slate-700 font-normal shadow-2xs'
                              }`}
                          />
                          {columnFilters.followUpDate && (
                            <button
                              type="button"
                              onClick={() => updateColumnFilter('followUpDate', '')}
                              title="Clear Follow-up Date"
                              className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer shrink-0"
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>
                      </th>
                      )}
                      {isColumnShown('followUpStatus') && (
                      <TableSelectFilterCell
                        value={columnFilters.followUpStatus}
                        onChange={(val) => updateColumnFilter('followUpStatus', val)}
                        ariaLabel="Filter by Follow-up Status"
                        options={followUpStatusFilterOptions}
                      />
                      )}
                      {isColumnShown('currentStage') && (
                      <TableSelectFilterCell
                        value={statusFilter}
                        onChange={setStatusFilter}
                        ariaLabel="Filter by Current Stage"
                        options={[{ value: 'ALL', label: 'All' }, ...stageOptions]}
                      />
                      )}
                      {isColumnShown('remarks') && (
                      <TableTextFilterCell
                        value={columnFilters.remarks}
                        onChange={(val) => updateColumnFilter('remarks', val)}
                        placeholder="Search"
                        ariaLabel="Filter by Remarks"
                      />
                      )}
                      <th className="py-2 px-3.5 text-right align-middle font-normal overflow-hidden">
                        {activeColumnFilterCount > 0 && (
                          <button
                            type="button"
                            onClick={() => clearColumnFilters(false)}
                            className="text-[12px] font-normal text-[#007aff] hover:opacity-70 transition-opacity cursor-pointer whitespace-nowrap"
                          >
                            Reset
                          </button>
                        )}
                      </th>
                    </tr>
                  )}
                </thead>
                <tbody className="leads-grid">
                  {loading && rawLeads.length === 0 ? (
                    Array.from({ length: 8 }).map((_, i) => (
                      <tr key={i} className="animate-fadeIn">
                        {visibleColumns.map((c) => (
                          <td key={c.key} className="px-3.5 py-3.5"><SkeletonBlock className="w-3/4 h-4 rounded" /></td>
                        ))}
                      </tr>
                    ))
                  ) : paginatedLeads.length === 0 ? (
                    <tr>
                      <td colSpan={visibleColumns.length} className="py-12 text-center text-[#8e8e93]">
                        {loading ? (
                          <span className="flex items-center justify-center">
                            <DotsLoader size="md" label="Loading candidates..." />
                          </span>
                        ) : (
                          <div className="space-y-2">
                            <div>
                              <p className="text-[#1c1c1e] font-semibold text-sm">No candidate records match your criteria</p>
                            </div>
                            {(activeColumnFilterCount > 0 || searchTerm.trim().length > 0 || dateRangeOn) && (
                              <button
                                type="button"
                                onClick={() => {
                                  clearColumnFilters(true);
                                  clearDateRange();
                                }}
                                className="text-[13px] font-medium text-[#007aff] hover:opacity-70 transition-opacity cursor-pointer"
                              >
                                Clear Filters
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ) : (
                    paginatedLeads.map((lead) => {
                      const plat = (lead.platform && PLATFORMS[lead.platform]) || PLATFORMS.OTHER;

                      return (
                        <tr
                          key={lead.id}
                          onClick={() => navigate(`/leads/${encryptLeadId(lead.id)}`, { state: listState })}
                          className="cursor-pointer group"
                        >
                          {/* Lead ID */}
                          {isColumnShown('leadId') && (
                          <td data-col="leadId" className="py-3 px-3.5 whitespace-nowrap overflow-hidden">
                            <span className="font-semibold text-xs text-[#1c1c1e] block truncate">{leadNo(lead) ? `#${leadNo(lead)}` : '—'}</span>
                          </td>
                          )}

                          {/* Status (result of the last call) */}
                          {isColumnShown('callResult') && (
                          <td data-col="callResult" className="py-2 px-1.5 whitespace-nowrap overflow-hidden">
                            <StatusCell lead={lead} saving={savingStatusId === lead.id} onPick={(result) => handlePickStatus(lead, result)} />
                          </td>
                          )}

                          {/* Lead Source */}
                          {isColumnShown('leadSource') && (
                          <td data-col="leadSource" className="py-3 px-3.5 whitespace-nowrap overflow-hidden">
                            <span className="font-semibold text-xs text-[#1c1c1e] block truncate" title={leadSourceOf(lead)}>
                              {leadSourceOf(lead)}
                            </span>
                            {(lead.platform === 'IG' || lead.platform === 'FB') && <span className="block truncate text-[11px] text-slate-500">{plat.label}</span>}
                          </td>
                          )}

                          {/* Campaign Name */}
                          {isColumnShown('campaignName') && (
                          <td data-col="campaignName" className="py-3 px-3.5 overflow-hidden">
                            {(() => {
                              const src = getLeadSourceLabel(lead);
                              return (
                                <div
                                  className={`text-xs truncate w-full ${
                                    src.kind === 'campaign'
                                      ? 'font-medium text-[#1c1c1e]'
                                      : src.kind === 'organic'
                                        ? 'font-normal text-slate-500 italic'
                                        : src.kind === 'unmapped'
                                          ? 'font-medium text-amber-600'
                                          : 'font-medium text-[#1c1c1e]'
                                  }`}
                                  title={
                                    src.kind === 'organic'
                                      ? 'Meta marked this lead as organic — it was never attached to a paid ad/campaign.'
                                      : src.kind === 'unmapped'
                                        ? 'No campaign was recorded for this lead. Older leads defaulted to "not organic" when Meta or the import file did not say; newer ones mean Meta returned no campaign details.'
                                        : src.text
                                  }
                                >
                                  {src.text}
                                </div>
                              );
                            })()}
                          </td>
                          )}

                          {/* Candidate Name */}
                          <td data-col="candidateName" className="py-3 px-3.5 overflow-hidden">
                            <div className="font-semibold text-[13px] text-[#1c1c1e] group-hover:text-[#007aff] transition-colors break-words" title={lead.customerName || 'Candidate'}>
                              {lead.customerName || 'Candidate'}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-[#8e8e93] mt-0.5 min-w-0">
                              {/* Only here when its own column is hidden */}
                              {!isColumnShown('leadId') && leadNo(lead) && <span className="shrink-0 font-semibold text-[#3c3c43]">#{leadNo(lead)}</span>}
                              {!isColumnShown('leadId') && leadNo(lead) && lead.email && <span className="shrink-0">·</span>}
                              {lead.email && <span className="truncate">{lead.email}</span>}
                            </div>
                          </td>

                          {/* Mobile Number */}
                          {isColumnShown('mobileNumber') && (
                          <td data-col="mobileNumber" className="py-3 px-3.5 whitespace-nowrap overflow-hidden">
                            <span className="font-sf-mono text-[12px] text-[#1c1c1e] font-medium tracking-tight block truncate" title={lead.phoneNumber || '—'}>
                              {lead.phoneNumber || '—'}
                            </span>
                          </td>
                          )}

                          {/* WhatsApp Number */}
                          {isColumnShown('whatsapp') && (
                          <td data-col="whatsapp" className="py-3 px-3.5 whitespace-nowrap overflow-hidden text-xs text-[#1c1c1e]">
                            <span className="block truncate">{lead.phoneNumber ? 'Yes' : '—'}</span>
                          </td>
                          )}

                          {/* City */}
                          {isColumnShown('city') && (
                          <td data-col="city" className="py-3 px-3.5 whitespace-nowrap overflow-hidden">
                            <span className="text-xs text-[#1c1c1e] capitalize block truncate" title={lead.city || lead.location || '—'}>
                              {lead.city || lead.location || '—'}
                            </span>
                          </td>
                          )}

                          {/* Budget Ready */}
                          {isColumnShown('budget') && (
                          <td data-col="budget" className="py-3 px-3.5 whitespace-nowrap overflow-hidden text-xs text-[#1c1c1e]">
                            {getBudgetReady(lead)}
                          </td>
                          )}

                          {/* Lead Quality */}
                          {isColumnShown('quality') && (
                          <td data-col="quality" className="py-3 px-3.5 whitespace-nowrap overflow-hidden text-xs text-[#1c1c1e]">
                            <select
                              aria-label={`Lead quality of ${lead.customerName || 'candidate'}`}
                              value={qualityOf(lead) || ''}
                              disabled={savingQualityId === lead.id}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => handlePickQuality(lead, (e.target.value || null) as LeadQuality | null)}
                              data-quality={qualityOf(lead) || undefined}
                              className="quality-pick"
                            >
                              <option value="">—</option>
                              {LEAD_QUALITIES.map((q) => (
                                <option key={q} value={q}>{q}</option>
                              ))}
                            </select>
                          </td>
                          )}

                          {/* Follow-up Date */}
                          {isColumnShown('followUpDate') && (
                          <td data-col="followUpDate" className="py-3 px-3.5 text-[#64748b] text-[11px] whitespace-nowrap font-normal overflow-hidden text-ellipsis" title={formatDate(lead.followUpDate || lead.createdTime || lead.createdAt)}>
                            {formatDate(lead.followUpDate || lead.createdTime || lead.createdAt)}
                          </td>
                          )}

                          {/* Follow-up Status */}
                          {isColumnShown('followUpStatus') && (
                          <td data-col="followUpStatus" className="py-3 px-3.5 whitespace-nowrap overflow-hidden">
                            <span className="text-xs font-medium text-[#1c1c1e] block truncate" title={getFollowUpStatusText(lead)}>
                              {getFollowUpStatusText(lead)}
                            </span>
                          </td>
                          )}

                          {/* Current Stage */}
                          {isColumnShown('currentStage') && (
                          <td data-col="currentStage" className="py-3 px-3.5 whitespace-nowrap overflow-hidden text-ellipsis">
                            {renderStageBadge(lead)}
                          </td>
                          )}

                          {/* Remarks */}
                          {isColumnShown('remarks') && (
                          <td data-col="remarks" className="py-3 px-3.5 overflow-hidden">
                            <div className="text-[11px] text-[#475569] truncate w-full" title={lead.notes || '—'}>
                              {lead.notes || '—'}
                            </div>
                          </td>
                          )}

                          {/* Outreach & Actions (Clean macOS Style Icon Buttons with Chevron) */}
                          <td data-col="actions" className="py-3 px-3.5 text-right overflow-hidden" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-0.5">
                              {lead.phoneNumber && (
                                <>
                                  <a
                                    href={`https://wa.me/${lead.phoneNumber.replace(
                                      /\D/g,
                                      ''
                                    )}?text=Hello%20${encodeURIComponent(
                                      lead.customerName || ''
                                    )},%20greetings%20from%20our%20Overseas%20Visa%20Consultancy!%20We%20received%20your%20${encodeURIComponent(
                                      lead.visaType === 'WORK_VISA' ? 'Work Visa' : 'Study Visa'
                                    )}%20inquiry.`}
                                    target="_blank"
                                    rel="noreferrer"
                                    title="WhatsApp Direct Chat"
                                    className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-emerald-50 transition-colors"
                                  >
                                    <img src="/icons/whatsapp.png" alt="WhatsApp" className="w-4 h-4 object-contain" />
                                  </a>
                                  <a
                                    href={`tel:${lead.phoneNumber}`}
                                    title="Call Candidate"
                                    className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-blue-50 transition-colors"
                                  >
                                    <img src="/icons/phone.png" alt="Call" className="w-4 h-4 object-contain" />
                                  </a>
                                </>
                              )}
                              <button
                                onClick={() => navigate(`/leads/${encryptLeadId(lead.id)}`, { state: listState })}
                                title="Inspect Candidate Dossier"
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8e8e93] hover:text-[#1c1c1e] hover:bg-black/[0.05] transition-colors"
                              >
                                <Eye size={14} />
                              </button>
                              {isAdmin && (
                                <button
                                  onClick={() => handleDeleteLead(lead.id, lead.customerName)}
                                  title="Delete Lead"
                                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8e8e93] hover:text-[#ff3b30] hover:bg-[#ff3b30]/10 transition-colors"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}

                              {/* Apple Disclosure Chevron */}
                              <button
                                type="button"
                                onClick={() => navigate(`/leads/${encryptLeadId(lead.id)}`, { state: listState })}
                                title="Open Candidate Profile"
                                className="p-1 text-[#c7c7cc] group-hover:text-[#007aff] transition-colors ml-0.5"
                              >
                                <ChevronRight size={16} strokeWidth={2.4} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Expandable Lead Cards (Zero side scroll, details expand on click) */}
            <div className="sm:hidden divide-y divide-black/[0.06]">
              {paginatedLeads.length === 0 ? (
                <div className="py-12 px-4 text-center text-[#8e8e93] text-xs">
                  No candidates match the filter criteria.
                </div>
              ) : (
                paginatedLeads.map((lead) => {
                  const isExpanded = expandedLeadIds.has(lead.id);
                  const cleanPhone = (lead.phoneNumber || '').replace(/[^0-9]/g, '');
                  const cleanName = (lead.customerName || 'Candidate')
                    .replace(/[\uFFFD\uFFFE\uFFFF]/g, '')
                    .trim();
                  const quality = getLeadQualityText(lead);
                  const stage = (lead.status || 'CREATED').toUpperCase();
                  const stageInfo = LEAD_STATUSES[stage as keyof typeof LEAD_STATUSES] || {
                    label: stage,
                    color: 'bg-slate-100 text-slate-700',
                  };

                  return (
                    <div key={lead.id} className="bg-white transition-colors">
                      {/* Card Summary Header: ALWAYS fits mobile screen, NO side scroll */}
                      <button
                        type="button"
                        onClick={() => toggleLeadExpand(lead.id)}
                        className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 active:bg-slate-100/70 transition-colors cursor-pointer select-none"
                      >
                        <IosPlatformSquircle
                          platform={lead.platform}
                          visaType={lead.visaType}
                          customerName={lead.customerName}
                          size={40}
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-[14px] text-slate-900 truncate">
                              {cleanName}
                            </span>
                            <span className="text-[10px] font-medium text-slate-500 shrink-0">
                              · {visaTypeLabel(lead.visaType)}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5 truncate">
                            <span className="font-mono text-slate-700 font-medium">{lead.phoneNumber || 'No phone'}</span>
                            {(lead.city || lead.location) && <span>· {lead.city || lead.location}</span>}
                            {lead.createdTime && (
                              <span className="text-slate-400">· {formatIndianTime(lead.createdTime)}</span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 mt-1">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${stageInfo.color || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                              {stageInfo.label || stage}
                            </span>
                            {quality !== '—' && (
                              <span className={`text-[10px] font-bold ${quality === 'Hot' ? 'text-red-600' : quality === 'Warm' ? 'text-amber-600' : 'text-slate-500'}`}>
                                {quality}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Expand / Collapse Indicator */}
                        <div className="flex items-center gap-1 shrink-0 text-slate-400">
                          <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-500">
                            <ChevronDown
                              size={14}
                              className={`transition-transform duration-200 ${isExpanded ? 'rotate-180 text-[#007aff]' : 'rotate-0'}`}
                            />
                          </div>
                        </div>
                      </button>

                      {/* Card Expanded Details (Hidden by default, shown when card is clicked) */}
                      {isExpanded && (
                        <div className="px-3.5 pb-3.5 pt-1 border-t border-slate-100 bg-slate-50/50 space-y-3 animate-in fade-in duration-150 text-xs">
                          {/* 2-Column Details Grid */}
                          <div className="grid grid-cols-2 gap-2 pt-2">
                            <div className="p-2 rounded-lg bg-white border border-slate-200/80">
                              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">Lead Source</span>
                              <span className="font-medium text-slate-800 text-[11px] truncate block mt-0.5">
                                {leadSourceOf(lead)}
                              </span>
                            </div>

                            <div className="p-2 rounded-lg bg-white border border-slate-200/80">
                              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">Campaign Name</span>
                              {(() => {
                                const src = getLeadSourceLabel(lead);
                                return (
                                  <span
                                    className={`text-[11px] truncate block mt-0.5 ${
                                      src.kind === 'campaign'
                                        ? 'font-medium text-slate-800'
                                        : src.kind === 'organic'
                                          ? 'font-normal text-slate-500 italic'
                                          : src.kind === 'unmapped'
                                            ? 'font-medium text-amber-600'
                                            : 'font-medium text-slate-800'
                                    }`}
                                  >
                                    {src.text}
                                  </span>
                                );
                              })()}
                            </div>

                            <div className="p-2 rounded-lg bg-white border border-slate-200/80">
                              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">City / Location</span>
                              <span className="font-medium text-slate-800 text-[11px] truncate block mt-0.5">
                                {lead.city || lead.location || '—'}
                              </span>
                            </div>

                            <div className="p-2 rounded-lg bg-white border border-slate-200/80">
                              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">Education</span>
                              <span className="font-medium text-slate-800 text-[11px] truncate block mt-0.5">
                                {lead.educationalQualification || '—'}
                              </span>
                            </div>

                            <div className="p-2 rounded-lg bg-white border border-slate-200/80">
                              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">Budget Ready</span>
                              <div className="mt-0.5">
                                {getBudgetReady(lead)}
                              </div>
                            </div>

                            <div className="p-2 rounded-lg bg-white border border-slate-200/80">
                              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">Follow-up Date</span>
                              <span className="font-medium text-slate-800 text-[11px] truncate block mt-0.5">
                                {lead.followUpDate ? formatDate(lead.followUpDate) : '—'}
                              </span>
                            </div>
                          </div>

                          {/* Remarks / Notes */}
                          {(lead.remarks || lead.notes) && (
                            <div className="p-2.5 rounded-lg bg-white border border-slate-200/80">
                              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">Remarks / Notes</span>
                              <p className="text-[11px] text-slate-700 mt-1 whitespace-pre-wrap leading-relaxed">
                                {lead.remarks || lead.notes}
                              </p>
                            </div>
                          )}

                          {/* Action Strip: Clean Human Design */}
                          <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                            {lead.phoneNumber && (
                              <>
                                <a
                                  href={`https://wa.me/${cleanPhone}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="WhatsApp"
                                  className="flex-1 h-8 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <MessageCircle size={14} className="text-emerald-600" />
                                  <span>WhatsApp</span>
                                </a>
                                <a
                                  href={`tel:${cleanPhone}`}
                                  title="Call"
                                  className="flex-1 h-8 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                                >
                                  <Phone size={14} className="text-slate-600" />
                                  <span>Call</span>
                                </a>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setStatusModalLead(lead);
                                setStatusForm({
                                  status: lead.status || 'CONTACTED',
                                  notes: lead.notes || '',
                                });
                              }}
                              className="h-8 px-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
                            >
                              Stage
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/leads/${encryptLeadId(lead.id)}`, { state: listState })}
                              className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition-colors flex items-center gap-0.5 cursor-pointer"
                            >
                              <span>Profile</span>
                              <ChevronRight size={13} className="text-slate-400" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* High-Capacity Pagination Toolbar (iOS / macOS HIG Status Bar) */}
            <div className="p-3.5 border-t border-black/[0.05] bg-[#fbfbfd] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3 text-[#8e8e93]">
                <span>
                  Showing <strong className="text-[#1c1c1e] font-semibold">{filteredLeads.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}</strong> to{' '}
                  <strong className="text-[#1c1c1e] font-semibold">{Math.min(currentPage * pageSize, filteredLeads.length)}</strong> of{' '}
                  <strong className="text-[#1c1c1e] font-semibold">{filteredLeads.length}</strong> candidates
                </span>

                {/* Page Size Selector */}
                <div className="flex items-center gap-1.5 pl-2 border-l border-black/[0.08]">
                  <span className="text-[11px] text-[#8e8e93]">Rows:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    className="h-8 min-w-[68px] !py-0 !leading-none !text-[13px] px-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-md text-xs font-medium text-slate-700 shadow-2xs focus:outline-none focus:border-blue-500 transition-colors cursor-pointer"
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                </div>
              </div>

              {/* Page Switcher */}
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                  disabled={currentPage === 1}
                  className="w-7 h-7 flex items-center justify-center rounded-lg bg-black/[0.04] hover:bg-black/[0.08] text-[#1c1c1e] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  title="Previous Page"
                >
                  <ChevronLeft size={14} />
                </button>

                <span className="px-2 font-medium text-[#1c1c1e] text-xs">
                  Page {currentPage} of {totalPages}
                </span>

                <button
                  onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                  disabled={currentPage === totalPages}
                  className="w-7 h-7 flex items-center justify-center rounded-lg bg-black/[0.04] hover:bg-black/[0.08] text-[#1c1c1e] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  title="Next Page"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>

          {/* Apple HIG Grouped Table View Footer */}
          <div className="px-3 text-[12px] text-[#8e8e93] flex items-center justify-end select-none">
            <span>Showing {filteredLeads.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filteredLeads.length)} of {filteredLeads.length} records</span>
          </div>
        </div>
      )}
      </div>

      {/* iOS-Style Slide-Over Candidate Dossier Drawer */}
      {dossierLead && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 transition-opacity animate-in fade-in">
          <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
            <div className="w-screen max-w-lg bg-white shadow-2xl border-l border-slate-200 flex flex-col justify-between animate-in slide-in-from-right duration-200">
              {/* Drawer Top Header */}
              <div className="p-5 border-b border-slate-100 flex items-start justify-between bg-slate-50/50">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-sm shadow-xs shrink-0">
                    {firstLetter(dossierLead.customerName)}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 leading-tight">
                      {dossierLead.customerName || 'Candidate Profile'}
                    </h3>
                    <div className="flex items-center gap-2 mt-1">
                      {renderVisaBadge(dossierLead.visaType)}
                      {leadNo(dossierLead) && (
                        <span className="text-[11px] text-slate-400 font-mono">
                          {leadNo(dossierLead)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => setDossierLead(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Dossier Body Content */}
              <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
                {/* Direct Action Hub */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase font-bold text-slate-400">Direct Contact</p>
                    <p className="font-mono text-sm font-semibold text-slate-900 truncate">
                      {dossierLead.phoneNumber || 'No phone'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {dossierLead.phoneNumber && (
                      <>
                        <a
                          href={`https://wa.me/${dossierLead.phoneNumber.replace(/\D/g, '')}?text=Hello%20${encodeURIComponent(dossierLead.customerName || '')},%20greetings%20from%20our%20Overseas%20Visa%20Consultancy!`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold shadow-2xs transition-colors"
                        >
                          <img src="/icons/whatsapp.png" alt="WhatsApp" className="w-3.5 h-3.5 object-contain" />
                          <span>WhatsApp</span>
                        </a>
                        <a
                          href={`tel:${dossierLead.phoneNumber}`}
                          className="p-1.5 text-slate-700 hover:bg-slate-200/80 rounded-lg border border-slate-300 transition-colors flex items-center justify-center"
                          title="Call phone"
                        >
                          <img src="/icons/phone.png" alt="Call" className="w-3.5 h-3.5 object-contain" />
                        </a>
                      </>
                    )}
                  </div>
                </div>

                {/* Candidate Eligibility Profile */}
                <div className="ios-card p-4 space-y-3">
                  <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                    <GraduationCap size={14} className="text-slate-500" />
                    <span>Eligibility & Survey Answers</span>
                  </h4>
                  <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-100">
                    <div>
                      <span className="text-slate-400 text-[11px]">Highest Education</span>
                      <p className="font-semibold text-slate-900 mt-0.5">{dossierLead.educationalQualification || '—'}</p>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[11px]">Age Bracket</span>
                      <p className="font-semibold text-slate-900 mt-0.5">{dossierLead.age || '—'}</p>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[11px]">Currently Employed?</span>
                      <p className="font-semibold text-slate-900 mt-0.5 capitalize">{dossierLead.areYouWorking || '—'}</p>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[11px]">Interested in Process?</span>
                      <p className="font-semibold text-slate-900 mt-0.5 capitalize">{dossierLead.areYouInterested || '—'}</p>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[11px]">Email Address</span>
                      <p className="font-semibold text-slate-900 mt-0.5 truncate">{dossierLead.email || '—'}</p>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[11px]">City / Region</span>
                      <p className="font-semibold text-slate-900 mt-0.5 capitalize">{dossierLead.city || dossierLead.location || '—'}</p>
                    </div>
                  </div>
                </div>

                {/* Marketing Origin & Telemetry */}
                <div className="ios-card p-4 space-y-3">
                  <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                    <FileSpreadsheet size={14} className="text-slate-500" />
                    <span>Marketing Attribution Telemetry</span>
                  </h4>
                  <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-100">
                    <div>
                      <span className="text-slate-400 text-[11px]">Platform</span>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {dossierLead.platform === 'IG' ? 'Instagram' : dossierLead.platform === 'FB' ? 'Facebook' : dossierLead.platform === 'WHATSAPP' ? 'WhatsApp Direct' : 'Organic'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[11px]">Inquiry Timestamp</span>
                      <p className="font-semibold text-slate-900 mt-0.5">{formatDate(dossierLead.createdTime || dossierLead.createdAt)}</p>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-400 text-[11px]">Campaign Name</span>
                      {(() => {
                        const src = getLeadSourceLabel(dossierLead);
                        return (
                          <p
                            className={`mt-0.5 ${
                              src.kind === 'campaign'
                                ? 'font-semibold text-slate-900'
                                : src.kind === 'organic'
                                  ? 'font-normal text-slate-500 italic'
                                  : src.kind === 'unmapped'
                                    ? 'font-semibold text-amber-600'
                                    : 'font-semibold text-slate-900'
                            }`}
                            title={
                              src.kind === 'organic'
                                ? 'Meta marked this lead as organic — no paid ad/campaign is attached.'
                                : src.kind === 'unmapped'
                                  ? 'No campaign was recorded for this lead.'
                                  : undefined
                            }
                          >
                            {src.text}
                          </p>
                        );
                      })()}
                    </div>
                    {dossierLead.adName && (
                      <div className="col-span-2">
                        <span className="text-slate-400 text-[11px]">Ad Creative</span>
                        <p className="font-semibold text-slate-900 mt-0.5">{dossierLead.adName}</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Lifecycle Stage & Counselor Discussion Notes */}
                <div className="ios-card p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 text-xs">Lifecycle Discussion</span>
                    <button
                      onClick={() => {
                        setStatusModalLead(dossierLead);
                        setStatusForm({
                          status: dossierLead.status || 'CONTACTED',
                          notes: dossierLead.notes || '',
                        });
                      }}
                      className="px-2.5 py-1 bg-slate-900 text-white rounded-lg font-semibold text-[11px] hover:bg-slate-800"
                    >
                      Update Stage
                    </button>
                  </div>
                  <div className="pt-2 border-t border-slate-100 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400 text-[11px]">Current Stage:</span>
                      <span className="font-bold text-slate-900">{dossierLead.status}</span>
                    </div>
                    {dossierLead.notes && (
                      <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl text-slate-700 italic mt-2">
                        "{dossierLead.notes}"
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Drawer Footer Actions */}
              <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
                {isAdmin ? (
                  <button
                    onClick={() => handleDeleteLead(dossierLead.id, dossierLead.customerName)}
                    className="px-3 py-1.5 text-rose-600 hover:bg-rose-50 rounded-xl font-medium border border-rose-200 transition-colors"
                  >
                    Delete Record
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      const cid = dossierLead.id;
                      setDossierLead(null);
                      navigate(`/leads/${encryptLeadId(cid)}`, { state: listState });
                    }}
                    className="px-3.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 rounded-xl font-semibold border border-slate-300 transition-colors flex items-center gap-1"
                  >
                    <span>Open Full Page</span>
                    <ChevronRight size={13} />
                  </button>
                  <button
                    onClick={() => setDossierLead(null)}
                    className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-semibold transition-colors"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Status Update Modal (Apple HIG Legacy Standard) */}
      {statusModalLead && (
        <div className="ios-modal-backdrop">
          <div className="ios-material-thick rounded-3xl border border-black/[0.08] shadow-2xl max-w-lg w-full my-auto transition-all duration-150 overflow-hidden flex flex-col">
            {/* Grabber handle */}
            <div className="pt-3 pb-1">
              <div className="ios-sheet-grabber" />
            </div>

            {/* Modal Header */}
            <div className="px-6 py-4 flex items-center justify-between border-b border-black/[0.06]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-black/[0.04] text-[#1c1c1e] flex items-center justify-center shrink-0">
                  <RefreshCw size={18} className="text-[#007aff]" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[#1c1c1e] leading-tight tracking-tight">
                    Update Pipeline Stage
                  </h3>
                  <p className="text-[12px] text-[#8e8e93] mt-0.5 truncate max-w-[280px]">
                    {statusModalLead.customerName || 'Candidate'} • Current: {LEAD_STATUSES[statusModalLead.status]?.label || statusModalLead.status}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStatusModalLead(null)}
                className="w-8 h-8 rounded-full bg-[#f2f2f7] hover:bg-[#e5e5ea] text-[#8e8e93] hover:text-[#1c1c1e] flex items-center justify-center transition-colors cursor-pointer"
                title="Close dialog"
              >
                <X size={15} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6">
              <form onSubmit={handleUpdateStatus} className="space-y-4">
                {/* Candidate Summary Card */}
                <div className="grid grid-cols-2 gap-3 p-3.5 bg-black/[0.02] border border-black/[0.06] rounded-2xl">
                  <div>
                    <span className="text-[11px] font-semibold text-[#8e8e93] uppercase tracking-wider block">Candidate Name</span>
                    <span className="text-xs font-semibold text-[#1c1c1e] truncate block mt-0.5">
                      {statusModalLead.customerName || 'Candidate'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold text-[#8e8e93] uppercase tracking-wider block">Current Status</span>
                    <span className="text-xs font-semibold text-[#007aff] truncate block mt-0.5">
                      {LEAD_STATUSES[statusModalLead.status]?.label || statusModalLead.status}
                    </span>
                  </div>
                </div>

                {/* Transition Status */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1c1c1e] block">
                    New Pipeline Stage <span className="text-[#ff3b30]">*</span>
                  </label>
                  <select
                    value={statusForm.status}
                    onChange={(e) => setStatusForm({ ...statusForm, status: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-300 hover:border-slate-400 focus:border-[#007aff] focus:ring-2 focus:ring-[#007aff]/15 rounded-xl text-xs text-[#1c1c1e] font-medium outline-none transition-all cursor-pointer"
                  >
                    {LEAD_STATUS_LIST.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label} ({st.value})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Counselor Notes */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1c1c1e] block">
                    Counselor Notes / Action Items (Optional)
                  </label>
                  <textarea
                    value={statusForm.notes}
                    onChange={(e) => setStatusForm({ ...statusForm, notes: e.target.value })}
                    rows={3}
                    placeholder="Add context, remarks, or next steps for this stage transition..."
                    className="w-full px-3.5 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-[#007aff] focus:ring-2 focus:ring-[#007aff]/15 rounded-xl text-xs text-[#1c1c1e] placeholder:text-[#8e8e93] outline-none transition-all resize-none"
                  />
                </div>

                {/* Date & Time of Status Update */}
                <div className="flex items-center justify-between px-3.5 py-2.5 bg-black/[0.02] border border-black/[0.06] rounded-xl text-xs text-[#8e8e93]">
                  <div className="flex items-center gap-1.5 font-medium text-[#1c1c1e]">
                    <Calendar size={13} className="text-[#007aff]" />
                    <span>{formatIndianDate(new Date())}</span>
                  </div>
                  <div className="flex items-center gap-1 font-medium">
                    <Clock size={13} />
                    <span>{formatIndianTime(new Date())}</span>
                  </div>
                </div>

                {/* Primary Action Button */}
                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full py-3 bg-[#007aff] hover:bg-[#0062cc] active:scale-[0.99] text-white font-semibold rounded-2xl text-xs shadow-xs hover:shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 size={15} />
                    <span>Update Pipeline Stage</span>
                  </button>
                </div>
              </form>

              {/* Action Confirmation Footer */}
              <div className="flex items-center justify-between pt-4 mt-4 border-t border-black/[0.06] text-xs text-[#8e8e93]">
                <span>Status syncs across all counselor views</span>
                <button
                  type="button"
                  onClick={() => setStatusModalLead(null)}
                  className="px-4 py-1.5 rounded-xl bg-black/[0.06] hover:bg-black/[0.1] text-xs font-semibold text-[#1c1c1e] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}



      {/* Create New Candidate Modal (Zoho CRM Enterprise Intake & Meta Import) */}
      {showAddModal && (
        <div
          className="ios-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            setShowAddModal(false);
            setPreviewRows([]);
            setImportFile(null);
            setImportError(null);
            if (searchParams.get('action') === 'create' || searchParams.get('action') === 'import') {
              navigate('/leads', { replace: true });
            }
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`ios-material-thick rounded-3xl border border-black/[0.08] shadow-2xl ${modalTab === 'excel' && previewRows.length > 0 ? 'max-w-5xl' : 'max-w-xl'
              } w-full max-h-[88dvh] my-auto transition-all duration-150 overflow-hidden flex flex-col`}
          >
            {/* Grabber handle */}
            <div className="pt-3 pb-1 shrink-0">
              <div className="ios-sheet-grabber" />
            </div>

            {/* Modal Header */}
            <div className="px-6 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-black/[0.04] text-[#1c1c1e] flex items-center justify-center shrink-0">
                  <UserPlus size={20} className="text-[#007aff]" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[#1c1c1e] leading-tight tracking-tight">
                    {modalTab === 'manual' ? 'Candidate Intake' : 'Import Leads from Spreadsheet'}
                  </h3>
                  <p className="text-[12px] text-[#8e8e93] mt-0.5">
                    {modalTab === 'manual'
                      ? 'Record individual candidate lead information'
                      : 'Ingest and map Meta Ads Manager lead spreadsheets'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setPreviewRows([]);
                  setImportFile(null);
                  setImportError(null);
                  if (searchParams.get('action') === 'create' || searchParams.get('action') === 'import') {
                    navigate('/leads', { replace: true });
                  }
                }}
                className="w-8 h-8 rounded-full bg-[#f2f2f7] hover:bg-[#e5e5ea] text-[#8e8e93] hover:text-[#1c1c1e] flex items-center justify-center transition-colors cursor-pointer"
                title="Close dialog"
              >
                <X size={15} />
              </button>
            </div>

            {/* Apple Segmented Tabs */}
            <div className="px-6 pb-3 shrink-0">
              <div className="ios-segmented">
                <button
                  type="button"
                  onClick={() => {
                    setModalTab('manual');
                    setImportError(null);
                  }}
                  className={`ios-segmented-btn ${modalTab === 'manual' ? 'active' : ''}`}
                >
                  Single Candidate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalTab('excel');
                  }}
                  className={`ios-segmented-btn flex items-center justify-center gap-1.5 ${modalTab === 'excel' ? 'active' : ''}`}
                >
                  <FileSpreadsheet size={13} />
                  <span>Import from Spreadsheet</span>
                </button>
              </div>
            </div>

            {/* TAB 1: Manual Single Candidate Intake Form (Legacy CRM / Apple HIG Design Standard) */}
            {modalTab === 'manual' && (
              <div className="p-6 pt-2 flex-1 min-h-0 overflow-y-auto overscroll-contain">
                <form onSubmit={handleCreateLead} className="space-y-4">
                  {/* Salutation & Candidate Full Name */}
                  <div className="flex gap-3">
                  <div className="w-24 shrink-0 space-y-1.5">
                    <label className="text-xs font-bold text-[#1c1c1e]">Salutation</label>
                    <select
                      aria-label="Salutation"
                      value={newLeadForm.salutation}
                      onChange={(e) => setNewLeadForm({ ...newLeadForm, salutation: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all cursor-pointer font-medium"
                    >
                      <option value="">Select</option>
                      {SALUTATIONS.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <label className="text-xs font-bold text-[#1c1c1e]">
                      Candidate Full Name <span className="text-[#ff3b30]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Premkanth"
                      value={newLeadForm.customerName}
                      onChange={(e) => setNewLeadForm({ ...newLeadForm, customerName: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all"
                    />
                  </div>
                  </div>

                  {/* Contact Fields Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Customer Email */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-[#1c1c1e] flex items-center gap-1.5">
                        <Mail size={13} className="text-[#007aff]" />
                        <span>Customer Email</span>
                      </label>
                      <input
                        type="email"
                        placeholder="candidate@example.com"
                        value={newLeadForm.email}
                        onChange={(e) => setNewLeadForm({ ...newLeadForm, email: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all"
                      />
                    </div>

                    {/* Phone Number */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-[#1c1c1e] flex items-center gap-1.5">
                        <Phone size={13} className="text-[#007aff]" />
                        <span>Phone Number <span className="text-[#ff3b30]">*</span></span>
                      </label>
                      <input
                        type="tel"
                        required
                        placeholder="+91 98765 43210"
                        value={newLeadForm.phoneNumber}
                        onChange={(e) => setNewLeadForm({ ...newLeadForm, phoneNumber: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all"
                      />
                    </div>
                  </div>

                  {/* Duplicate Candidate Warning Banner */}
                  {duplicateCandidate && (
                    <div className="p-3 bg-amber-500/[0.08] border border-amber-500/20 rounded-2xl flex items-start gap-2.5 text-xs text-amber-950 animate-in fade-in">
                      <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-amber-950">
                          Duplicate Candidate Detected
                        </p>
                        <p className="text-[11px] text-amber-800 mt-0.5">
                          <strong>{duplicateCandidate.customerName || duplicateCandidate.fullName}</strong> ({duplicateCandidate.phoneNumber || duplicateCandidate.email}) is already in your CRM.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddModal(false);
                            navigate(`/leads/${encryptLeadId(duplicateCandidate.id)}`);
                          }}
                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-900 hover:text-amber-950 underline cursor-pointer"
                        >
                          <span>View Existing Candidate Record →</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Visa Program & Source */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Visa Program */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-[#1c1c1e]">
                        Visa Program <span className="text-[#ff3b30]">*</span>
                      </label>
                      <select
                        value={newLeadForm.visaType}
                        onChange={(e) => setNewLeadForm({ ...newLeadForm, visaType: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all cursor-pointer font-medium"
                      >
                        {formCategories.map((c) => (
                          <option key={c.type} value={c.type}>{c.label}</option>
                        ))}
                      </select>
                    </div>

                    {/* Where the lead came from */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-[#1c1c1e]">
                        Source <span className="text-[#ff3b30]">*</span>
                      </label>
                      <select
                        required
                        aria-label="Source"
                        value={newLeadForm.source}
                        onChange={(e) => setNewLeadForm({ ...newLeadForm, source: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all cursor-pointer font-medium"
                      >
                        <option value="">Pick a source</option>
                        {LEAD_SOURCES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <NewLeadExtraFields
                    value={newLeadExtra}
                    staff={isAdmin ? responsibleChoices : null}
                    onChange={(changed) => setNewLeadExtra((prev) => ({ ...prev, ...changed }))}
                  />

                  {/* Submit Button */}
                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-3 bg-[#007aff] hover:bg-[#0062cc] active:scale-[0.99] text-white font-semibold rounded-2xl text-xs shadow-xs hover:shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <UserPlus size={14} />
                      <span>{submitting ? 'Creating Candidate...' : 'Create Candidate Lead'}</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* TAB 2: Import from Excel Sheet with Instant Preview */}
            {modalTab === 'excel' && (
              <div className="p-6 flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4 text-xs">
                {importError && (
                  <div className="p-3 rounded bg-amber-50 border border-amber-300 text-amber-900 flex items-center gap-2">
                    <AlertCircle size={15} className="shrink-0 text-amber-700" />
                    <span>{importError}</span>
                  </div>
                )}

                {/* State A: File not chosen yet -> Clean Enterprise Dropzone */}
                {previewRows.length === 0 ? (
                  <div className="space-y-4">
                    <div className="border-2 border-dashed border-slate-300 rounded-md p-8 bg-slate-50/50 hover:bg-blue-50/20 hover:border-blue-400 transition-colors text-center relative cursor-pointer">
                      <input
                        type="file"
                        accept=".xlsx, .xls, .csv"
                        onChange={handleExcelFileSelect}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                      <div className="flex flex-col items-center">
                        <div className="w-11 h-11 rounded bg-blue-50 text-[#1e88e5] border border-blue-100 flex items-center justify-center mb-2.5">
                          <FileSpreadsheet size={22} />
                        </div>
                        <p className="font-semibold text-sm text-slate-900">
                          Select or Drag & Drop Excel / CSV Spreadsheet
                        </p>
                        <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                          Supports export files from Meta Ads Manager (Facebook, Instagram) and WhatsApp (.xlsx, .xls, .csv).
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-1.5 mt-3 max-w-md">
                          <span className="text-[11px] text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                            Meta Lead Ads Compatible
                          </span>
                          <span className="text-[11px] text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                            Auto-detects Work / Study Visa
                          </span>
                          <span className="text-[11px] text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                            IG & FB Form Questions
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Template Download Option */}
                    <div className="flex items-center justify-between p-3.5 rounded bg-slate-50 border border-slate-200">
                      <div>
                        <p className="text-xs font-semibold text-slate-800">Sample Meta Ads Spreadsheet Template</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Download our pre-formatted spreadsheet template with sample candidates and Meta columns.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleDownloadSampleTemplate}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 rounded border border-slate-300 text-xs font-semibold shadow-2xs transition-colors cursor-pointer shrink-0 ml-3"
                      >
                        <Download size={13} className="text-[#1e88e5]" />
                        <span>Download Template</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddModal(false);
                          if (searchParams.get('action') === 'create' || searchParams.get('action') === 'import') {
                            navigate('/leads', { replace: true });
                          }
                        }}
                        className="px-4 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 shadow-2xs cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  /* State B: Sheet Uploaded -> Clean Zoho CRM Table & Confirmation */
                  <div className="space-y-3.5">
                    {/* File & Mapping Setup Bar */}
                    <div className="bg-[#fcfdfd] border border-[#dbe3eb] rounded-[4px] p-3.5 space-y-3">
                      {/* Top row: File info and change button */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#e5e7eb]">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-[4px] bg-[#f0f4f9] text-[#475569] flex items-center justify-center shrink-0 border border-[#d6e0ec]">
                            <FileSpreadsheet size={16} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[13px] text-[#1e293b] truncate max-w-sm" title={importFile?.name}>
                                {importFile?.name || 'Spreadsheet File'}
                              </span>
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-[3px] bg-[#f0f4f9] text-[#2c3e50] border border-[#cbd5e1]">
                                {previewRows.length} Records Found
                              </span>
                            </div>
                            <p className="text-[11px] text-[#64748b] mt-0.5">
                              Meta Lead Ads headers resolved • Ready for CRM intake
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setPreviewRows([]);
                            setImportFile(null);
                          }}
                          className="zoho-btn zoho-btn-sm self-start sm:self-auto"
                        >
                          Change File
                        </button>
                      </div>

                      {/* Duplicate Warning Banner */}
                      {duplicateStats.hasDuplicates && (
                        <div className="bg-[#fffbf0] border border-[#f5dfa8] rounded-[4px] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                          <div className="flex items-start sm:items-center gap-2">
                            <AlertCircle size={15} className="text-[#b45309] shrink-0 mt-0.5 sm:mt-0" />
                            <div>
                              <span className="font-medium text-[#78350f] text-[12px]">
                                {duplicateStats.duplicateCount} of {previewRows.length} candidates already exist in CRM database
                              </span>
                              <p className="text-[11px] text-[#92400e] mt-0.5">
                                {duplicateStats.allDuplicates
                                  ? 'All leads in this spreadsheet match existing database entries. Skipping will prevent unique constraint conflicts.'
                                  : `${duplicateStats.newCount} new records found. Duplicates will be safely skipped.`}
                              </p>
                            </div>
                          </div>

                          <label className="flex items-center gap-2 cursor-pointer bg-white px-3 py-1.5 rounded-[4px] border border-[#d9c595] text-[#2c3e50] text-[12px] font-medium shrink-0 shadow-2xs select-none">
                            <input
                              type="checkbox"
                              checked={skipDuplicates}
                              onChange={(e) => setSkipDuplicates(e.target.checked)}
                              className="rounded text-[#1366d9] cursor-pointer"
                            />
                            <span>Skip duplicate records</span>
                          </label>
                        </div>
                      )}

                      {/* Configuration Controls Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-[#525f7f] uppercase tracking-wider mb-1">
                            Visa Program Assignment
                          </label>
                          <select
                            value={excelDefaultVisaType}
                            onChange={(e) => setExcelDefaultVisaType(e.target.value)}
                            className="zoho-select w-full cursor-pointer"
                          >
                            <option value="AUTO">Auto-detect from Campaign & AdSet</option>
                            {formCategories.map((c) => (
                              <option key={c.type} value={c.type}>All as {c.label}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#525f7f] uppercase tracking-wider mb-1">
                            Ingestion Pipeline
                          </label>
                          <select
                            value={importMethod}
                            onChange={(e) => setImportMethod(e.target.value as 'direct' | 'server')}
                            className="zoho-select w-full cursor-pointer"
                          >
                            <option value="direct">Direct Database Ingest (Browser Batch API)</option>
                            <option value="server">Server Upload Pipeline (/api/leads/import)</option>
                          </select>
                        </div>

                        <div className="sm:col-span-2 lg:col-span-1">
                          <label className="block text-[11px] font-medium text-[#525f7f] uppercase tracking-wider mb-1">
                            Detected Breakdown
                          </label>
                          <div className="flex items-center gap-1.5 h-[32px]">
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-[3px] bg-[#f0f4f9] text-[#1e40af] border border-[#dbeafe]">
                              Work: <strong>{excelStats.work}</strong>
                            </span>
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-[3px] bg-[#f0fdf4] text-[#166534] border border-[#bbf7d0]">
                              Study: <strong>{excelStats.study}</strong>
                            </span>
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-[3px] bg-[#f1f5f9] text-[#475569] border border-[#e2e8f0]">
                              IG: <strong>{excelStats.ig}</strong>
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Zoho CRM Data Grid Table */}
                    <div className="border border-[#e2e8f0] rounded-[4px] overflow-hidden bg-white shadow-2xs">
                      <div className="bg-[#f8fafc] px-3.5 py-2 border-b border-[#e2e8f0] flex items-center justify-between text-[11px] text-[#64748b]">
                        <span className="font-semibold text-[#334155]">Candidate Records Preview ({previewRows.length} rows)</span>
                        <span>Scroll horizontally to inspect attribution</span>
                      </div>

                      <div className="max-h-72 overflow-y-auto overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse font-zoho">
                          <thead className="bg-[#f8fafc] border-b border-[#e2e8f0] text-[11px] font-semibold text-[#525f7f] uppercase tracking-wider sticky top-0 z-10">
                            <tr>
                              <th className="py-2.5 px-3 w-10 text-center text-[#64748b]">#</th>
                              <th className="py-2.5 px-3 border-l border-[#e5e7eb]">Candidate Name</th>
                              <th className="py-2.5 px-3 border-l border-[#e5e7eb]">Contact Details</th>
                              <th className="py-2.5 px-3 border-l border-[#e5e7eb]">Location</th>
                              <th className="py-2.5 px-3 border-l border-[#e5e7eb]">Visa Program</th>
                              <th className="py-2.5 px-3 border-l border-[#e5e7eb]">Platform</th>
                              <th className="py-2.5 px-3 border-l border-[#e5e7eb]">Survey & Status</th>
                              <th className="py-2.5 px-3 border-l border-[#e5e7eb]">Campaign / Adset</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#edf2f7] text-[#2c3e50]">
                            {previewRows.map((r, i) => {
                              const currentVisa = excelDefaultVisaType === 'AUTO' ? r.visaType : excelDefaultVisaType;
                              return (
                                <tr key={i} className="hover:bg-[#f8fafc] transition-colors">
                                  <td className="py-2 px-3 text-center text-[#94a3b8] font-mono text-[11px] bg-[#fafbfc]">
                                    {i + 1}
                                  </td>
                                  <td className="py-2 px-3 border-l border-[#f1f5f9]">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-medium text-[#1e293b] text-[12px]">{r.name}</span>
                                      {r.isDuplicate && (
                                        <span
                                          className="px-1.5 py-0.2 rounded-[2px] text-[10px] font-medium bg-[#fef3c7] text-[#92400e] border border-[#fde68a] shrink-0"
                                          title={r.duplicateReason}
                                        >
                                          Already in CRM
                                        </span>
                                      )}
                                    </div>
                                    {r.externalId && (
                                      <div className="text-[10px] text-[#94a3b8] font-mono" title={r.externalId}>
                                        ID: {r.externalId}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 border-l border-[#f1f5f9]">
                                    <div className="font-mono text-[#1e293b] text-[12px]">{r.phone || '—'}</div>
                                    <div className="text-[11px] text-[#64748b] truncate max-w-[140px]" title={r.email}>
                                      {r.email || '—'}
                                    </div>
                                  </td>
                                  <td className="py-2 px-3 border-l border-[#f1f5f9] text-[#1e293b] text-[12px]">
                                    {r.city || '—'}
                                  </td>
                                  <td className="py-2 px-3 border-l border-[#f1f5f9]">
                                    <span className={`inline-block px-2 py-0.5 text-[11px] font-medium rounded-[3px] border ${currentVisa === 'WORK_VISA'
                                      ? 'bg-[#f0f4f9] text-[#1e40af] border-[#dbeafe]'
                                      : currentVisa === 'STUDY_VISA'
                                        ? 'bg-[#f0fdf4] text-[#166534] border-[#bbf7d0]'
                                        : 'bg-[#fffbeb] text-[#92400e] border-[#fde68a]'
                                      }`}>
                                      {visaTypeLabel(currentVisa)}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 border-l border-[#f1f5f9]">
                                    <span className="inline-block px-1.5 py-0.5 text-[10px] font-semibold font-mono rounded-[2px] bg-[#f1f5f9] text-[#475569] border border-[#e2e8f0]">
                                      {r.platform}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 border-l border-[#f1f5f9]">
                                    <div className="text-[#1e293b] text-[12px] font-medium">{r.qualification}</div>
                                    {r.surveyCgpa && (
                                      <div className="text-[10px] text-[#64748b]">{r.surveyCgpa}</div>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 border-l border-[#f1f5f9]">
                                    <div className="text-[#1e293b] text-[12px] truncate max-w-[160px]" title={r.campaignName}>
                                      {r.campaignName || 'Meta Lead Gen'}
                                    </div>
                                    {r.adSetName && (
                                      <div className="text-[10px] text-[#64748b] truncate max-w-[160px]" title={r.adSetName}>
                                        {r.adSetName}
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Progress Bar when Ingesting */}
                    {importLoading && (
                      <div className="space-y-1.5 p-3 rounded-[4px] bg-[#f8fafc] border border-[#e2e8f0]">
                        <div className="flex items-center justify-between text-xs font-zoho">
                          <span className="font-medium text-[#1366d9] flex items-center gap-1.5">
                            <RefreshCw size={13} className="animate-spin" />
                            <span>
                              Writing candidate records ({importProgress.current} of {importProgress.total})...
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-[#1366d9] font-semibold">
                            {Math.round((importProgress.current / (importProgress.total || 1)) * 100)}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-[#e2e8f0] rounded-[2px] overflow-hidden">
                          <div
                            className="h-full bg-[#1366d9] transition-all duration-150 rounded-[2px]"
                            style={{
                              width: `${Math.round(
                                (importProgress.current / (importProgress.total || 1)) * 100
                              )}%`,
                            }}
                          ></div>
                        </div>
                      </div>
                    )}

                    {/* Action Confirmation Footer */}
                    <div className="bg-[#fafbfc] -mx-6 -mb-6 px-6 py-3 border-t border-[#e2e8f0] flex flex-col sm:flex-row items-center justify-between gap-3 mt-4">
                      <div className="text-[12px] text-[#64748b]">
                        {importLoading ? (
                          'Creating customer profiles & linking preferences...'
                        ) : (
                          <span>Ready to import <strong className="text-[#1e293b]">{previewRows.length}</strong> candidate records into CRM.</span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                        <button
                          type="button"
                          disabled={importLoading}
                          onClick={() => {
                            setPreviewRows([]);
                            setImportFile(null);
                          }}
                          className="zoho-btn"
                        >
                          Cancel / Clear
                        </button>
                        <button
                          type="button"
                          disabled={importLoading || previewRows.length === 0}
                          onClick={handleConfirmImport}
                          className="zoho-btn-primary"
                        >
                          {importLoading ? (
                            <DotsLoader size="xs" label="Importing..." />
                          ) : duplicateStats.allDuplicates && skipDuplicates ? (
                            <>
                              <CheckCircle2 size={14} />
                              <span>Verify & Skip All {duplicateStats.duplicateCount} Duplicates</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 size={14} />
                              <span>
                                Confirm & Load {skipDuplicates ? duplicateStats.newCount : previewRows.length} Candidates
                                {skipDuplicates && duplicateStats.duplicateCount > 0 && ` (${duplicateStats.duplicateCount} skipped)`}
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
