/**
 * Unified Indian Standard Time (IST - Asia/Kolkata) & 12-Hour AM/PM Time Formatters
 *
 * Ensures all dates and times across web and native Android/iOS apps are consistently
 * formatted in Indian Standard Time (IST, UTC+5:30) using 12-hour AM/PM format.
 */

export const IST_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60 * 1000;

/** Building a date formatter is slow, so each kind is built once and used again. */
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatIST(date: Date, options: Intl.DateTimeFormatOptions): string {
  const key = JSON.stringify(options);
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-IN', { timeZone: IST_TIMEZONE, ...options });
    formatters.set(key, formatter);
  }
  return formatter.format(date);
}

/**
 * YYYY-MM-DD in the device's local time. Do not use toISOString() for dates the user picks:
 * it is UTC, so between midnight and 05:30 IST it returns yesterday.
 */
export function toLocalDateString(date: Date = new Date()): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/**
 * Converts any time string (e.g. "23:02:00", "23:02", "09:30", "14:45:10") to 12-hour AM/PM format.
 * Examples:
 *   format12HourTime("23:02:00") => "11:02 PM"
 *   format12HourTime("23:02")    => "11:02 PM"
 *   format12HourTime("09:05")    => "9:05 AM"
 *   format12HourTime("00:00")    => "12:00 AM"
 *   format12HourTime("12:00")    => "12:00 PM"
 *   format12HourTime(null)       => "" (or fallback)
 */
export function format12HourTime(timeStr?: string | null, fallback: string = ''): string {
  if (!timeStr || typeof timeStr !== 'string') return fallback;
  const clean = timeStr.trim();
  if (!clean) return fallback;

  // If already in 12h format (contains AM or PM), normalize spacing and return
  if (/(am|pm)/i.test(clean)) return clean;

  const parts = clean.split(':').map((p) => parseInt(p, 10));
  if (parts.length === 0 || isNaN(parts[0])) return clean;

  const rawHours = parts[0];
  const minutes = isNaN(parts[1]) ? 0 : parts[1];
  const period = rawHours >= 12 ? 'PM' : 'AM';
  const hours12 = rawHours % 12 || 12;
  const minutesStr = String(minutes).padStart(2, '0');

  return `${hours12}:${minutesStr} ${period}`;
}

/**
 * Formats a Date or ISO timestamp into 12-hour AM/PM time in IST (Asia/Kolkata).
 * Example: "11:02 PM" (or "11:02:30 PM" if includeSeconds is true)
 */
export function formatIndianTime(
  dateOrIso?: Date | string | number | null,
  options?: { includeSeconds?: boolean; fallback?: string }
): string {
  if (!dateOrIso) return options?.fallback ?? '—';
  try {
    const d =
      typeof dateOrIso === 'string' || typeof dateOrIso === 'number'
        ? new Date(dateOrIso)
        : dateOrIso;
    if (isNaN(d.getTime())) return options?.fallback ?? '—';

    return formatIST(d, {
      hour: 'numeric',
      minute: '2-digit',
      second: options?.includeSeconds ? '2-digit' : undefined,
      hour12: true,
    });
  } catch {
    return options?.fallback ?? '—';
  }
}

/**
 * Formats a Date or ISO timestamp into a full Indian Date + 12-hour AM/PM time in IST.
 * Example: "08 Nov 2026, 11:02 PM"
 */
