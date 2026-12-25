import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { Lead } from '../../types';
import { SALUTATIONS } from '../../utils/salutation';

/** Mr, Mrs, Ms or Dr, saved as soon as it is picked. */
const SalutationSelect: React.FC<{ lead: Lead; saving: boolean; onChange: (next: string) => void }> = ({ lead, saving, onChange }) => (
  <span className="relative block">
    <select aria-label="Salutation" className="owner-pick" value={lead.salutation || ''} disabled={saving} onChange={(e) => onChange(e.target.value)}>
      <option value="">Not set</option>
      {SALUTATIONS.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
    <ChevronDown size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 opacity-60" />
  </span>
);

export default SalutationSelect;
