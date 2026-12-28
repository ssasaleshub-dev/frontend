import { Capacitor } from '@capacitor/core';

/**
 * Application Constants for Overseas Work & Study Visa Consultancy CRM
 */

export const APP_ENV = (import.meta.env.VITE_ENV || 'production').toLowerCase();

export const API_ENV_CONFIG = {
  local: import.meta.env.VITE_API_LOCAL || 'https://srv2054834.hstgr.cloud/dev/',
  prod: import.meta.env.VITE_API_PROD || 'https://srv2054834.hstgr.cloud/prod/',
  base: import.meta.env.VITE_API_BASE_URL,
};

/**
 * The Android app talks to the website address (Cloudflare), which answers on IPv4 and IPv6. The server’s own
 * address does not answer on IPv6, so phones that try IPv6 first waited a long time before anything loaded.
 */
export const APP_SERVER_URL = 'https://ssasaleshub.cloud/';

export const API_BASE_URL: string = (() => {
  const browserBase = API_ENV_CONFIG.base;

  if (browserBase && browserBase !== '') return browserBase;

  if (Capacitor.isNativePlatform()) {
    // On physical mobile devices, always connect to the verified cloud backend
    // Safeguard against localhost on physical mobile hardware
    const target =
      APP_ENV === 'local' || APP_ENV === 'development'
        ? API_ENV_CONFIG.local
        : APP_SERVER_URL;
    if (target && !target.includes('localhost') && !target.includes('127.0.0.1')) {
      return target;
    }
    return APP_SERVER_URL;
  }

  return '';
})();

export const R2_PUBLIC_URL =
  import.meta.env.VITE_R2_PUBLIC_URL || 'https://pub-ssasaleshub.r2.dev';

export const STORAGE_KEYS = {
  TOKEN: 'ssa_id_token',
  ID_TOKEN: 'id_token',
  USER: 'ssa_user',
} as const;

export const API_ENDPOINTS = {
  AUTHENTICATE: '/api/authenticate',
  ACCOUNT: '/api/account',
  CHANGE_PASSWORD: '/api/account/change-password',
  CHANGE_PASSWORD_INIT_OTP: '/api/account/change-password/init-otp',
  RESET_PASSWORD_INIT: '/api/account/reset-password/init',
  RESET_PASSWORD_FINISH: '/api/account/reset-password/finish',
  REGISTER: '/api/register',
  ADMIN_USERS: '/api/admin/users',
  ADMIN_USER_AUTHORITIES: '/api/admin/users/authorities',
  AUTHORITIES: '/api/authorities',

  LEADS_ANALYTICS: '/api/leads/analytics',
  LEADS_DETAILED: '/api/leads/detailed',
  LEADS: '/api/leads',
  LEADS_IMPORT_FILE: '/api/leads/import/file',
  LEADS_IMPORT_RAW: '/api/leads/import/raw',
  LEADS_IMPORT_SAMPLE: '/api/leads/import/sample',

  CUSTOMERS: '/api/customers',

  LEAD_FORMS: '/api/lead-forms',
  LEAD_PREFERENCES: '/api/lead-preferences',

  MESSAGES: '/api/messages',
  MESSAGES_P2P: '/api/messages/p2p',
  FILES_UPLOAD: '/api/files/upload',
} as const;

export const VISA_TYPES = {
  WORK_VISA: {
    key: 'WORK_VISA',
    label: 'Work Visa',
    badgeClass: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]',
    description: 'Candidates seeking international employment & work permits',
  },
  STUDY_VISA: {
    key: 'STUDY_VISA',
    label: 'Study Visa',
    badgeClass: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]',
    description: 'Students seeking overseas university admissions & study permits',
  },
  OTHER_VISA: {
    key: 'OTHER_VISA',
    label: 'Other Visa',
    badgeClass: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]',
    description: '3rd category / Other Visa inquiries and candidates',
  },
} as const;

