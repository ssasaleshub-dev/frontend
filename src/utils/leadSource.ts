import type { Lead } from '../types';

/** How a lead reached the office, in the order it is shown. The server knows the same names. */
export const LEAD_SOURCES = ['Meta Ads', 'Calls', 'Direct WhatsApp', 'Direct Walk-in', 'Referral', 'Website', 'Other'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

/** The source of a lead. Without a picked one it follows from the platform, as on the server. */
export function leadSourceOf(lead: Pick<Lead, 'source' | 'platform'>): LeadSource {
  const saved = LEAD_SOURCES.find((s) => s === lead.source);
  if (saved) return saved;
  const platform = (lead.platform || '').toUpperCase();
  if (platform === 'IG' || platform === 'FB') return 'Meta Ads';
  return platform === 'WHATSAPP' ? 'Direct WhatsApp' : 'Other';
}
