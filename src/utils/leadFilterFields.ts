import type { Lead } from '../types';
import { PLATFORMS } from '../config/constants';
import { leadNo } from './leadNumber';
import { parseFormResponses } from './metaLead';
import { writtenComment } from './remarks';

export interface Choice {
  value: string;
  label: string;
}

export interface ExtraField {
  key: string;
  label: string;
  group: string;
  /** suggest = a text box that offers the texts found in the leads */
  type: 'text' | 'select' | 'date' | 'suggest';
  get: (lead: Lead) => string;
}

/** Chosen in a list to find leads where the field was never filled in. */
export const NOT_FILLED = '__EMPTY__';

const clean = (v: unknown): string => (v == null ? '' : String(v).trim());
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}/.test(v);
const closingOf = (l: Lead): string => {
  const day = [clean(l.closingDate), clean(l.purchaseTimeline)].find(isDate);
  return day ? day.slice(0, 10) : '';
};

const answersOf = (l: Lead): string =>
  parseFormResponses(l.metaFormResponses)
    .map((r) => clean(r.value))
    .filter(Boolean)
    .join(' · ');

/** Every other field of a lead that can be filtered on the Leads page, in the order it is shown. */
export const EXTRA_FIELDS: ExtraField[] = [
  // No group: it stands with the main filters
  { key: 'comment', label: 'Comment', group: '', type: 'suggest', get: (l) => writtenComment(l.notes).replace(/\s+/g, ' ') },
  { key: 'leadId', label: 'Lead ID', group: 'Contact', type: 'text', get: (l) => leadNo(l) },
  { key: 'phone', label: 'Phone', group: 'Contact', type: 'text', get: (l) => clean(l.phoneNumber) },
  { key: 'email', label: 'Email', group: 'Contact', type: 'text', get: (l) => clean(l.email) },
  { key: 'location', label: 'Location', group: 'Contact', type: 'text', get: (l) => clean(l.location) },
  { key: 'support', label: 'Support staff', group: 'Contact', type: 'select', get: (l) => clean(l.supportStaff) },
  { key: 'platform', label: 'Platform', group: 'Ad details', type: 'select', get: (l) => PLATFORMS[clean(l.platform).toUpperCase()]?.label || clean(l.platform) },
  {
    key: 'origin',
    label: 'Lead type',
    group: 'Ad details',
    type: 'select',
    get: (l) => (l.isOrganic === true ? 'Organic' : l.isOrganic === false ? 'Paid ad' : ''),
  },
  { key: 'adSet', label: 'Ad set', group: 'Ad details', type: 'select', get: (l) => clean(l.adSetName) },
  { key: 'ad', label: 'Ad', group: 'Ad details', type: 'select', get: (l) => clean(l.adName) },
  { key: 'form', label: 'Lead form', group: 'Ad details', type: 'select', get: (l) => clean(l.leadFormName) },
  { key: 'answers', label: 'Form answers', group: 'Ad details', type: 'text', get: answersOf },
  { key: 'age', label: 'Age', group: 'Candidate', type: 'select', get: (l) => clean(l.age) },
  { key: 'qualification', label: 'Qualification', group: 'Candidate', type: 'select', get: (l) => clean(l.educationalQualification) },
  { key: 'percentage', label: 'Percentage / CGPA', group: 'Candidate', type: 'text', get: (l) => clean(l.studentPercentage || l.cgpa) },
  { key: 'interested', label: 'Interested', group: 'Candidate', type: 'select', get: (l) => clean(l.areYouInterested) },
  { key: 'working', label: 'Working now', group: 'Candidate', type: 'select', get: (l) => clean(l.areYouWorking) },
  { key: 'confirm', label: 'Confirmation', group: 'Candidate', type: 'select', get: (l) => clean(l.leadConfirm) },
  { key: 'budget', label: 'Budget', group: 'Payment', type: 'text', get: (l) => clean(l.budgetRange || l.clientBudget) },
  { key: 'payment', label: 'Payment status', group: 'Payment', type: 'select', get: (l) => clean(l.paymentStatus) },
  { key: 'paymentDetails', label: 'Payment details', group: 'Payment', type: 'text', get: (l) => clean(l.paymentDetails) },
  { key: 'closing', label: 'Closing date', group: 'Payment', type: 'date', get: closingOf },
];

/** "yes", "Yes" and "YES", or "Any_Degree" and "Any degree", are one choice. */
const same = (v: string) => v.toLowerCase().replace(/[_\s]+/g, ' ').trim();
const pretty = (v: string) => {
  const words = v.replace(/_/g, ' ').trim();
  const plain = words.length > 3 && words === words.toUpperCase() ? words.toLowerCase() : words;
  return plain.charAt(0).toUpperCase() + plain.slice(1);
};

export interface SuggestChoice {
  text: string;
  count: number;
}

export interface AvailableField extends ExtraField {
  choices: Choice[];
  suggestions: SuggestChoice[];
}

/** The fields that at least one lead has a value for, with the choices found in the leads. */
export function availableFields(leads: Lead[]): AvailableField[] {
  const out: AvailableField[] = [];
  for (const field of EXTRA_FIELDS) {
    const found = new Map<string, { label: string; n: number }>();
    let filled = 0;
    for (const lead of leads) {
      const v = field.get(lead);
      if (!v) continue;
      filled += 1;
      if (field.type !== 'select' && field.type !== 'suggest') continue;
      const k = field.type === 'suggest' ? v.toLowerCase() : same(v);
      const row = found.get(k);
      if (row) row.n += 1;
      // Names of ads and forms stay exactly as they are in Meta
      else found.set(k, { label: field.group === 'Ad details' || field.type === 'suggest' ? v : pretty(v), n: 1 });
    }
    if (!filled) continue;
    if (field.type === 'suggest') {
      // The most used first
      const suggestions = [...found.values()].map((c) => ({ text: c.label, count: c.n })).sort((a, b) => b.count - a.count);
      out.push({ ...field, choices: [], suggestions });
      continue;
    }
    const choices = [...found.entries()]
      .sort((a, b) => a[1].label.localeCompare(b[1].label, undefined, { numeric: true }))
      .map(([value, c]) => ({ value, label: `${c.label} (${c.n})` }));
    if (field.type === 'select' && filled < leads.length) choices.push({ value: NOT_FILLED, label: `Not filled (${leads.length - filled})` });
    out.push({ ...field, choices, suggestions: [] });
  }
  return out;
}

/** `more` holds one text per field; a date field holds "from|to". */
export function matchesExtra(lead: Lead, more: Record<string, string>): boolean {
  for (const field of EXTRA_FIELDS) {
    const want = (more[field.key] || '').trim();
    if (!want) continue;
    const value = field.get(lead);
    if (field.type === 'date') {
      const [from, to] = want.split('|');
      if (!from && !to) continue;
      if (!value || (from && value < from) || (to && value > to)) return false;
    } else if (field.type === 'select') {
      if (want === NOT_FILLED ? !!value : same(value) !== want) return false;
    } else if (field.key === 'phone' && /^[\d\s()+-]+$/.test(want)) {
      // "90000 10001" also finds "+919000010001"
      if (!value.replace(/\D/g, '').includes(want.replace(/\D/g, ''))) return false;
    } else if (field.key === 'leadId') {
      if (!value.includes(want.replace(/^#/, ''))) return false;
    } else if (!value.toLowerCase().includes(want.toLowerCase())) {
      return false;
    }
  }
  return true;
}
