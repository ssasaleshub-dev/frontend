import { visaTypeLabel } from '../config/constants';
import type { LeadActivity, User } from '../types';
import { followUpTime, followUpWhen, FOLLOW_UP_STEPS, type FollowUp } from '../utils/followUps';
import { formatCurrencyDisplay } from '../utils/formatUtils';
import type { LeadQuality } from '../utils/leadQuality';
import { buildRemarkEntry, sanitizeRemarkText, withScore } from '../utils/remarks';
import crmService from './api/crmService';
import leadActivityService from './api/leadActivityService';

/** The fields of a lead as the texts in their boxes. Follow-up 2 has date2, time2 and feedback2. */
export type LeadValues = Record<string, string>;

export const PAYMENT: Record<string, string> = { UNPAID: 'Not paid', PARTIAL: 'Partially paid', PAID: 'Fully paid' };

/** What is saved together, with the names the history uses. */
const CONTACT = { customerName: 'Name', phoneNumber: 'Phone', email: 'Email', city: 'City' };
const PERSONAL = { salutation: 'Salutation', address: 'Address', district: 'District' };
const SOURCE = { source: 'Source' };
const QUALITY = { quality: 'Lead quality' };
const SCORE = { studentPercentage: 'Percentage / CGPA' };
const PROGRAM = {
  visaType: 'Program',
  educationalQualification: 'Qualification',
  age: 'Age',
  areYouInterested: 'Interested',
  areYouWorking: 'Working now',
  budgetRange: 'Budget',
  paymentStatus: 'Payment status',
  paymentDetails: 'Payment details',
  closingDate: 'Closing date',
};

const inWords = (field: string, value = ''): string =>
  (field === 'visaType' ? visaTypeLabel(value) : field === 'paymentStatus' ? PAYMENT[value] || value : value) || 'None';

/** One follow-up out of the boxes, as the server keeps it. */
const followUpIn = (values: LeadValues, step: number): FollowUp => {
  const date = values[`date${step}`] || null;
  return { step, date, time: date && (values[`time${step}`] || followUpTime({ step, date, time: null, feedback: null })), feedback: values[`feedback${step}`]?.trim() || null };
};
const followUpText = (f: FollowUp): string => [followUpWhen(f), f.feedback].filter(Boolean).join(' · ') || 'Empty';

/**
 * Saves what was typed on the lead page, only the fields that changed, one part after the other.
 * Tells which fields are saved now and which parts are not, so that only those stay open.
 */
export async function saveLeadEdits(token: string, now: LeadValues, edits: LeadValues, user: User | null) {
  const typed: LeadValues = Object.fromEntries(Object.entries(edits).map(([field, value]) => [field, value.trim()]));
  if (typed.budgetRange) typed.budgetRange = formatCurrencyDisplay(typed.budgetRange) || typed.budgetRange;
  const changed = Object.keys(typed).filter((field) => typed[field] !== (now[field] || ''));
  const saved = Object.keys(typed).filter((field) => !changed.includes(field));
  const failed: string[] = [];
  let why = '';
  if (!changed.length) return { saved, failed, why };

  // Others may have written on the lead since this page was loaded
  const { lead } = await crmService.getLeadOverview(token);
  const login = user?.login || user?.firstName || 'Counselor';
  const log = (actionType: LeadActivity['actionType'], title: string, description: string, fieldChanged?: string) =>
    leadActivityService.logActivity(token, { userName: login, userRole: user?.authorities?.[0], actionType, title, description, fieldChanged });
  const details: string[] = [];

  const part = async (name: string, fields: Record<string, string>, save: (values: LeadValues) => Promise<unknown>) => {
    const mine = Object.keys(fields).filter((field) => changed.includes(field));
    if (!mine.length) return;
    try {
      await save(Object.fromEntries(mine.map((field) => [field, typed[field]])));
      saved.push(...mine);
      mine.filter((field) => fields[field]).forEach((field) => details.push(`${fields[field]}: "${inWords(field, now[field])}" → "${inWords(field, typed[field])}"`));
    } catch (err: any) {
      failed.push(name);
      why = why || err?.message || '';
    }
  };

  await part('Name, phone, email and city', CONTACT, ({ customerName, phoneNumber, email, city }) =>
    crmService.patchCustomer(lead.customerId!, { id: Number(lead.customerId), fullName: customerName, phoneNumber, email, location: city })
  );
  await part('Salutation, address and district', PERSONAL, (values) => crmService.updateLeadPersonal(token, values));
  await part('Source', SOURCE, ({ source }) => crmService.updateLeadSource(token, source));
  await part('Lead quality', QUALITY, ({ quality }) => crmService.updateLeadQuality(token, (quality || null) as LeadQuality | null));
  await part('Program, budget and payment', PROGRAM, (values) => crmService.upsertLeadPreference(lead, values));
  // The stage, the comments and the score are on the same record. The server writes a new stage into the history by itself
  await part('Stage, comment and percentage', { status: '', comment: '', ...SCORE }, async ({ status, comment, studentPercentage }) => {
    let notes = lead.notes || '';
    if (studentPercentage !== undefined) notes = withScore(notes, studentPercentage);
    if (comment) notes = [notes, buildRemarkEntry(comment, user?.firstName || login)].filter(Boolean).join(' | ');
    await crmService.updateLeadStatus(token, status || lead.status || 'CREATED', notes === (lead.notes || '') ? undefined : notes);
    if (comment) await log('REMARKS_ADDED', 'Counselor Remark Recorded', sanitizeRemarkText(comment), 'notes');
  });

  for (const step of FOLLOW_UP_STEPS) {
    const fields = [`date${step}`, `time${step}`, `feedback${step}`];
    await part(`Follow-up ${step}`, Object.fromEntries(fields.map((field) => [field, ''])), async () => {
      const old = followUpText(followUpIn(now, step));
      const next = followUpIn({ ...now, ...typed }, step);
      if (followUpText(next) === old) return;
      await crmService.saveFollowUps(token, [next]);
      await log('DATA_MODIFY', `Follow-up ${step} changed`, `${old} to ${followUpText(next)}`, `followUp${step}`);
    });
  }

  if (details.length) await log('DATA_MODIFY', 'Candidate Details Updated', `Counselor updated ${details.length} field(s):\n• ${details.join('\n• ')}`);
  return { saved, failed, why };
}
