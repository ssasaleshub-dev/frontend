import type { FollowUp } from '../../utils/followUps';
import type { LeadOverview, NextActivity } from '../../utils/leadOverview';
import { isMarketingToken } from '../../utils/rbac';
import axiosClient from './axiosClient';
import { API_ENDPOINTS } from '../../config/constants';
import type { Lead, Customer, User } from '../../types';
import { leadsDownloadStarted, rememberSeenLeads } from '../savedLeads';

const DETAILED_LEADS_TTL_MS = 30000;
/** The first page is small so a screen can draw at once; the rest is fetched right after, in one more request. */
export const FIRST_LEADS_PAGE = 20;
type LeadsListener = (leads: Lead[]) => void;
const detailedLeadsCache = new Map<
  string,
  { at: number; promise: Promise<Lead[]>; partial?: Lead[]; listeners: Set<LeadsListener> }
>();
if (typeof window !== 'undefined') {
  const clearDetailedLeadsCache = () => detailedLeadsCache.clear();
  window.addEventListener('ssa-leads-stale', clearDetailedLeadsCache);
  window.addEventListener('crm-data-updated', clearDetailedLeadsCache);
}

/**
 * CRM field names that the backend LeadPreference stores under a different name.
 * Payment status/details now use their own names end to end (the backend renamed its columns
 * and still accepts the old "mattressType"/"mattressSize" keys from older app versions).
 */
export const LEAD_PREFERENCE_FIELD_ALIASES = {
  closingDate: 'purchaseTimeline',
} as const;

/** Old response keys still read as a fallback, e.g. from a backend that hasn't been redeployed yet. */
const LEGACY_RESPONSE_KEYS: Record<string, string> = {
  paymentStatus: 'mattressType',
  paymentDetails: 'mattressSize',
  closingDate: 'purchaseTimeline',
};

type PreferenceField = 'paymentStatus' | 'paymentDetails' | 'closingDate';

/** Converts CRM-named preference fields into the backend's field names. */
export function toLeadPreferencePayload(fields: Record<string, any>): Record<string, any> {
  const payload: Record<string, any> = {};
  Object.entries(fields).forEach(([key, value]) => {
    if (value === undefined) return;
    const alias = LEAD_PREFERENCE_FIELD_ALIASES[key as keyof typeof LEAD_PREFERENCE_FIELD_ALIASES];
    payload[alias || key] = value;
  });
  return payload;
}

/** Reads a CRM field from a lead, falling back to the older key name. */
export function readLeadPreferenceField(lead: Record<string, any> | null | undefined, field: PreferenceField): any {
  if (!lead) return undefined;
  return lead[field] ?? lead[LEGACY_RESPONSE_KEYS[field]];
}

/** The home numbers, asked for before the home page is there. Used once, by the first page that needs them. */
let earlyCounts: { at: number; token: string | null; answer: Promise<any> } | null = null;

export function askHomeCountsEarly(): void {
  const token = localStorage.getItem('id_token');
  if (isMarketingToken(token)) return; // no leads, so no counts
  const answer = axiosClient.get(API_ENDPOINTS.LEADS_ANALYTICS);
  answer.catch(() => {}); // the page that uses it shows the problem
  earlyCounts = { at: Date.now(), token, answer };
}

