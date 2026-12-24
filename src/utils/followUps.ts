/** One of a lead's six follow-ups. The server sends only the ones that are filled in. */
export interface FollowUp {
  step: number;
  date: string | null; // yyyy-mm-dd
  feedback: string | null;
}

export const FOLLOW_UP_STEPS = [1, 2, 3, 4, 5, 6];

/** All six, with the empty ones filled up. */
export const allFollowUps = (list: FollowUp[]): FollowUp[] =>
  FOLLOW_UP_STEPS.map((step) => list.find((f) => f.step === step) || { step, date: null, feedback: null });

/** What must be saved on the lead that stays, so a merge loses nothing of the other lead's follow-ups. */
export function followUpsToMerge(keep: FollowUp[], dup: FollowUp[]): FollowUp[] {
  return dup.flatMap((d) => {
    const k = keep.find((f) => f.step === d.step);
    if (!k) return [d];
    if (k.date === d.date && k.feedback === d.feedback) return [];
    const extra = `From the merged lead: ${[d.date, d.feedback].filter(Boolean).join(' - ')}`;
    // Already there when a first try stopped halfway
    if (k.feedback?.includes(extra)) return [];
    return [{ ...k, feedback: k.feedback ? `${k.feedback}\n${extra}` : extra }];
  });
}
