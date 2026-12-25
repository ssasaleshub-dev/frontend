import React from 'react';
import DateField from '../DateField';
import PersonPicker from './PersonPicker';
import AddressFields from './AddressFields';
import { AGE_BRACKETS, EDUCATION_QUALIFICATIONS } from '../../config/constants';
import { LEAD_QUALITIES } from '../../utils/leadQuality';
import type { StaffPerson } from '../../utils/staffList';

/** The optional details of a new lead: the same ones that the lead page shows. */
export const EMPTY_EXTRA = {
  address: '',
  district: '',
  city: '',
  leadQuality: '',
  assignedTo: '',
  educationalQualification: '',
  age: '',
  score: '',
  budgetRange: '',
  closingDate: '',
  paymentStatus: '',
  paymentDetails: '',
  notes: '',
};
export type NewLeadExtra = typeof EMPTY_EXTRA;

const BOX =
  'w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all';

const Field: React.FC<{ label: string; wide?: boolean; children: React.ReactNode }> = ({ label, wide, children }) => (
  <div className={`space-y-1.5 min-w-0 ${wide ? 'sm:col-span-2' : ''}`}>
    <span className="block text-xs font-bold text-[#1c1c1e]">{label}</span>
    {children}
  </div>
);

const NewLeadExtraFields: React.FC<{
  value: NewLeadExtra;
  /** Only an admin picks the responsible person */
  staff: StaffPerson[] | null;
  onChange: (changed: Partial<NewLeadExtra>) => void;
}> = ({ value, staff, onChange }) => {
  const text = (key: keyof NewLeadExtra, label: string) => (
    <Field label={label}>
      <input type="text" aria-label={label} value={value[key]} onChange={(e) => onChange({ [key]: e.target.value })} className={BOX} />
    </Field>
  );
  const pick = (key: keyof NewLeadExtra, label: string, options: readonly (string | [string, string])[]) => (
    <Field label={label}>
      <select aria-label={label} value={value[key]} onChange={(e) => onChange({ [key]: e.target.value })} className={`${BOX} cursor-pointer font-medium`}>
        <option value="">Not set</option>
        {options.map((o) => {
          const [saved, shown] = typeof o === 'string' ? [o, o] : o;
          return (
            <option key={saved} value={saved}>
              {shown}
            </option>
          );
        })}
      </select>
    </Field>
  );

  return (
    <>
    <AddressFields value={value} onChange={onChange} />
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {pick('leadQuality', 'Lead quality', LEAD_QUALITIES)}
      {staff && (
        <Field label="Responsible person">
          <PersonPicker
            label="Responsible person"
            staff={staff}
            value={value.assignedTo}
            noneLabel="Automatic, by visa program"
            onPick={(login) => onChange({ assignedTo: login })}
            className={`${BOX} flex items-center gap-2 cursor-pointer font-medium`}
          />
        </Field>
      )}
      {pick('educationalQualification', 'Education', EDUCATION_QUALIFICATIONS)}
      {pick('age', 'Age', AGE_BRACKETS)}
      {text('score', 'Percentage / CGPA')}
      {text('budgetRange', 'Client Budget')}
      <Field label="Target Closing Date">
        <DateField value={value.closingDate} onChange={(closingDate) => onChange({ closingDate })} className={`${BOX} cursor-pointer`} />
      </Field>
      {pick('paymentStatus', 'Payment Status', [
        ['UNPAID', 'Not Paid'],
        ['PARTIAL', 'Partially Paid'],
        ['PAID', 'Fully Paid'],
      ])}
      <Field label="Payment Details" wide>
        <input
          type="text"
          aria-label="Payment Details"
          value={value.paymentDetails}
          onChange={(e) => onChange({ paymentDetails: e.target.value })}
          className={BOX}
        />
      </Field>
      <Field label="Notes" wide>
        <textarea aria-label="Notes" rows={3} value={value.notes} onChange={(e) => onChange({ notes: e.target.value })} className={`${BOX} leading-relaxed`} />
      </Field>
    </div>
    </>
  );
};

export default NewLeadExtraFields;