export const crmService = {
  /**
   * Updates the lead's preference record, or creates one if the lead has none yet.
   * `fields` use CRM names (paymentStatus, paymentDetails, closingDate, budgetRange, ...).
   * Throws on failure so callers can surface the error.
   */
  upsertLeadPreference: (lead: Lead, fields: Record<string, any>): Promise<any> => {
    const payload = toLeadPreferencePayload(fields);
    const prefId = (lead as any).preferenceId || (lead as any).leadPreferenceId;
    if (prefId) {
      payload.id = Number(prefId);
      return axiosClient.patch(`${API_ENDPOINTS.LEAD_PREFERENCES}/${prefId}`, payload);
    }
    payload.lead = { id: lead.id };
    return axiosClient.post(API_ENDPOINTS.LEAD_PREFERENCES, payload);
  },

  getLeadAnalytics: (visaType?: string): Promise<any> => {
    const params = visaType && visaType !== 'ALL' ? { visaType } : undefined;
    if (!params && earlyCounts) {
      const early = earlyCounts;
      earlyCounts = null;
      if (Date.now() - early.at < 10000 && early.token === localStorage.getItem('id_token')) return early.answer;
    }
    return axiosClient.get(API_ENDPOINTS.LEADS_ANALYTICS, params ? { params } : undefined);
  },

  /** Only the newest few leads (one small request, nothing cached): for the home screen of the phone app. */
  getFirstLeads: async (visaType?: string, size: number = FIRST_LEADS_PAGE): Promise<Lead[]> => {
    const params: Record<string, any> = { offset: 0, limit: size };
    if (visaType && visaType !== 'ALL') params.visaType = visaType;
    const res: any = await axiosClient.get(API_ENDPOINTS.LEADS_DETAILED, { params });
    return Array.isArray(res) ? res.slice(0, size) : res;
  },

  /** One step of the list, newest first (the phone app loads the next step while scrolling). */
  getLeadsStep: async (offset: number, limit: number = FIRST_LEADS_PAGE): Promise<Lead[]> => {
    const res: any = await axiosClient.get(API_ENDPOINTS.LEADS_DETAILED, { params: { offset, limit } });
    const leads: Lead[] = Array.isArray(res) ? res : [];
    rememberSeenLeads(leads);
    return leads;
  },

  /** Other leads with the same phone or email. A server that does not know this yet gives none. */
  getDuplicateLeads: (id: string | number): Promise<Lead[]> =>
    axiosClient.get(`${API_ENDPOINTS.LEADS_DETAILED}/${id}/duplicates`).then(
      (res: any) => (Array.isArray(res) ? res : []),
      () => []
    ),

  /**
   * All leads for this person. The list arrives in two pages: `onPartial` is called with the first page
   * as soon as it is here (so the screen can draw), the returned promise gives the full list.
   */
  getDetailedLeads: (visaType?: string, onPartial?: LeadsListener): Promise<Lead[]> => {
    const baseParams: Record<string, any> = visaType && visaType !== "ALL" ? { visaType } : {};
    // Many screens ask for the full list; reuse one download for a short while (cleared after any change)
    const key = visaType && visaType !== "ALL" ? visaType : "ALL";
    const hit = detailedLeadsCache.get(key);
    if (hit && Date.now() - hit.at < DETAILED_LEADS_TTL_MS) {
      if (onPartial) {
        hit.listeners.add(onPartial);
        if (hit.partial) onPartial(hit.partial);
      }
      return hit.promise;
    }
    const remember = key === "ALL" ? leadsDownloadStarted() : undefined;
    const listeners = new Set<LeadsListener>();
    if (onPartial) listeners.add(onPartial);
    const entry: { at: number; promise: Promise<Lead[]>; partial?: Lead[]; listeners: Set<LeadsListener> } = {
      at: Date.now(),
      promise: undefined as unknown as Promise<Lead[]>,
      listeners,
    };
    const promise: Promise<Lead[]> = (async () => {
      const first: any = await axiosClient.get(API_ENDPOINTS.LEADS_DETAILED, {
        params: { ...baseParams, offset: 0, limit: FIRST_LEADS_PAGE },
      });
      // A server that does not page yet sends everything; a short page means there is nothing more
      if (!Array.isArray(first) || first.length !== FIRST_LEADS_PAGE) return first;
      entry.partial = first;
      listeners.forEach((fn) => fn(first));
      const rest: any = await axiosClient.get(API_ENDPOINTS.LEADS_DETAILED, {
        params: { ...baseParams, offset: FIRST_LEADS_PAGE },
      });
      if (!Array.isArray(rest)) return first;
      const seen = new Set(first.map((l: any) => String(l.id)));
      return first.concat(rest.filter((l: any) => !seen.has(String(l.id))));
    })();
    entry.promise = promise;
    if (remember) promise.then(remember, () => {});
    detailedLeadsCache.set(key, entry);
    promise.catch(() => {
      if (detailedLeadsCache.get(key)?.promise === promise) detailedLeadsCache.delete(key);
    });
    return promise;
  },
  /** Program an admin has set for each Meta campaign: [{ campaignId, visaType }] */
  getCampaignPrograms: (): Promise<Array<{ campaignId: number; visaType: string }>> =>
    axiosClient.get('/api/campaign-programs'),

  /** Admin only. Sets the program for a campaign and moves its existing leads; "AUTO" clears it. */
  setCampaignProgram: (campaignId: number, visaType: string): Promise<{ updatedLeads: number }> =>
    axiosClient.put(`/api/campaign-programs/${campaignId}`, { visaType }),

  getDetailedLeadById: (id: string | number): Promise<Lead> =>
    axiosClient.get(`${API_ENDPOINTS.LEADS_DETAILED}/${id}`),

  assignLead: (id: string | number, assignedTo: string): Promise<any> =>
    axiosClient.patch(`/api/leads/${id}/assign`, { assignedTo }),

  /** The support staff the signed-in user can give leads to. */
  getSupportStaff: (): Promise<User[]> => axiosClient.get('/api/support-staff'),

  /** Names and photos of everyone who has a lead (admins and the marketing team). */
  getLeadPeople: (): Promise<any[]> => axiosClient.get('/api/lead-people'),

  /** Gives leads to a support person; an empty login takes them back. */
  assignSupport: (leadIds: string[], login: string): Promise<{ updated: number; skipped: number }> =>
    axiosClient.patch('/api/leads/support', { leadIds, login }),

  /** Marks the lead Hot, Warm or Cold; null takes the mark off. */
  updateLeadQuality: (id: string | number, quality: string | null): Promise<any> =>
    axiosClient.patch(`/api/leads/${id}/quality`, { quality }),

  /** Saves only the values given; an empty text takes a value off. */
  updateLeadPersonal: (id: string | number, changed: { salutation?: string; address?: string; district?: string }): Promise<any> =>
    axiosClient.patch(`/api/leads/${id}/personal`, changed),

  updateLeadSource: (id: string | number, source: string): Promise<any> => axiosClient.patch(`/api/leads/${id}/source`, { source }),

  /** Follow-ups 1 to 6; only the filled-in ones come back. */
  getFollowUps: (id: string | number): Promise<FollowUp[]> => axiosClient.get(`/api/leads/${id}/follow-ups`),

  /** Admin only: the follow-ups of every lead that has any, by the lead's secret id. */
  getAllFollowUps: (): Promise<Record<string, FollowUp[]>> => axiosClient.get('/api/leads/follow-ups'),

  /** The open reminder of each lead that has one, by the lead's secret id (admins and the marketing team). */
  getNextActivities: (): Promise<Record<string, NextActivity>> => axiosClient.get('/api/leads/next-activities'),

  /** One lead with its reminders, follow-ups and history, only to look at (the marketing team). */
  getLeadOverview: (id: string | number): Promise<LeadOverview> => axiosClient.get(`/api/leads/${id}/overview`),

  /** Saves the given follow-ups and returns all of them; the ones not given stay as they are. */
  saveFollowUps: (id: string | number, changed: FollowUp[]): Promise<FollowUp[]> =>
    axiosClient.put(`/api/leads/${id}/follow-ups`, changed),

  updateLeadStatus: (id: string | number, status: string, notes?: string): Promise<any> =>
    axiosClient.patch(`/api/leads/${id}/status`, { status, notes }),

  getLeads: (page: number = 0, size: number = 50, sort: string = 'id,desc'): Promise<any> =>
    axiosClient.get(API_ENDPOINTS.LEADS, { params: { page, size, sort } }),
  getLeadById: (id: string | number): Promise<Lead> =>
    axiosClient.get(`${API_ENDPOINTS.LEADS}/${id}`),
  createLead: (leadData: Partial<Lead>): Promise<Lead> =>
    axiosClient.post(API_ENDPOINTS.LEADS, leadData),
  updateLead: (id: string | number, leadData: Partial<Lead>): Promise<Lead> =>
    axiosClient.put(`${API_ENDPOINTS.LEADS}/${id}`, leadData),
  patchLead: (id: string | number, leadData: Partial<Lead>): Promise<Lead> =>
    axiosClient.patch(`${API_ENDPOINTS.LEADS}/${id}`, leadData),
  deleteLead: (id: string | number): Promise<any> =>
    axiosClient.delete(`${API_ENDPOINTS.LEADS}/${id}`),

  importLeadsFile: (file: File): Promise<any> => {
    const formData = new FormData();
    formData.append('file', file);
    return axiosClient.post(API_ENDPOINTS.LEADS_IMPORT_FILE, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  importRawLeads: (rawData: string): Promise<any> =>
    axiosClient.post(API_ENDPOINTS.LEADS_IMPORT_RAW, rawData, {
      headers: { 'Content-Type': 'text/plain' },
    }),
  seedSampleLeads: (): Promise<any> => axiosClient.post(API_ENDPOINTS.LEADS_IMPORT_SAMPLE),

  getCustomers: async (
    page: number = 0,
    size: number = 25,
    paged: boolean = true,
    sort: string = 'id,desc'
  ): Promise<any> => {
    try {
      return await axiosClient.get(API_ENDPOINTS.CUSTOMERS, {
        params: { page, size, paged, sort },
      });
    } catch (err: any) {
      const status = err?.response?.status ?? err?.status;
      // Retry without paged/sort params if backend rejects or fails on pagination/sort query args
      if (status && status >= 400) {
        try {
          return await axiosClient.get(API_ENDPOINTS.CUSTOMERS, {
            params: { page, size },
          });
        } catch {
          try {
            return await axiosClient.get(API_ENDPOINTS.CUSTOMERS);
          } catch (innerErr: any) {
            // Fallback for page 0: derive contact list from detailed leads if /api/customers is down (500)
            if (page === 0) {
              try {
                const detailed = await axiosClient.get<Lead[]>(API_ENDPOINTS.LEADS_DETAILED);
                if (Array.isArray(detailed)) {
                  const seen = new Set<string>();
                  const derived: Customer[] = [];
                  for (const l of detailed) {
                    const phone = (l.phoneNumber || l.customer?.phoneNumber || '').trim();
                    const fullName = (l.customerName || l.customer?.fullName || '').trim();
                    const key = String(l.customer?.id || l.customerId || phone || l.id);
                    if (!key || seen.has(key) || (!fullName && !phone)) continue;
                    seen.add(key);
                    derived.push({
                      id: (l.customer?.id || l.customerId || l.id) as any,
                      fullName: fullName || phone,
                      phoneNumber: phone,
                      location: l.location || l.customer?.location,
                      createdAt: l.createdAt,
                    });
                  }
                  return {
                    content: derived,
                    totalElements: derived.length,
                    hasMore: false,
                    _derivedFallback: true,
                  };
                }
              } catch {
                // ignore fallback error and throw original
              }
            }
            throw innerErr;
          }
        }
      }
      throw err;
    }
  },
  getCustomerById: (id: string | number): Promise<Customer> =>
    axiosClient.get(`${API_ENDPOINTS.CUSTOMERS}/${id}`),
  createCustomer: (customerData: Partial<Customer>): Promise<Customer> =>
    axiosClient.post(API_ENDPOINTS.CUSTOMERS, customerData),
  updateCustomer: (id: string | number, customerData: Partial<Customer>): Promise<Customer> =>
    axiosClient.put(`${API_ENDPOINTS.CUSTOMERS}/${id}`, customerData),
  /** Changes only the given fields */
  patchCustomer: (id: string | number, customerData: Partial<Customer>): Promise<Customer> =>
    axiosClient.patch(`${API_ENDPOINTS.CUSTOMERS}/${id}`, customerData),
  deleteCustomer: (id: string | number): Promise<any> =>
    axiosClient.delete(`${API_ENDPOINTS.CUSTOMERS}/${id}`),

  getLeadForms: (): Promise<any> => axiosClient.get(API_ENDPOINTS.LEAD_FORMS),
  getLeadPreferences: (): Promise<any> => axiosClient.get(API_ENDPOINTS.LEAD_PREFERENCES),
  createLeadPreference: (prefData: any): Promise<any> =>
    axiosClient.post(API_ENDPOINTS.LEAD_PREFERENCES, prefData),
  updateLeadPreference: (id: string | number, prefData: any): Promise<any> =>
    axiosClient.put(`${API_ENDPOINTS.LEAD_PREFERENCES}/${id}`, prefData),
};

export default crmService;