export const USER_ROLES = {
  ADMIN: 'ROLE_ADMIN',
  SUPER_ADMIN: 'ROLE_SUPER_ADMIN',
  SUPPORT_STAFF: 'ROLE_SUPPORT_STAFF',
  MARKETING: 'ROLE_MARKETING',
  WORK_VISA_COUNSELOR: 'ROLE_WORK_VISA',
  STUDY_VISA_COUNSELOR: 'ROLE_STUDY_VISA',
  DOMESTIC_COLLEGE_ADMISSION: 'ROLE_DOMESTIC_COLLEGE_ADMISSION',
  LLB: 'ROLE_LLB',
  MBA: 'ROLE_MBA',
  MPHARM: 'ROLE_MPHARM',
  MPT: 'ROLE_MPT',
  OTHER_VISA_COUNSELOR: 'ROLE_OTHER_VISA',
  GENERAL_USER: 'ROLE_USER',
} as const;

/**
 * Lead categories. An admin gives each staff member one or more of these roles, and they only see
 * leads of those categories. The server applies the same rule (LeadAccessScope).
 */
export const LEAD_CATEGORIES = [
  { type: 'WORK_VISA', role: USER_ROLES.WORK_VISA_COUNSELOR, label: 'Work Visa' },
  { type: 'STUDY_VISA', role: USER_ROLES.STUDY_VISA_COUNSELOR, label: 'USA Visa' },
  { type: 'LLB_ADMISSION', role: USER_ROLES.LLB, label: 'LLB' },
  { type: 'MBA_ADMISSION', role: USER_ROLES.MBA, label: 'MBA' },
  { type: 'MPHARM_ADMISSION', role: USER_ROLES.MPHARM, label: 'M.Pharm' },
  { type: 'MPT_ADMISSION', role: USER_ROLES.MPT, label: 'MPT' },
  { type: 'DOMESTIC_COLLEGE_ADMISSION', role: USER_ROLES.DOMESTIC_COLLEGE_ADMISSION, label: 'Other college' },
] as const;

export type LeadCategory = (typeof LEAD_CATEGORIES)[number];

