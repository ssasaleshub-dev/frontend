import React, { useState } from 'react';
import { districtsLike, OUTSIDE_TN, TN_DISTRICTS } from '../../utils/tamilNadu';

const ALL: string[] = [...TN_DISTRICTS, OUTSIDE_TN];

/** Districts for the typed text: names that start with it, then names that contain it, then districts of a town with that name. */
const matches = (typed: string): string[] => {
  const t = typed.trim().toLowerCase();
  if (!t) return ALL;
  const starts = ALL.filter((d) => d.toLowerCase().startsWith(t));
  const contains = t.length > 1 ? ALL.filter((d) => d.toLowerCase().includes(t)) : [];
  return [...new Set([...starts, ...contains, ...districtsLike(t)])];
};

/** Type a few letters and pick; only names from the list are kept. */
const DistrictField: React.FC<{ value: string; className: string; onChange: (district: string) => void }> = ({ value, className, onChange }) => {
  // null while nobody is typing: the box then shows the saved district
  const [typed, setTyped] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const list = typed === null ? [] : matches(typed === value ? '' : typed);

  const pick = (district: string) => {
    onChange(district);
    setTyped(null);
  };
  const leave = () => {
    if (typed === null) return;
    const text = typed.trim().toLowerCase();
    if (!text) onChange('');
    else {
      const exact = ALL.find((d) => d.toLowerCase() === text);
      const only = matches(typed);
      if (exact) onChange(exact);
      else if (only.length === 1) onChange(only[0]);
    }
    setTyped(null);
  };

  return (
    <div className="relative">
      <input
        type="text"
        role="combobox"
        aria-label="District"
        aria-expanded={typed !== null}
        aria-controls="district-choices"
        autoComplete="off"
        value={typed ?? value}
        onFocus={(e) => {
          setTyped(value);
          setActive(0);
          e.target.select();
        }}
        onBlur={leave}
        onChange={(e) => {
          setTyped(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (typed === null) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const next = Math.max(0, Math.min(list.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1)));
            setActive(next);
            document.getElementById(`district-${next}`)?.scrollIntoView({ block: 'nearest' });
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (list[active]) pick(list[active]);
          } else if (e.key === 'Escape') {
            e.stopPropagation();
            setTyped(null);
          }
        }}
        className={className}
      />
      {typed !== null && (
        <div
          id="district-choices"
          role="listbox"
          // Keeps the box focused, so a press on a name is not taken as leaving the box
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {list.map((d, i) => (
            <button
              key={d}
              id={`district-${i}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={i === active}
              onClick={() => pick(d)}
              className={`block w-full cursor-pointer px-3 py-2 text-left text-xs text-slate-800 hover:bg-slate-100 ${i === active ? 'bg-slate-100' : ''}`}
            >
              {d}
            </button>
          ))}
          {list.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">No district with this name</p>}
        </div>
      )}
    </div>
  );
};

export default DistrictField;