export function formatIndianDateTime(
  dateOrIso?: Date | string | number | null,
  options?: { includeYear?: boolean; fallback?: string }
): string {
  if (!dateOrIso) return options?.fallback ?? '—';
  try {
    const d =
      typeof dateOrIso === 'string' || typeof dateOrIso === 'number'
        ? new Date(dateOrIso)
        : dateOrIso;
    if (isNaN(d.getTime())) return options?.fallback ?? '—';

    return formatIST(d, {
      day: 'numeric',
      month: 'short',
      year: options?.includeYear !== false ? 'numeric' : undefined,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return options?.fallback ?? '—';
  }
}

/**
 * Formats a Date or ISO timestamp into Indian Date in IST.
 * Example: "8 Nov 2026"
 */
export function formatIndianDate(
  dateOrIso?: Date | string | number | null,
  options?: { weekday?: boolean; fallback?: string }
): string {
  if (!dateOrIso) return options?.fallback ?? '—';
  try {
    const d =
      typeof dateOrIso === 'string' || typeof dateOrIso === 'number'
        ? new Date(dateOrIso)
        : dateOrIso;
    if (isNaN(d.getTime())) return options?.fallback ?? '—';

    return formatIST(d, {
      weekday: options?.weekday ? 'short' : undefined,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return options?.fallback ?? '—';
  }
}

/** "51 minutes ago", "3 hours ago", "2 days ago", then a plain date */
export function timeAgo(iso: string): string {
  const t = new Date(iso).getTime();
  if (!iso || Number.isNaN(t)) return '';
  const sec = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} minute${min === 1 ? '' : 's'} ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? '' : 's'} ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} day${day === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * Formats a Date or ISO timestamp into YYYY-MM-DD in IST (Asia/Kolkata) for date-picker filtering.
 */
export function toISTDateKey(dateOrIso?: Date | string | number | null): string {
  if (!dateOrIso) return '';
  try {
    const d =
      typeof dateOrIso === 'string' || typeof dateOrIso === 'number'
        ? new Date(dateOrIso)
        : dateOrIso;
    if (isNaN(d.getTime())) return '';

    // India is always UTC+5:30. Plain arithmetic, because this runs for every lead on the slow phones
    return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

/**
 * Cleans notification title: removes bell emojis, "Reminder:" prefixes,
 * and deduplicates consecutive repeating words (e.g. "Administrator Administrator" -> "Administrator").
 */
export function cleanNotificationTitle(rawTitle?: string): string {
  if (!rawTitle) return '';
  let cleaned = rawTitle.replace(/^(?:🔔|🎯)\s*/, '').replace(/🎯\s*/g, '').replace(/^Reminder:\s*/i, '').trim();
  // Fix robotic "1 New Leads Received!" grammar -> "1 New Lead Received"
  cleaned = cleaned.replace(/^1\s+New\s+Leads\s+Received!?/i, '1 New Lead Received');
  const words = cleaned.split(/\s+/);
  if (words.length === 2 && words[0].toLowerCase() === words[1].toLowerCase()) {
    return words[0];
  }
  return cleaned;
}

/**
 * Strips unwanted static boilerplate prefixes/suffixes from reminder messages
 * so that only user-entered data is displayed.
 */
export function cleanNotificationMessage(msg?: string, title?: string): string {
  if (!msg) return '';
  let cleaned = msg.trim();
  // Strip robotic lead batch boilerplate
  cleaned = cleaned.replace(/^Batch of 1 leads?:\s*/i, '');
  cleaned = cleaned.replace(/^Batch of (\d+) leads?:\s*/i, '$1 leads: ');
  // Strip robotic boilerplate prefixes
  cleaned = cleaned.replace(/^Reminder for candidate\s*/i, '');
  cleaned = cleaned.replace(/^Reminder for\s*/i, '');
  cleaned = cleaned.replace(/^Candidate:\s*/i, '');
  // Strip trailing " (Scheduled for ...)" or " scheduled at ..." or " scheduled for ..."
  cleaned = cleaned.replace(/\s*\(Scheduled for[^)]*\)/i, '');
  cleaned = cleaned.replace(/\s*scheduled (at|for) \d{1,2}:\d{2}(\s*(AM|PM))?\.?/i, '');
  cleaned = cleaned.replace(/^Reminder scheduled for \d{1,2}:\d{2}(\s*(AM|PM))?\.?/i, '');
  cleaned = cleaned.replace(/^Scheduled for \d{1,2}:\d{2}(\s*(AM|PM))?\.?/i, '');
  // Format lead batch messages cleanly
  cleaned = cleaned.replace(/^Batch of 1 leads?:\s*/i, 'Candidate: ');
  cleaned = cleaned.replace(/^Batch of (\d+) leads?:\s*/i, '$1 candidates: ');
  cleaned = cleaned.trim();
  // If cleaned message is just a generic category name or identical to title, return empty string
  const lower = cleaned.toLowerCase();
  if (
    lower === 'reminder' ||
    lower === 'general reminder' ||
    lower === 'candidate callback' ||
    lower === 'callback' ||
    lower === 'follow-up' ||
    lower === 'followup' ||
    lower === 'event' ||
    lower === 'meeting' ||
    (title && lower === title.trim().toLowerCase())
  ) {
    return '';
  }
  return cleaned;
}