export const PLATFORMS: Record<string, { label: string; color: string; bg?: string; text?: string; border?: string }> = {
  IG: { label: 'Instagram', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]', bg: 'bg-black/[0.04]', text: 'text-[#1c1c1e]', border: 'border-black/[0.06]' },
  FB: { label: 'Facebook', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]', bg: 'bg-black/[0.04]', text: 'text-[#1c1c1e]', border: 'border-black/[0.06]' },
  WHATSAPP: { label: 'WhatsApp', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]', bg: 'bg-black/[0.04]', text: 'text-[#1c1c1e]', border: 'border-black/[0.06]' },
  OTHER: { label: 'Other', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]', bg: 'bg-black/[0.04]', text: 'text-[#1c1c1e]', border: 'border-black/[0.06]' },
};

// Backward-compatible alias
export const PLATFORM_CONFIG = PLATFORMS;

export const LEAD_STATUSES: Record<string, { label: string; color: string }> = {
  CREATED: { label: 'New Lead', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  CONTACTED: { label: 'Contacted', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  QUALIFIED: { label: 'Qualified', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  COUNSELLING_COMPLETED: { label: 'Counselling Completed', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  PROPOSAL_SENT: { label: 'Documents Received', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  NEGOTIATION: { label: 'Application Started', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  CONVERTED: { label: 'Admission Confirmed', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  WON: { label: 'Visa Success', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  LOST: { label: 'Lost', color: 'bg-black/[0.04] text-[#8e8e93] border-black/[0.06]' },
};

export const CANONICAL_LEAD_STATUSES = [
  { value: 'CREATED', label: 'New Lead', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'CONTACTED', label: 'Contacted', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'QUALIFIED', label: 'Qualified', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'COUNSELLING_COMPLETED', label: 'Counselling Completed', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'PROPOSAL_SENT', label: 'Documents Received', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'NEGOTIATION', label: 'Application Started', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'CONVERTED', label: 'Admission Confirmed', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'WON', label: 'Visa Success', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'LOST', label: 'Lost', color: 'bg-black/[0.04] text-[#8e8e93] border-black/[0.06]' },
] as const;

export const LEAD_STATUS_LIST = Object.entries(LEAD_STATUSES).map(([value, conf]) => ({
  value,
  ...conf,
}));

export const AGE_BRACKETS = [
  '18 - 25 years',
  '26 - 35 years',
  '36 - 45 years',
  '45+ years',
] as const;

export const EDUCATION_QUALIFICATIONS = [
  '10th / 12th',
  'Diploma',
  'Bachelor Degree',
  'Master Degree / Post Graduate',
  'Any Degree',
] as const;

export function isStudyVisaType(vt?: string | null): boolean {
  if (!vt) return false;
  const upper = vt.toUpperCase();
  return upper === 'STUDY_VISA' || upper.includes('STUDY') || upper.includes('STUDENT');
}

export function isWorkVisaType(vt?: string | null): boolean {
  if (!vt) return false;
  const upper = vt.toUpperCase();
  return upper === 'WORK_VISA' || upper.includes('WORK') || upper.includes('EMPLOY');
}

export function isDomesticAdmissionType(vt?: string | null): boolean {
  if (!vt) return false;
  const upper = vt.toUpperCase();
  return upper.includes('DOMESTIC') || upper.includes('COLLEGE') || upper.includes('ADMISSION');
}

export function isLlbType(vt?: string | null): boolean {
  return !!vt && vt.toUpperCase().includes('LLB');
}

export function isMbaType(vt?: string | null): boolean {
  return !!vt && vt.toUpperCase().includes('MBA');
}

export function isMpharmType(vt?: string | null): boolean {
  return !!vt && vt.toUpperCase().includes('MPHARM');
}

export function isMptType(vt?: string | null): boolean {
  return !!vt && vt.toUpperCase().includes('MPT');
}

/** Name shown for a stored visa type. STUDY_VISA is the USA visa desk. */
export function visaTypeLabel(vt?: string | null): string {
  if (isWorkVisaType(vt)) return 'Work Visa';
  if (isStudyVisaType(vt)) return 'USA Visa';
  if (isLlbType(vt)) return 'LLB';
  if (isMbaType(vt)) return 'MBA';
  if (isMpharmType(vt)) return 'M.Pharm';
  if (isMptType(vt)) return 'MPT';
  if (isDomesticAdmissionType(vt)) return 'Other college';
  return 'Other';
}

/** The one category a stored visa type belongs to; undefined when the lead has none. */
export function categoryOf(vt?: string | null): LeadCategory | undefined {
  const label = visaTypeLabel(vt);
  return LEAD_CATEGORIES.find((c) => c.label === label);
}

export function isOtherVisaType(vt?: string | null): boolean {
  if (!vt) return false;
  return !isStudyVisaType(vt) && !isWorkVisaType(vt) && !isDomesticAdmissionType(vt);
}

export const PREDEFINED_DOCUMENT_TYPE_GROUPS: Array<{ label: string; options: string[] }> = [
  {
    label: 'Identity & Travel Proof',
    options: [
      'Passport / ID',
      'Passport (Front & Back)',
      'Aadhaar Card',
      'PAN Card',
      'Driving License',
      'Voter ID',
      'Passport Size Photo',
      'Birth Certificate',
      'Marriage Certificate',
      'Police Clearance Certificate (PCC)',
      'Medical Fitness Certificate',
    ],
  },
  {
    label: 'Education & Academic',
    options: [
      '10th / SSLC Marksheet',
      '12th / HSC Marksheet',
      'Diploma Certificate',
      'Bachelor Degree Certificate',
      'Master Degree Certificate',
      'Consolidated Marksheet / Transcripts',
      'Provisional Degree Certificate',
      'Bonafide / Transfer Certificate (TC)',
      'IELTS / PTE / TOEFL Scorecard',
      'Statement of Purpose (SOP)',
      'Letter of Recommendation (LOR)',
      'University Offer Letter',
    ],
  },
  {
    label: 'Work & Employment',
    options: [
      'Resume / CV',
      'Work Experience Certificate',
      'Relieving Letter',
      'Offer / Appointment Letter',
      'Salary Slips (3-6 Months)',
      'Employment Contract',
      'Trade / Skill Certificate',
    ],
  },
  {
    label: 'Financial & Visa Support',
    options: [
      'Bank Statement',
      'Education Loan Sanction Letter',
      'Income Tax Return (ITR)',
      'Sponsorship Affidavit',
      'Visa Copy / Approval',
      'Flight Ticket / Travel Insurance',
      'Payment Receipt',
    ],
  },
];

export const PREDEFINED_DOCUMENT_TYPES: string[] = PREDEFINED_DOCUMENT_TYPE_GROUPS.flatMap((g) => g.options);
