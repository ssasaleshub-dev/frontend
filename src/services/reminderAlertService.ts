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

/** Only real reminders ring. Titles and reference types are not enough to tell. */
export function isReminderNotificationType(type?: string | null): boolean {
  const upper = String(type || '').toUpperCase();
  return upper === 'REMINDER' || upper === 'EVENT_REMINDER';
}

const ALERTED_KEY = 'ssa_reminder_alerted_v1';
// Longer than the catch-up window plus the server's delay, so late copies stay quiet
const REPEAT_BLOCK_MS = 15 * 60 * 1000;

/** True only for the first source (timer, socket or push) that reports this reminder. */
function claimAlert(key: string): boolean {
  try {
    const now = Date.now();
    const seen: Record<string, number> = JSON.parse(localStorage.getItem(ALERTED_KEY) || '{}');
    Object.keys(seen).forEach((k) => {
      if (now - seen[k] > REPEAT_BLOCK_MS) delete seen[k];
    });
    if (seen[key]) return false;
    seen[key] = now;
    localStorage.setItem(ALERTED_KEY, JSON.stringify(seen));
    return true;
  } catch {
    return true;
  }
}

/** Opens the reminder popup once per reminder. Returns false if it already alerted. */
export function dispatchReminderAlertModal(payload: ReminderAlertPayload): boolean {
  if (typeof window === 'undefined') return false;
  if (!claimAlert(String(payload.referenceId || payload.id))) return false;
  window.dispatchEvent(new CustomEvent<ReminderAlertPayload>(REMINDER_ALERT_EVENT, { detail: payload }));
  return true;
}
