import type { NotificationItem } from '../services/reminderNotificationService';
import { cleanNotificationMessage, cleanNotificationTitle, formatIndianDate } from './dateTimeUtils';
import { plainName } from './plainName';

/* What a notification says: used by the side panel (computers) and the Notifications page (phones) */

export type NotificationKind = 'lead' | 'reminder' | 'chat' | 'other';
export type NotificationFilter = 'all' | 'unread' | NotificationKind;

export interface NotificationEntry {
  item: NotificationItem;
  kind: NotificationKind;
  /** In bold, in front of the text */
  names: string[];
  /** People who are not named: "and 4 others" */
  more: number;
  text: string;
}

/** Long messages are cut here, so the time after them always shows */
const short = (text: string) => (text.length > 110 ? `${text.slice(0, 108).trimEnd()}…` : text);

export function notificationEntry(item: NotificationItem): NotificationEntry {
  const type = String(item.type || '').toUpperCase();
  const title = cleanNotificationTitle(item.title);
  const message = cleanNotificationMessage(item.message, title);

  const assigned = type === 'LEAD_ASSIGNED';
  if (assigned || type === 'NEW_LEAD' || type === 'NEW_LEAD_BATCH' || /new leads? received/i.test(title)) {
    // "New Lead Received: Name", or the names stand in the message: "2 leads: Name, Name and 4 more"
    const inTitle = title.match(/^new lead received:\s*(.+)$/i)?.[1];
    const count = Number(title.match(/^(\d+) new leads?/i)?.[1] || 1);
    const list = inTitle || message.replace(/^\d+ (leads|candidates):\s*/i, '');
    const more = count > 1 ? Number(list.match(/ and (\d+) more$/)?.[1] || 0) : 0;
    const names = (count > 1 ? list.replace(/ and \d+ more$/, '').split(', ') : [list]).map((n) => plainName(n).trim()).filter(Boolean);
    if (names.length) {
      const one = names.length + more === 1;
      const text = assigned ? (one ? 'was given to you.' : 'were given to you.') : one ? 'is a new lead.' : 'are new leads.';
      return { item, kind: 'lead', names, more, text };
    }
  }
  if (type === 'CHAT') {
    const team = / \(Team Chat\)$/.test(title);
    return { item, kind: 'chat', names: [title.replace(/ \(Team Chat\)$/, '')], more: 0, text: `sent a message${team ? ' in Team Chat' : ''}: ${short(message)}` };
  }
  // The picture already says what it is: no "⏳" or "⚠️" in front of the title
  const plainTitle = title.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '') || title;
  return { item, kind: type === 'REMINDER' || type === 'TASK' ? 'reminder' : 'other', names: [plainTitle], more: 0, text: message && `· ${short(message)}` };
}

/** 4m, 9h, 2d, then the date; the year only when it is long ago */
export function shortAgo(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (Number.isNaN(mins)) return '';
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h`;
  if (mins < 10080) return `${Math.floor(mins / 1440)}d`;
  const date = formatIndianDate(iso);
  return mins < 300 * 1440 ? date.replace(/ \d{4}$/, '') : date;
}

const SECTIONS = ['Today', 'Yesterday', 'This week', 'This month', 'Earlier'] as const;

function sectionOf(iso: string): (typeof SECTIONS)[number] {
  const midnight = new Date().setHours(0, 0, 0, 0);
  const t = new Date(iso).getTime();
  const day = 86400000;
  if (t >= midnight) return 'Today';
  if (t >= midnight - day) return 'Yesterday';
  if (t >= midnight - 6 * day) return 'This week';
  if (t >= midnight - 29 * day) return 'This month';
  return 'Earlier';
}

/** The notifications of a filter, under their headings; pinned ones come first. */
export function notificationSections(entries: NotificationEntry[], filter: NotificationFilter, pinned: string[] = []) {
  const shown = entries.filter((e) => filter === 'all' || (filter === 'unread' ? !e.item.isRead : e.kind === filter));
  const headingOf = ({ item }: NotificationEntry) => (pinned.includes(String(item.id)) ? 'Pinned' : sectionOf(item.createdAt));
  return ['Pinned', ...SECTIONS]
    .map((label) => ({ label, entries: shown.filter((e) => headingOf(e) === label) }))
    .filter((section) => section.entries.length);
}
