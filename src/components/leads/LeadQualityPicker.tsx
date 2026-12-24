import React from 'react';
import { LEAD_QUALITIES, type LeadQuality } from '../../utils/leadQuality';

/** Hot / Warm / Cold buttons. Pressing the chosen one again takes the mark off. */
const LeadQualityPicker: React.FC<{
  value: LeadQuality | null;
  onChange: (next: LeadQuality | null) => void;
  disabled?: boolean;
}> = ({ value, onChange, disabled }) => (
  <div className="lead-quality" role="group" aria-label="Lead quality">
    <span>Lead quality</span>
    {LEAD_QUALITIES.map((q) => (
      <button
        key={q}
        type="button"
        disabled={disabled}
        aria-pressed={value === q}
        data-quality={q}
        onClick={() => onChange(value === q ? null : q)}
      >
        {q}
      </button>
    ))}
  </div>
);

export default LeadQualityPicker;
