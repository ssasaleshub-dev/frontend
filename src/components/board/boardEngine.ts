import { CANONICAL_LEAD_STATUSES, visaTypeLabel } from '../../config/constants';
import { leadNo } from '../../utils/leadNumber';
import { saveUserSetting } from '../../services/userSettings';
import { getLeadSourceLabel } from '../../utils/formatUtils';
import { leadSourceOf } from '../../utils/leadSource';
import { toISTDateKey } from '../../utils/dateTimeUtils';
import type { Lead } from '../../types';

/* ------------------------------------------------------------------ */
/* Fields: every value on a lead that can be shown, sorted or filtered */
/* ------------------------------------------------------------------ */

export type FieldType = 'text' | 'select' | 'date';

export interface Option {
  value: string;
  label: string;
}

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  get: (lead: Lead) => string;
  /** Fixed list of choices; when missing, the choices come from the leads themselves. */
  options?: Option[];
}

const PLATFORM_NAMES: Record<string, string> = {
  IG: 'Instagram',
  FB: 'Facebook',
  WHATSAPP: 'WhatsApp',
  OTHER: 'Direct / Walk-in',
};

const clean = (v: unknown): string => (v == null ? '' : String(v).trim());

export const leadStatus = (lead: Lead): string => clean(lead.status).toUpperCase() || 'CREATED';

export const FIELDS: FieldDef[] = [
  { key: 'name', label: 'Name', type: 'text', get: (l) => clean(l.customerName) },
  { key: 'phone', label: 'Phone', type: 'text', get: (l) => clean(l.phoneNumber) },
  { key: 'email', label: 'Email', type: 'text', get: (l) => clean(l.email) },
  {
    key: 'status',
    label: 'Status',
    type: 'select',
    get: leadStatus,
    options: CANONICAL_LEAD_STATUSES.map((s) => ({ value: s.value, label: s.label })),
  },
  {
    key: 'visa',
    label: 'Program',
    type: 'select',
    get: (l) => visaTypeLabel(l.visaType),
    options: ['Work Visa', 'USA Visa', 'LLB', 'MBA', 'Other'].map((v) => ({ value: v, label: v })),
  },
  {
    key: 'source',
    label: 'Source',
    type: 'select',
    get: leadSourceOf,
  },
  {
    key: 'platform',
    label: 'Platform',
    type: 'select',
    get: (l) => PLATFORM_NAMES[clean(l.platform).toUpperCase()] || clean(l.platform),
  },
  { key: 'campaign', label: 'Campaign', type: 'select', get: (l) => getLeadSourceLabel(l as any).text.replace(/^—$/, '') },
  { key: 'adSet', label: 'Ad set', type: 'select', get: (l) => clean(l.adSetName) },
  { key: 'ad', label: 'Ad', type: 'select', get: (l) => clean(l.adName) },
  { key: 'form', label: 'Lead form', type: 'select', get: (l) => clean(l.leadFormName) },
  { key: 'city', label: 'City', type: 'text', get: (l) => clean(l.city) },
  { key: 'owner', label: 'Assigned to', type: 'select', get: (l) => clean(l.assignedTo) },
  { key: 'support', label: 'Support staff', type: 'select', get: (l) => clean(l.supportStaff) },
  { key: 'budget', label: 'Budget', type: 'text', get: (l) => clean(l.budgetRange || l.clientBudget) },
  { key: 'qualification', label: 'Qualification', type: 'select', get: (l) => clean(l.educationalQualification) },
  { key: 'age', label: 'Age', type: 'select', get: (l) => clean(l.age) },
  { key: 'payment', label: 'Payment', type: 'select', get: (l) => clean(l.paymentStatus) },
  { key: 'created', label: 'Created', type: 'date', get: (l) => toISTDateKey(l.createdTime || l.createdAt) },
  { key: 'notes', label: 'Notes', type: 'text', get: (l) => clean(l.notes) },
];

export const FIELD_BY_KEY: Record<string, FieldDef> = Object.fromEntries(FIELDS.map((f) => [f.key, f]));

