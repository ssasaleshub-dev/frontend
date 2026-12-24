import type { Lead } from '../types';

/** Passed along when a lead is opened from a filtered page: the leads shown there, in the same order. */
export interface LeadListState {
  listIds?: string[];
}

/** `narrowed`: a filter, search or own order is in use. Without one the lead page lists every lead as usual. */
export function leadListState(leads: Lead[], narrowed: boolean): LeadListState | undefined {
  return narrowed ? { listIds: leads.map((l) => String(l.id)) } : undefined;
}

/** Only the leads from the filtered page, in its order. A lead that was deleted since then is left out. */
export function pickListedLeads(leads: Lead[], listIds: string[]): Lead[] {
  const byId = new Map(leads.map((l) => [String(l.id), l]));
  return listIds.map((id) => byId.get(id)).filter((l): l is Lead => !!l);
}
