/**
 * Counselor remarks storage helpers.
 *
 * The backend keeps all remarks in the lead's single `notes` text field, joined with " | ".
 * New entries are stored as "[YYYY-MM-DD HH:mm · author] text" (time in IST) so each remark keeps
 * its own date and author. Older entries without that prefix still parse, falling back to the
 * provided date/author.
 */

export interface RemarkEntry {
  note: string;
  date: string;
  author: string;
  /** The exact stored segment, used to rebuild the notes field without altering other entries. */
  raw: string;
  /** False when the stored text has no date and author of its own (form details, older call results). */
  dated: boolean;
}

const REMARK_SEPARATOR = ' | ';
const ENTRY_PREFIX = /^\[(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) · ([^\]]+)\]\s*([\s\S]*)$/;

/** The separator character can't appear inside a remark, or the entry would be split in two. */
export function sanitizeRemarkText(text: string): string {
  return text.replace(/\|/g, '/').trim();
}

function formatISTStamp(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

export function buildRemarkEntry(text: string, author: string, date: Date = new Date()): string {
  const safeAuthor = (author || 'Counselor').replace(/[\]|]/g, '').trim() || 'Counselor';
  return `[${formatISTStamp(date)} · ${safeAuthor}] ${sanitizeRemarkText(text)}`;
}

/** The student's score in the notes: "CGPA: 80%", or "CGPA/Percentage: 80%" from the lead form. */
const SCORE = /(?:what_is_your_cgpa_or_current_percentage|cgpa[\s/]*(?:percentage|cgpa)|cgpa|percentage|score|marks)\s*[:=?][^|\n,;]*\n?/i;

/**
 * The notes with a new score. An empty "CGPA:" stays behind when it is taken off, so the answer of the lead form does not
 * come back. Only an entry of its own is replaced: "IELTS score: 6.5" or "Remarks: ..." in somebody's comment stays as it is.
 */
export function withScore(notes: string, score: string): string {
  const entry = `CGPA: ${sanitizeRemarkText(score)}`;
  const at = notes.search(SCORE);
  // An old call result on the next line becomes the next entry, or it would be read as the score
  if (at >= 0 && /(?:^|[|\n])\s*$/.test(notes.slice(0, at))) return notes.replace(SCORE, (old) => (old.endsWith('\n') ? `${entry} | ` : entry));
  return notes ? `${entry} | ${notes}` : entry;
}

/** Parses the notes field into entries, in stored order (oldest first). */
export function parseRemarks(
  notes: string | undefined | null,
  fallbackDate: string,
  fallbackAuthor: string
): RemarkEntry[] {
  if (!notes) return [];
  return notes
    .split(/\s*\|\s*|\s*\n(?=\[Call Outcome:)/i) // older call results were added on a new line
    .filter(Boolean)
    .map((raw) => {
      const m = raw.match(ENTRY_PREFIX);
      if (m) {
        return { note: m[4], date: `${m[1]}T${m[2]}:00+05:30`, author: m[3].trim(), raw, dated: true };
      }
      return { note: raw, date: fallbackDate, author: fallbackAuthor, raw, dated: false };
    });
}

/** Rebuilds the notes field from entries given in stored order. */
export function joinRemarks(entries: RemarkEntry[]): string {
  return entries.map((e) => e.raw).join(REMARK_SEPARATOR);
}

/** Lines the server writes by itself when a lead comes in from a Meta form. */
export function isFormNote(entry: RemarkEntry): boolean {
  return !entry.dated && /^(captured via|page id:|campaign:|cgpa\/percentage:|cgpa:\s*$)/i.test(entry.note.trim());
}

/** Only what people wrote on the lead, as on its Notes page: no form details, dates or authors. */
export const writtenComment = (notes: string | undefined | null): string =>
  parseRemarks(notes, '', '')
    .filter((e) => !isFormNote(e) && (e.dated || !/^form id/i.test(e.note.trim())))
    .map((e) => e.note.trim())
    .filter(Boolean)
    .join(' · ');

/** Adds a call result to the stored notes, with its own date and author. */
export function addCallResult(notes: string | undefined | null, savedAs: string, text: string, author: string): string {
  const entry = buildRemarkEntry(`[Call Outcome: ${savedAs}] ${text}`, author);
  return notes ? `${notes}${REMARK_SEPARATOR}${entry}` : entry;
}
