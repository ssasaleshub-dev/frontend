import { AlertTriangle, Mail, Phone, UserPlus } from 'lucide-react';
import type { useNewLead } from '../../hooks/useNewLead';
import type { Lead } from '../../types';
import { LEAD_SOURCES } from '../../utils/leadSource';
import { SALUTATIONS } from '../../utils/salutation';
import type { StaffPerson } from '../../utils/staffList';
import NewLeadExtraFields from './NewLeadExtraFields';

interface NewLeadFormProps {
  form: ReturnType<typeof useNewLead>;
  programs: readonly { type: string; label: string }[];
  /** Only an admin picks the responsible person */
  staff: StaffPerson[] | null;
  onOpenExisting: (lead: Lead) => void;
}

/** The form of a new lead: on the Leads page of the staff, and behind the Create button of the marketing team. */
export default function NewLeadForm({ form, programs, staff, onOpenExisting }: NewLeadFormProps) {
  const { newLeadForm, setNewLeadForm, newLeadExtra, setNewLeadExtra, duplicateCandidate, submitting, handleCreateLead } = form;

  return (
    <form onSubmit={handleCreateLead} className="space-y-4">
      {/* Salutation & Candidate Full Name */}
      <div className="flex gap-3">
      <div className="w-24 shrink-0 space-y-1.5">
        <label className="text-xs font-bold text-[#1c1c1e]">Salutation</label>
        <select
          aria-label="Salutation"
          value={newLeadForm.salutation}
          onChange={(e) => setNewLeadForm({ ...newLeadForm, salutation: e.target.value })}
          className="w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all cursor-pointer font-medium"
        >
          <option value="">Select</option>
          {SALUTATIONS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="flex-1 min-w-0 space-y-1.5">
        <label className="text-xs font-bold text-[#1c1c1e]">
          Candidate Full Name <span className="text-[#ff3b30]">*</span>
        </label>
        <input
          type="text"
          required
          placeholder="e.g. Premkanth"
          value={newLeadForm.customerName}
          onChange={(e) => setNewLeadForm({ ...newLeadForm, customerName: e.target.value })}
          className="w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all"
        />
      </div>
      </div>

      {/* Contact Fields Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Customer Email */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[#1c1c1e] flex items-center gap-1.5">
            <Mail size={13} className="text-[#007aff]" />
            <span>Customer Email</span>
          </label>
          <input
            type="email"
            placeholder="candidate@example.com"
            value={newLeadForm.email}
            onChange={(e) => setNewLeadForm({ ...newLeadForm, email: e.target.value })}
            className="w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all"
          />
        </div>

        {/* Phone Number */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[#1c1c1e] flex items-center gap-1.5">
            <Phone size={13} className="text-[#007aff]" />
            <span>Phone Number <span className="text-[#ff3b30]">*</span></span>
          </label>
          <input
            type="tel"
            required
            placeholder="+91 98765 43210"
            value={newLeadForm.phoneNumber}
            onChange={(e) => setNewLeadForm({ ...newLeadForm, phoneNumber: e.target.value })}
            className="w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all"
          />
        </div>
      </div>

      {/* Duplicate Candidate Warning Banner */}
      {duplicateCandidate && (
        <div className="p-3 bg-amber-500/[0.08] border border-amber-500/20 rounded-2xl flex items-start gap-2.5 text-xs text-amber-950 animate-in fade-in">
          <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-amber-950">
              Duplicate Candidate Detected
            </p>
            <p className="text-[11px] text-amber-800 mt-0.5">
              <strong>{duplicateCandidate.customerName || duplicateCandidate.fullName}</strong> ({duplicateCandidate.phoneNumber || duplicateCandidate.email}) is already in your CRM.
            </p>
            <button
              type="button"
              onClick={() => onOpenExisting(duplicateCandidate)}
              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-900 hover:text-amber-950 underline cursor-pointer"
            >
              <span>View Existing Candidate Record →</span>
            </button>
          </div>
        </div>
      )}

      {/* Visa Program & Source */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Visa Program */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[#1c1c1e]">
            Visa Program <span className="text-[#ff3b30]">*</span>
          </label>
          <select
            value={newLeadForm.visaType}
            onChange={(e) => setNewLeadForm({ ...newLeadForm, visaType: e.target.value })}
            className="w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all cursor-pointer font-medium"
          >
            {programs.map((c) => (
              <option key={c.type} value={c.type}>{c.label}</option>
            ))}
          </select>
        </div>

        {/* Where the lead came from */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[#1c1c1e]">
            Source <span className="text-[#ff3b30]">*</span>
          </label>
          <select
            required
            aria-label="Source"
            value={newLeadForm.source}
            onChange={(e) => setNewLeadForm({ ...newLeadForm, source: e.target.value })}
            className="w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all cursor-pointer font-medium"
          >
            <option value="">Pick a source</option>
            {LEAD_SOURCES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      <NewLeadExtraFields
        value={newLeadExtra}
        staff={staff}
        onChange={(changed) => setNewLeadExtra((prev) => ({ ...prev, ...changed }))}
      />

      {/* Submit Button */}
      <div className="pt-2">
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 bg-[#007aff] hover:bg-[#0062cc] active:scale-[0.99] text-white font-semibold rounded-2xl text-xs shadow-xs hover:shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <UserPlus size={14} />
          <span>{submitting ? 'Creating Candidate...' : 'Create Candidate Lead'}</span>
        </button>
      </div>
    </form>
  );
}
