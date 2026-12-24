import type { Lead } from '../types';

/** How likely a lead is to join. Only people choose it; the app never guesses. */
export type LeadQuality = 'Hot' | 'Warm' | 'Cold';

export const LEAD_QUALITIES: LeadQuality[] = ['Hot', 'Warm', 'Cold'];

/** The mark on a lead, or null when nobody has chosen one. */
export function qualityOf(lead: Pick<Lead, 'leadQuality'> | null | undefined): LeadQuality | null {
  return LEAD_QUALITIES.find((q) => q === lead?.leadQuality) || null;
}

export const QUALITY_TEXT: Record<LeadQuality, string> = {
  Hot: 'text-[#ff3b30]',
  Warm: 'text-[#ff9500]',
  Cold: 'text-[#8e8e93]',
};
