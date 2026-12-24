import type { Lead } from '../types';

/** The number people use for a lead, for example "1001". It is not the database id. Empty when there is none. */
export function leadNo(lead: Pick<Lead, 'leadNumber'> | null | undefined): string {
  return lead?.leadNumber ? String(lead.leadNumber) : '';
}

/** Finds "1001" and "#1001", also while it is still being typed. */
export function leadNoMatches(lead: Pick<Lead, 'leadNumber'>, query: string): boolean {
  const typed = query.trim().replace(/^#/, '');
  return /^\d+$/.test(typed) && leadNo(lead).startsWith(typed);
}
