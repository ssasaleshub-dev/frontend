import { formatIndianDateTime } from './dateTimeUtils';

/** One of a lead's six follow-ups. The server sends only the ones that are filled in. */
export interface FollowUp {
  step: number;
  date: string | null; // yyyy-mm-dd
  time: string | null; // hh:mm, may come with seconds
  feedback: string | null;
  /** A reminder is waiting for it. Only the server decides this. */
  reminder?: boolean;
}

/** Used when only a date is picked; the server uses the same. */
export const DEFAULT_FOLLOW_UP_TIME = '10:00';

export const followUpTime = (f: FollowUp): string => (f.time || DEFAULT_FOLLOW_UP_TIME).slice(0, 5);

/** "26 Dec 2026, 10:00 am", or an empty text without a date. */
export const followUpWhen = (f?: FollowUp): string => (f?.date ? formatIndianDateTime(`${f.date}T${followUpTime(f)}:00+05:30`) : '');

export const FOLLOW_UP_STEPS = [1, 2, 3, 4, 5, 6];

/** All six, with the empty ones filled up. */
export const allFollowUps = (list: FollowUp[]): FollowUp[] =>
  FOLLOW_UP_STEPS.map((step) => list.find((f) => f.step === step) || { step, date: null, time: null, feedback: null });

/** What must be saved on the lead that stays, so a merge loses nothing of the other lead's follow-ups. */
export function followUpsToMerge(keep: FollowUp[], dup: FollowUp[]): FollowUp[] {
  return dup.flatMap((d) => {
    const k = keep.find((f) => f.step === d.step);
    if (!k) return [d];
    if (followUpWhen(k) === followUpWhen(d) && k.feedback === d.feedback) return [];
    const extra = `From the merged lead: ${[followUpWhen(d), d.feedback].filter(Boolean).join(' - ')}`;
    // Already there when a first try stopped halfway
    if (k.feedback?.includes(extra)) return [];
    return [{ ...k, feedback: k.feedback ? `${k.feedback}\n${extra}` : extra }];
  });
}