/** Choices for a select field: the fixed list, or every distinct value found in the leads. */
export function optionsFor(field: FieldDef, leads: Lead[]): Option[] {
  if (field.options) return field.options;
  const counts = new Map<string, number>();
  for (const lead of leads) {
    const v = field.get(lead);
    if (v) counts.set(v, (counts.get(v) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([value, n]) => ({ value, label: `${value} (${n})` }));
}

/* ------------------------------------------------------------------ */
/* Filters                                                             */
/* ------------------------------------------------------------------ */

export interface Condition {
  id: string;
  field: string;
  op: string;
  values: string[];
}

export const OPERATORS: Record<FieldType, Option[]> = {
  text: [
    { value: 'contains', label: 'contains' },
    { value: 'not_contains', label: 'does not contain' },
    { value: 'equals', label: 'is exactly' },
    { value: 'not_equals', label: 'is not' },
    { value: 'empty', label: 'is empty' },
    { value: 'not_empty', label: 'is not empty' },
  ],
  select: [
    { value: 'in', label: 'is any of' },
    { value: 'not_in', label: 'is none of' },
    { value: 'empty', label: 'is empty' },
    { value: 'not_empty', label: 'is not empty' },
  ],
  date: [
    { value: 'on', label: 'is on' },
    { value: 'before', label: 'is before' },
    { value: 'after', label: 'is after' },
    { value: 'between', label: 'is between' },
    { value: 'last_days', label: 'is in the last (days)' },
    { value: 'today', label: 'is today' },
    { value: 'yesterday', label: 'is yesterday' },
    { value: 'this_month', label: 'is this month' },
    { value: 'empty', label: 'is empty' },
  ],
};

export const needsNoValue = (op: string) =>
  op === 'empty' || op === 'not_empty' || op === 'today' || op === 'yesterday' || op === 'this_month';

let counter = 0;
export const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${(counter++).toString(36)}`;

export function newCondition(field = 'status'): Condition {
  const def = FIELD_BY_KEY[field] || FIELDS[0];
  return { id: newId('c'), field: def.key, op: OPERATORS[def.type][0].value, values: [] };
}

/** A condition with nothing typed yet is ignored, so a half-built filter never hides every lead. */
function isIncomplete(c: Condition): boolean {
  if (needsNoValue(c.op)) return false;
  if (c.op === 'between') return !c.values[0] || !c.values[1];
  return !c.values[0];
}

export function matchesCondition(lead: Lead, c: Condition): boolean {
  const def = FIELD_BY_KEY[c.field];
  if (!def || isIncomplete(c)) return true;
  const value = def.get(lead);
  const lower = value.toLowerCase();
  const first = (c.values[0] || '').toLowerCase();

  switch (c.op) {
    case 'empty':
      return value === '';
    case 'not_empty':
      return value !== '';
    case 'contains':
      return lower.includes(first);
    case 'not_contains':
      return !lower.includes(first);
    case 'equals':
      return lower === first;
    case 'not_equals':
      return lower !== first;
    case 'in':
      return c.values.some((v) => v.toLowerCase() === lower);
    case 'not_in':
      return !c.values.some((v) => v.toLowerCase() === lower);
    case 'on':
      return value === c.values[0];
    case 'before':
      return value !== '' && value < c.values[0];
    case 'after':
      return value !== '' && value > c.values[0];
    case 'between':
      return value !== '' && value >= c.values[0] && value <= c.values[1];
    case 'today':
      return value !== '' && value === toISTDateKey(Date.now());
    case 'yesterday':
      return value !== '' && value === toISTDateKey(Date.now() - 86400000);
    case 'this_month':
      return value !== '' && value.slice(0, 7) === toISTDateKey(Date.now()).slice(0, 7);
    case 'last_days': {
      const days = parseInt(c.values[0], 10);
      if (!Number.isFinite(days)) return true;
      return value !== '' && value >= toISTDateKey(Date.now() - days * 86400000);
    }
    default:
      return true;
  }
}

export function applyFilters(leads: Lead[], conditions: Condition[], search: string): Lead[] {
  const q = search.trim().toLowerCase();
  return leads.filter((lead) => {
    if (q) {
      const hay = [lead.customerName, leadNo(lead), lead.phoneNumber, lead.email, lead.city, lead.campaignName, lead.assignedTo]
        .map(clean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return conditions.every((c) => matchesCondition(lead, c));
  });
}

export const activeConditionCount = (conditions: Condition[]) => conditions.filter((c) => !isIncomplete(c)).length;

/* ------------------------------------------------------------------ */
/* Per-user settings, kept on this device                              */
/* ------------------------------------------------------------------ */

export interface StageCfg {
  status: string;
  label: string;
  hidden: boolean;
}
export interface ColCfg {
  key: string;
  label: string;
  hidden: boolean;
  width?: number;
}
export interface SavedView {
  id: string;
  name: string;
  conditions: Condition[];
}
export interface BoardPrefs {
  v: 1;
  view: 'board' | 'table';
  stages: StageCfg[];
  columns: ColCfg[];
  conditions: Condition[];
  savedViews: SavedView[];
  /** Fields shown in the filter form (the user can add or remove them). */
  filterFields?: string[];
  sort: { key: string; dir: 'asc' | 'desc' };
}

const DEFAULT_TABLE_COLUMNS = ['name', 'phone', 'status', 'campaign', 'city', 'owner', 'created'];

export function defaultPrefs(): BoardPrefs {
  return {
    v: 1,
    view: 'board',
    stages: CANONICAL_LEAD_STATUSES.map((s) => ({ status: s.value, label: s.label, hidden: false })),
    columns: [
      ...DEFAULT_TABLE_COLUMNS.map((key) => ({ key, label: FIELD_BY_KEY[key].label, hidden: false })),
      ...FIELDS.filter((f) => !DEFAULT_TABLE_COLUMNS.includes(f.key)).map((f) => ({
        key: f.key,
        label: f.label,
        hidden: true,
      })),
    ],
    conditions: [],
    savedViews: [],
    sort: { key: 'created', dir: 'desc' },
  };
}

const storageKey = (login: string) => `ssa_board_prefs_v1:${login || 'guest'}`;

export function loadPrefs(login: string): BoardPrefs {
  const base = defaultPrefs();
  try {
    const raw = localStorage.getItem(storageKey(login));
    if (!raw) return base;
    const saved = JSON.parse(raw) as Partial<BoardPrefs>;
    // Keep the user's order and names, and add any stage or column that was added to the app since
    const stages = (saved.stages || []).filter((s) => base.stages.some((b) => b.status === s.status));
    for (const b of base.stages) if (!stages.some((s) => s.status === b.status)) stages.push(b);
    const columns = (saved.columns || []).filter((c) => FIELD_BY_KEY[c.key]);
    for (const b of base.columns) if (!columns.some((c) => c.key === b.key)) columns.push(b);
    return {
      v: 1,
      view: saved.view === 'table' ? 'table' : 'board',
      stages,
      columns,
      conditions: Array.isArray(saved.conditions) ? saved.conditions : [],
      savedViews: Array.isArray(saved.savedViews) ? saved.savedViews : [],
      filterFields: Array.isArray(saved.filterFields) ? saved.filterFields.filter((k) => FIELD_BY_KEY[k]) : undefined,
      sort: saved.sort && FIELD_BY_KEY[saved.sort.key] ? saved.sort : base.sort,
    };
  } catch {
    return base;
  }
}

export function savePrefs(login: string, prefs: BoardPrefs): void {
  try {
    localStorage.setItem(storageKey(login), JSON.stringify(prefs));
  } catch {
    // Storage full or blocked: the board still works, it just will not be remembered
  }
  saveUserSetting('board_prefs', prefs);
}

/** Keeps the copy stored on the account as this device's copy, so the board opens with it. */
export function importPrefs(login: string, saved: unknown): void {
  try {
    localStorage.setItem(storageKey(login), JSON.stringify(saved));
  } catch {
    // ignore
  }
}

export function hasLocalPrefs(login: string): boolean {
  try {
    return !!localStorage.getItem(storageKey(login));
  } catch {
    return false;
  }
}
