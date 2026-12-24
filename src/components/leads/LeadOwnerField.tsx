import React from 'react';
import { ChevronDown } from 'lucide-react';

/** Admin picks the owner from a list; staff only read it, so they get plain text. */
const LeadOwnerField: React.FC<{
  owner?: string | null;
  myLogin?: string;
  canChange: boolean;
  saving: boolean;
  staff: Array<{ login: string; name?: string }>;
  onChange: (login: string) => void;
}> = ({ owner, myLogin, canChange, saving, staff, onChange }) => {
  const current = owner || '';

  if (!canChange) {
    if (!current) return <span className="text-slate-500">Not assigned</span>;
    const mine = current.toLowerCase() === (myLogin || '').toLowerCase();
    return <span>{mine ? 'You' : staff.find((s) => s.login === current)?.name || current}</span>;
  }

  return (
    <div className="relative w-full">
      <select aria-label="Responsible person" className="w-full !pr-8" value={current} disabled={saving} onChange={(e) => onChange(e.target.value)}>
        <option value="">Not assigned</option>
        {current && !staff.some((s) => s.login === current) && <option value={current}>{current}</option>}
        {staff.map((s) => (
          <option key={s.login} value={s.login}>
            {s.name || s.login}
          </option>
        ))}
      </select>
      <ChevronDown size={15} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
    </div>
  );
};

export default LeadOwnerField;
