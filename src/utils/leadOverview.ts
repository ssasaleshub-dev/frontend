import { CANONICAL_LEAD_STATUSES } from '../config/constants';
import type { Lead } from '../types';
import { findCallResult, lastCallResult } from './callResult';
import { followUpWhen, type FollowUp } from './followUps';
import { humanizeAnswer, parseFormResponses } from './metaLead';
import { writtenComment } from './remarks';

/** What the marketing team's lead pages tell about a lead: how far it is, what comes next and what is known. */

/** The open reminder of a lead, as the server sends it. */
export interface NextActivity {
  date: string; // yyyy-mm-dd
  time: string | null;
  title: string;
  person: string;
}

/** A reminder set on the lead. An older server does not send its id. */
export interface LeadReminder extends NextActivity {
  id?: string;
  text: string | null;
  done: boolean;
  /** Who has to do it, who set it and when; an older server does not send these. */
  login?: string;
  owner?: string;
  created?: string | null;
}

/** Somebody who can open the lead, so a task on it can be given to them. */
export interface Assignee {
  login: string;
  name: string;
  imageUrl?: string | null;
  admin?: boolean; // an older server also sends the admins
}

/** One lead with everything the marketing team's lead page shows, as the server sends it. */
export interface LeadOverview {
  lead: Lead;
  reminders: LeadReminder[];
  followUps: FollowUp[];
  history: HistoryLine[]; // newest first
  assignees?: Assignee[]; // an older server does not know tasks
}

export interface HistoryLine {
  at: string;
  person: string;
  type: string;
  title: string;
  text: string | null;
  field: string | null;
  from: string | null;
  to: string | null;
}

/** The stages a lead goes through, without Lost. */
const STEPS = CANONICAL_LEAD_STATUSES.map((s) => s.value as string).filter((s) => s !== 'LOST');
export const STAGE_STEPS = STEPS.length;

export const stageLabel = (status?: string | null): string => {
  const s = (status || 'CREATED').toUpperCase();
  return CANONICAL_LEAD_STATUSES.find((x) => x.value === s)?.label || status || '';
};

/** 1 for a new lead up to the last stage; 0 when the lead is lost. */
export const stageStep = (status?: string): number => {
  const s = (status || 'CREATED').toUpperCase();
  return s === 'LOST' ? 0 : Math.max(1, STEPS.indexOf(s) + 1);
};

export const activityWhen = (a: NextActivity): string => followUpWhen({ step: 0, date: a.date, time: a.time || '09:00', feedback: null });

export const isOverdue = (a: NextActivity): boolean => new Date(`${a.date}T${(a.time || '09:00').slice(0, 5)}:00+05:30`).getTime() < Date.now();

/** "Follow-up 2 with Asha" is "Follow-up 2", "Task: Asha" is "Task": the name stands beside it. */
const shortTitle = (title: string): string => title.replace(/^(Follow-up \d+) with .*$/, '$1').replace(/^Task: .*$/, 'Task');
export const activityTitle = (a: NextActivity): string => shortTitle(a.title);

/** A task is called by what there is to do, every other reminder by its title with the text under it. */
export const reminderLines = (r: LeadReminder): [title: string, text: string] => (r.title.startsWith('Task: ') && r.text ? [r.text, ''] : [activityTitle(r), r.text || '']);

/** What people wrote on the lead, with "[Call Outcome: Interested] ok" as "Interested: ok". */
export const plainComment = (notes?: string | null): string =>
  writtenComment(notes).replace(/\[Call Outcome:\s*([^\]]+)\]([^\S\n]*)(?=(\S?))/gi, (_, saved: string, _gap: string, next: string) => {
    const label = findCallResult(saved)?.label || saved.trim();
    return next && next !== '·' ? `${label}: ` : `${label} `;
  }).trim();

/** "Age: 21", but "Any experience? Yes": a question keeps its own mark. */
export const asked = (label: string, answer: string): string => (/\?\s*$/.test(label) ? `${label.trim()} ${answer}` : `${label}: ${answer}`);

/** The last call result and what the person answered, one line each. */
export function moreAbout(lead: Lead): string[] {
  const call = lastCallResult(lead);
  const answers = parseFormResponses(lead.metaFormResponses).map((r) => asked(r.label, humanizeAnswer(r.value)));
  const typed = (
    [
      ['Qualification', lead.educationalQualification],
      ['Percentage / CGPA', lead.studentPercentage || lead.cgpa],
      ['Working now', lead.areYouWorking],
      ['Interested', lead.areYouInterested],
      ['Budget', lead.budgetRange || lead.clientBudget],
    ] as [string, unknown][]
  )
    .filter(([, v]) => v != null && String(v).trim())
    .map(([label, v]) => `${label}: ${humanizeAnswer(String(v))}`);
  return [...(call ? [`Last call: ${call.label}`] : []), ...(answers.length ? answers : typed)];
}

/** What a line of the history is about; the page picks its icon by it. */
export type HistoryKind = 'stage' | 'person' | 'created' | 'comment' | 'call' | 'message' | 'reminder' | 'other';

export interface HistoryText {
  kind: HistoryKind;
  title: string;
  text: string;
  change?: [from: string, to: string];
}

/** A line of the history in plain words. `nameOf` turns a login into a name. */
export function historyText(h: HistoryLine, nameOf: (login: string) => string): HistoryText {
  const changed = (kind: HistoryKind, title: string, label: (v: string) => string): HistoryText => {
    const from = label(h.from || 'Not set');
    const to = label(h.to || 'Not set');
    return { kind, title, text: `${from} → ${to}`, change: [from, to] };
  };
  if (h.field === 'status' && h.to) return changed('stage', 'Stage changed', stageLabel);
  if ((h.field === 'assignedTo' || h.field === 'responsible' || h.type === 'ASSIGNMENT') && h.to) return changed('person', 'Responsible person changed', nameOf);
  if (h.type === 'LEAD_CAPTURED') return { kind: 'created', title: 'Lead created', text: '' };
  if (h.field === 'task') return { kind: 'reminder', title: h.title, text: h.text || '' };
  if (h.field === 'notes') return { kind: 'comment', title: 'Comment', text: h.text || '' };
  if (h.title.startsWith('Reminder Scheduled: ')) {
    const set = (h.text || '').match(/^Scheduled on (\d{4}-\d{2}-\d{2}) at (\d{2}:\d{2})\S*(?: - ([\s\S]*))?$/);
    const when = set ? [followUpWhen({ step: 0, date: set[1], time: set[2], feedback: null }), set[3]] : [h.text];
    return { kind: 'reminder', title: 'Reminder set', text: [shortTitle(h.title.slice(20)), ...when].filter(Boolean).join('\n') };
  }
  const call = h.title.match(/^(.* call \(.*\)) - ([A-Z_]+)$/); // "Outgoing call (45s) - NOT_ANSWERED"
  if (call) return { kind: 'call', title: call[1], text: [call[2].charAt(0) + call[2].slice(1).toLowerCase().replace(/_/g, ' '), h.text].filter(Boolean).join(' · ') };
  if (h.title === 'Candidate Details Updated') return { kind: 'other', title: 'Details changed', text: (h.text || '').replace(/^.*field\(s\):\s*/, '') };
  const kind = h.type !== 'OUTREACH' ? 'other' : /\bcall\b/i.test(h.title) ? 'call' : 'message';
  return { kind, title: h.title, text: h.text || '' };
}
