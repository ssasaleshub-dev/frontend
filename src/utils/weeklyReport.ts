import type { Lead } from '../types';
import { visaTypeLabel } from '../config/constants';
import { lastCallResult } from './callResult';
import { toISTDateKey } from './dateTimeUtils';
import { LEAD_SOURCES, leadSourceOf } from './leadSource';

/** The number columns of the weekly report, in the order of the office's own sheet */
export const REPORT_COLUMNS = [
  { key: 'yetToTalk', label: 'Yet to Talk', hint: 'New leads with no call result yet' },
  { key: 'connected', label: 'Connected Calls', hint: 'Staff spoke to them or moved the stage' },
  { key: 'notConnected', label: 'Not Connected Calls', hint: "Last call was RNR, busy, switched off, wrong number or didn't connect" },
  { key: 'detailsShared', label: 'Details Shared', hint: 'Last call status is Details shared' },
  { key: 'positive', label: 'Positive Leads', hint: 'Last call was Interested, or the stage is Qualified' },
  { key: 'documents', label: 'Waiting / Document', hint: 'Stage is Documents Received' },
  { key: 'paymentPending', label: 'Payment Pending', hint: 'Stage is Application Started and not fully paid' },
  { key: 'converted', label: 'Converted Leads', hint: 'Stage is Admission Confirmed or Visa Success' },
  { key: 'dropped', label: 'Dropped / Not Interested', hint: 'Stage is Lost, or the last call was Not interested' },
  { key: 'total', label: 'Grand Total', hint: 'Every lead once: Yet to Talk + Connected + Not Connected' },
] as const;
export type ReportKey = (typeof REPORT_COLUMNS)[number]['key'];
export type ReportCounts = Record<ReportKey, number>;

export interface ReportRow {
  source: string;
  counts: ReportCounts;
}

/** A week from Sunday to Saturday, as "yyyy-mm-dd" days in India time */
export interface ReportWeek {
  start: string;
  end: string;
}

const NOT_CONNECTED = ['not answered', 'busy', 'switched off', 'wrong number', "didn't connect"];
// Staff typed this status themselves, so it can be "Detailed shared", "Details shared" or "Detail shared"
const DETAILS_SHARED = /^own:detail(s|ed)?\s+shared$/;

export const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** The Sunday that starts the week of a day */
export const weekStartOf = (day: string) => addDays(day, -new Date(`${day}T00:00:00Z`).getUTCDay());

/** "2027-01-03" -> "03-01-2027" */
export const dayText = (day: string) => day.split('-').reverse().join('-');

/**
 * The weeks of a month ("2027-01"). A week belongs to the month its Sunday is in, so every day of the
 * year is in exactly one week and some months have five. Weeks that have not started are left out.
 */
export function weeksOfMonth(month: string, today: string): ReportWeek[] {
  const weeks: ReportWeek[] = [];
  let start = weekStartOf(`${month}-07`);
  while (start.startsWith(month) && start <= today) {
    weeks.push({ start, end: addDays(start, 6) });
    start = addDays(start, 7);
  }
  return weeks;
}

/** The day a lead came in, in India time */
export const leadDay = (lead: Lead) => toISTDateKey(lead.createdTime || (lead as { createdAt?: string }).createdAt || '');

const emptyCounts = () => Object.fromEntries(REPORT_COLUMNS.map((c) => [c.key, 0])) as ReportCounts;

/** Where one lead is counted. The first three never overlap; the others say how far the lead has come. */
export function countedIn(lead: Lead): ReportKey[] {
  const stage = (lead.status || 'CREATED').toUpperCase();
  const call = lastCallResult(lead)?.value;
  const keys: ReportKey[] = ['total'];

  if (call && NOT_CONNECTED.includes(call)) keys.push('notConnected');
  else if (stage === 'CREATED' && !call) keys.push('yetToTalk');
  else keys.push('connected');

  const dropped = stage === 'LOST' || call === 'not interested';
  if (dropped) keys.push('dropped');
  else if (call === 'interested' || stage === 'QUALIFIED') keys.push('positive');

  if (call && DETAILS_SHARED.test(call)) keys.push('detailsShared');
  if (stage === 'PROPOSAL_SENT') keys.push('documents');
  if (stage === 'NEGOTIATION' && (lead.paymentStatus || '').toUpperCase() !== 'PAID') keys.push('paymentPending');
  if (stage === 'CONVERTED' || stage === 'WON') keys.push('converted');
  return keys;
}

/** The leads that came in during the week, of one program or all. */
const leadsOfWeek = (leads: Lead[], week: ReportWeek, program: string) =>
  leads.filter((lead) => {
    const day = leadDay(lead);
    return !!day && day >= week.start && day <= week.end && (program === 'ALL' || visaTypeLabel(lead.visaType) === program);
  });

/** The leads behind one number of the report, newest first. Without a source: the number in the grand total row. */
export const leadsBehind = (leads: Lead[], week: ReportWeek, program: string, key: ReportKey, source?: string): Lead[] => {
  const came = (l: Lead) => new Date(l.createdTime || (l as { createdAt?: string }).createdAt || '').getTime() || 0;
  return leadsOfWeek(leads, week, program)
    .filter((l) => (!source || leadSourceOf(l) === source) && countedIn(l).includes(key))
    .sort((a, b) => came(b) - came(a));
};

/** One row per source and the grand total, for the leads that came in during the week. */
export function weeklyReport(leads: Lead[], week: ReportWeek, program = 'ALL'): { rows: ReportRow[]; total: ReportCounts } {
  const rows: ReportRow[] = LEAD_SOURCES.map((source) => ({ source, counts: emptyCounts() }));
  const total = emptyCounts();
  for (const lead of leadsOfWeek(leads, week, program)) {
    const row = rows.find((r) => r.source === leadSourceOf(lead))!;
    for (const key of countedIn(lead)) {
      row.counts[key] += 1;
      total[key] += 1;
    }
  }
  return { rows, total };
}
