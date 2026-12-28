export interface User {
  id?: number | string;
  login: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  imageUrl?: string;
  activated?: boolean;
  langKey?: string;
  authorities?: string[];
  staffLogin?: string | null;    // Support staff only: the staff member they work under
  /** Only in the list of the Users page. appVersion is missing for apps from before 1.0.81, which do not tell it. */
  activity?: { lastActiveAt?: string | null; appSignedIn: boolean; appVersion?: string | null };
  createdBy?: string;
  createdDate?: string | null;
  lastModifiedBy?: string;
  lastModifiedDate?: string | null;
}

export interface LeadDetailedDTO {
  id: number | string;
  leadNumber?: number;           // Shown to people, starts at 1001; not the database id
  externalId?: string;
  createdTime?: string;          // ISO Date
  isOrganic?: boolean;
  platform?: 'IG' | 'FB' | 'WHATSAPP' | string;
  salutation?: string | null;    // Mr, Mrs, Ms or Dr, see utils/salutation.ts
  address?: string | null;
  district?: string | null;      // One of utils/tamilNadu.ts
  source?: string | null;        // How the lead reached the office, see utils/leadSource.ts
  status?: 'CREATED' | 'CONTACTED' | 'QUALIFIED' | 'CONVERTED' | 'PROPOSAL_SENT' | 'NEGOTIATION' | 'WON' | 'LOST' | string;
  leadQuality?: 'Hot' | 'Warm' | 'Cold' | null; // Chosen by staff, never worked out by the app
  notes?: string;

  // Candidate Details
  customerName?: string;         // e.g. "Praveen Selvaraj"
  phoneNumber?: string;          // e.g. "+916385888585"
  email?: string;                // e.g. "praveenselvaraj@gmail.com"
  city?: string;                 // e.g. "Rasipuram", "Namakkal"

  // Visa & Candidate Survey Details
  visaType?: 'WORK_VISA' | 'STUDY_VISA' | 'OTHER_VISA' | string;
  age?: string;                  // e.g. "18 - 35 years"
  educationalQualification?: string; // e.g. "10th / 12th / Diploma / Any Degree"
  studentPercentage?: string;    // e.g. "75%", "8.2 CGPA", "RNR", "60-70% / 6.0-7.0 CGPA"
  cgpa?: string;                 // Alias for academic percentage / CGPA
  areYouInterested?: string;     // e.g. "yes" / "no"
  areYouWorking?: string;        // e.g. "yes" / "no"
  leadConfirm?: string;          // e.g. "Confirmed" / "Pending"
  assignedTo?: string;           // Counselor login / name
  supportStaff?: string | null;  // Login of the support staff the lead was given to

  // Financial & Payment Profile
  budgetRange?: string;          // e.g. "₹1,50,000", "$5,000"
  clientBudget?: string;         // Alias for client budget
  paymentStatus?: 'UNPAID' | 'PARTIAL' | 'PAID' | string; // "UNPAID" | "PARTIAL" | "PAID"
  paymentDetails?: string;       // e.g. "₹25,000 advance received via UPI"

  // Marketing Attribution
  campaignName?: string;         // e.g. "Work visa General"
  adSetName?: string;
  adName?: string;
  leadFormName?: string;
  [key: string]: any;
}

export type Lead = LeadDetailedDTO;

export interface LeadAnalytics {
  totalLeads?: number;
  totalCustomers?: number;
  totalCampaigns?: number;
  totalAds?: number;
  workVisaCount?: number;
  studyVisaCount?: number;
  otherVisaCount?: number;
  leadsByStatus?: Record<string, number>;
  leadsByPlatform?: Record<string, number>;
  leadsByVisaType?: Record<string, number>;
  leadsByEducation?: Record<string, number>;
  leadsByAge?: Record<string, number>;
  leadsByLocation?: Record<string, number>;
  [key: string]: any;
}

export interface Customer {
  id: number | string;
  fullName?: string;
  phoneNumber?: string;
  rawPhoneNumber?: string;
  location?: string;
  city?: string;
  email?: string;
  createdAt?: string;
}

export interface ChatMessage {
  id?: number | string;
  content?: string;
  message?: string;
  channel?: string;
  userId?: number | string;
  userName?: string;
  userLogin?: string;
  userImageUrl?: string;
  recipientId?: number | string;
  recipientLogin?: string;
  recipientName?: string;
  isRead?: boolean;
  mediaUrl?: string;
  mediaType?: 'IMAGE' | 'VIDEO' | 'FILE' | string;
  fileName?: string;
  fileSize?: number;
  timestamp?: string;
  createdAt?: string;
}

export interface AuthContextType {
  token: string | null;
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (username: string, password: string, rememberMe?: boolean) => Promise<any>;
  logout: () => void;
  updateUserAvatar: (imageUrl: string) => Promise<void>;
  updateUserProfile?: (data: Partial<User>) => Promise<void>;
}

export interface LeadActivity {
  id: string | number;
  leadId: string | number;
  userName: string;
  userRole?: string;
  actionType: 'STATUS_CHANGE' | 'DATA_MODIFY' | 'REMARKS_ADDED' | 'OUTREACH' | 'ASSIGNMENT' | 'CREATED';
  title: string;
  description: string;
  fieldChanged?: string;
  oldValue?: string;
  newValue?: string;
  timestamp: string;
  createdAt?: string;
  metadata?: Record<string, any>;
}
