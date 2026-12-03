export interface ReminderAlertPayload {
  id: string;
  title: string;
  description?: string;
  scheduledFor?: string;
  url?: string;
  referenceId?: string | number;
  referenceType?: string;
  leadId?: string | number;
  candidateName?: string;
}

export const REMINDER_ALERT_EVENT = 'ssa_reminder_alert_open';

export function isReminderNotificationType(
  type?: string | null,
  referenceType?: string | null,
  title?: string | null
): boolean {
  const upperType = String(type || '').toUpperCase();
  const upperRef = String(referenceType || '').toUpperCase();
  if (upperType === 'REMINDER' || upperType === 'EVENT_REMINDER') return true;
  if (upperRef === 'EVENT' || upperRef === 'REMINDER') return true;
  if (title && /\breminder\b/i.test(title)) return true;
  return false;
}

export function dispatchReminderAlertModal(payload: ReminderAlertPayload): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ReminderAlertPayload>(REMINDER_ALERT_EVENT, { detail: payload }));
}
