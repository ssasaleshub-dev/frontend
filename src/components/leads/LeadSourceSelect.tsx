import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { Lead } from '../../types';
import { LEAD_SOURCES, leadSourceOf, type LeadSource } from '../../utils/leadSource';

/** Where the lead came from: a plain list to pick from. */
const LeadSourceSelect: React.FC<{ lead: Lead; saving: boolean; onChange: (next: LeadSource) => void }> = ({ lead, saving, onChange }) => (
  <span className="relative block">
    <select aria-label="Source" className="owner-pick" value={leadSourceOf(lead)} disabled={saving} onChange={(e) => onChange(e.target.value as LeadSource)}>
      {LEAD_SOURCES.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
    <ChevronDown size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 opacity-60" />
  </span>
);

export default LeadSourceSelect;
