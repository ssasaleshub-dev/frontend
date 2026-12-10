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

export const API_BASE_URL: string = (() => {
  const browserBase = API_ENV_CONFIG.base;

  if (browserBase && browserBase !== '') return browserBase;

  if (Capacitor.isNativePlatform()) {
    // On physical mobile devices, always connect to the verified cloud backend
    // Safeguard against localhost on physical mobile hardware
    const target =
      APP_ENV === 'local' || APP_ENV === 'development'
        ? API_ENV_CONFIG.local
        : API_ENV_CONFIG.prod;
    if (target && !target.includes('localhost') && !target.includes('127.0.0.1')) {
      return target;
    }
    return API_ENV_CONFIG.prod || 'https://srv2054834.hstgr.cloud/prod/';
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
  WORK_VISA_COUNSELOR: 'ROLE_WORK_VISA',
  STUDY_VISA_COUNSELOR: 'ROLE_STUDY_VISA',
  DOMESTIC_COLLEGE_ADMISSION: 'ROLE_DOMESTIC_COLLEGE_ADMISSION',
  OTHER_VISA_COUNSELOR: 'ROLE_OTHER_VISA',
  GENERAL_USER: 'ROLE_USER',
} as const;

export const USER_ROLE_CONFIG = [
  { value: 'ROLE_ADMIN', label: 'Admin', desc: 'Super Administrator with global access across all departments and user management' },
  { value: 'ROLE_WORK_VISA', label: 'Work Visa Staff', desc: 'Handles international employment & work permit inquiries' },
  { value: 'ROLE_STUDY_VISA', label: 'Study Visa Staff', desc: 'Handles university admissions & study permits' },
  { value: 'ROLE_DOMESTIC_COLLEGE_ADMISSION', label: 'Domestic College Admission Staff', desc: 'Handles domestic college and university admissions' },
] as const;

export const PLATFORMS: Record<string, { label: string; color: string; bg?: string; text?: string; border?: string }> = {
  IG: { label: 'Instagram', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]', bg: 'bg-black/[0.04]', text: 'text-[#1c1c1e]', border: 'border-black/[0.06]' },
  FB: { label: 'Facebook', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]', bg: 'bg-black/[0.04]', text: 'text-[#1c1c1e]', border: 'border-black/[0.06]' },
  WHATSAPP: { label: 'WhatsApp', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]', bg: 'bg-black/[0.04]', text: 'text-[#1c1c1e]', border: 'border-black/[0.06]' },
  OTHER: { label: 'Direct / Walk-in', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]', bg: 'bg-black/[0.04]', text: 'text-[#1c1c1e]', border: 'border-black/[0.06]' },
};

// Backward-compatible alias
export const PLATFORM_CONFIG = PLATFORMS;

export const LEAD_STATUSES: Record<string, { label: string; color: string }> = {
  CREATED: { label: 'New Lead', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  CONTACTED: { label: 'Contacted', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  QUALIFIED: { label: 'Qualified', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  PROPOSAL_SENT: { label: 'Docs Requested', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  NEGOTIATION: { label: 'In Process', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  CONVERTED: { label: 'Converted', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  WON: { label: 'Visa Approved / Enrolled', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  LOST: { label: 'Lost / Closed', color: 'bg-black/[0.04] text-[#8e8e93] border-black/[0.06]' },
};

export const CANONICAL_LEAD_STATUSES = [
  { value: 'CREATED', label: 'New Lead', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'CONTACTED', label: 'Contacted', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'QUALIFIED', label: 'Qualified', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'PROPOSAL_SENT', label: 'Docs Requested', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'NEGOTIATION', label: 'In Process', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'CONVERTED', label: 'Converted', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
  { value: 'WON', label: 'Visa Approved', color: 'bg-black/[0.04] text-[#1c1c1e] border-black/[0.06]' },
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

export function isOtherVisaType(vt?: string | null): boolean {
  if (!vt) return false;
  return !isStudyVisaType(vt) && !isWorkVisaType(vt) && !isDomesticAdmissionType(vt);
}

/**
 * Filter leads based on the logged-in counselor's role:
 * - Admin: sees all leads across all visa types
 * - ROLE_WORK_VISA: sees WORK_VISA leads or leads assigned to them
 * - ROLE_STUDY_VISA: sees STUDY_VISA leads or leads assigned to them
 * - ROLE_DOMESTIC_COLLEGE_ADMISSION: sees Domestic College Admission leads or leads assigned to them
 * - ROLE_OTHER_VISA: sees 3rd category / OTHER_VISA leads or leads assigned to them
 */
export function filterLeadsByUserRole(leads: any[] = [], currentUser: any = null): any[] {
  if (!leads || !Array.isArray(leads)) return [];
  if (!currentUser) return leads;

  const authorities: string[] = currentUser.authorities || [];
  const userLogin = (currentUser.login || '').toLowerCase();

  // ROLE_ADMIN: Super Administrator can see all leads
  if (authorities.includes(USER_ROLES.ADMIN)) {
    return leads;
  }

  // ROLE_STUDY_VISA: Staff handling Study Visa leads
  if (authorities.includes(USER_ROLES.STUDY_VISA_COUNSELOR)) {
    return leads.filter((lead) => {
      const isStudy = isStudyVisaType(lead.visaType);
      const isAssigned = (lead.assignedTo || '').toLowerCase() === userLogin;
      return isStudy || isAssigned;
    });
  }

  // ROLE_WORK_VISA: Staff handling Work Visa leads
  if (authorities.includes(USER_ROLES.WORK_VISA_COUNSELOR)) {
    return leads.filter((lead) => {
      const isWork = isWorkVisaType(lead.visaType);
      const isAssigned = (lead.assignedTo || '').toLowerCase() === userLogin;
      return isWork || isAssigned;
    });
  }

  // ROLE_DOMESTIC_COLLEGE_ADMISSION: Staff handling domestic college admission leads
  if (authorities.includes(USER_ROLES.DOMESTIC_COLLEGE_ADMISSION)) {
    return leads.filter((lead) => {
      const isDomestic = isDomesticAdmissionType(lead.visaType);
      const isAssigned = (lead.assignedTo || '').toLowerCase() === userLogin;
      return isDomestic || isAssigned;
    });
  }

  // ROLE_OTHER_VISA: Staff handling 3rd category / Other Visa leads
  if (authorities.includes(USER_ROLES.OTHER_VISA_COUNSELOR)) {
    return leads.filter((lead) => {
      const isOther = isOtherVisaType(lead.visaType);
      const isAssigned = (lead.assignedTo || '').toLowerCase() === userLogin;
      return isOther || isAssigned;
    });
  }

  return leads.filter((lead) => (lead.assignedTo || '').toLowerCase() === userLogin);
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
