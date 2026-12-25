import { LEAD_STATUSES, PLATFORMS, visaTypeLabel } from '../../config/constants';
import { saveUserSetting } from '../../services/userSettings';
import type { Lead } from '../../types';
import { lastCallResult } from '../../utils/callResult';
import { formatIndianDateTime } from '../../utils/dateTimeUtils';
import { leadSourceOf } from '../../utils/leadSource';
import { leadNo } from '../../utils/leadNumber';
import { getLeadSourceLabel } from '../../utils/formatUtils';
import { isFormNote, parseRemarks } from '../../utils/remarks';

export interface SheetColumn {
  key: string;
  title: string;
  width: number;
  /** text: typed in the cell; pick: chosen from a list; note: adds a note */
  edit?: 'text' | 'pick' | 'note';
  text: (lead: Lead, nameOf: (login: string) => string) => string;
  /** Value for sorting when the shown text does not sort well */
  order?: (lead: Lead) => number;
}

export const receivedAt = (l: Lead) => l.createdTime || l.createdAt || '';

/** Notes people wrote, oldest first; what the Meta form filled in by itself is left out. */
export const writtenNotes = (l: Lead) => parseRemarks(l.notes, receivedAt(l), '').filter((n) => !isFormNote(n));

const lastNote = (l: Lead) => {
  const notes = writtenNotes(l)
    .map((n) => n.note.replace(/^\[call outcome:[^\]]*\]\s*/i, '').trim())
    .filter(Boolean);
  return notes[notes.length - 1] || '';
};

export const SHEET_COLUMNS: SheetColumn[] = [
  { key: 'name', title: 'Name', width: 210, edit: 'text', text: (l) => l.customerName || '' },
  { key: 'number', title: 'Lead No', width: 100, text: leadNo, order: (l) => l.leadNumber || 0 },
  { key: 'phone', title: 'Phone', width: 140, edit: 'text', text: (l) => l.phoneNumber || '' },
  { key: 'category', title: 'Category', width: 110, text: (l) => visaTypeLabel(l.visaType) },
  {
    key: 'status',
    title: 'Lead Status',
    width: 175,
    edit: 'pick',
    text: (l) => LEAD_STATUSES[l.status || 'CREATED']?.label || l.status || '',
  },
  { key: 'call', title: 'Call Status', width: 165, edit: 'pick', text: (l) => lastCallResult(l)?.label || '' },
  { key: 'owner', title: 'Responsible Person', width: 170, edit: 'pick', text: (l, nameOf) => nameOf(l.assignedTo || '') },
  { key: 'support', title: 'Support Staff', width: 160, edit: 'pick', text: (l, nameOf) => nameOf(l.supportStaff || '') },
  { key: 'note', title: 'Last Note', width: 280, edit: 'note', text: lastNote },
  { key: 'city', title: 'City', width: 130, edit: 'text', text: (l) => l.city || l.location || '' },
  { key: 'email', title: 'Email', width: 210, edit: 'text', text: (l) => l.email || '' },
  { key: 'campaign', title: 'Campaign', width: 240, text: (l) => getLeadSourceLabel(l).text },
  { key: 'source', title: 'Source', width: 150, edit: 'pick', text: leadSourceOf },
  { key: 'platform', title: 'Platform', width: 110, text: (l) => PLATFORMS[l.platform || '']?.label || '' },
  {
    key: 'received',
    title: 'Received',
    width: 170,
    text: (l) => formatIndianDateTime(receivedAt(l), { fallback: '' }),
    order: (l) => new Date(receivedAt(l)).getTime() || 0,
  },
];

/* ---------- column widths, kept on the person's account ---------- */

export type Widths = Record<string, number>;
const SETTING_KEY = 'leads_sheet_widths';
const storageKey = (login: string) => `ssa_leads_sheet_widths:${login}`;

const clean = (raw: unknown): Widths =>
  Object.fromEntries(
    Object.entries(raw && typeof raw === 'object' ? raw : {}).filter(
      ([k, v]) => SHEET_COLUMNS.some((c) => c.key === k) && typeof v === 'number' && v >= 60 && v <= 900
    )
  ) as Widths;

export function readSheetWidths(login: string): Widths {
  try {
    return clean(JSON.parse(localStorage.getItem(storageKey(login)) || '{}'));
  } catch {
    return {};
  }
}

export function importSheetWidths(login: string, saved: unknown): void {
  try {
    localStorage.setItem(storageKey(login), JSON.stringify(clean(saved)));
  } catch {
    // Storage blocked: the normal widths are used
  }
}

export function saveSheetWidths(login: string, widths: Widths): void {
  importSheetWidths(login, widths);
  saveUserSetting(SETTING_KEY, widths);
}
