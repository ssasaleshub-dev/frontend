import React, { useEffect, useRef, useState } from 'react';
import type { SuggestChoice } from '../../utils/leadFilterFields';

const MOST = 50;

/** A text box that suggests what the leads really have. Any other text can be typed as well. */
const SuggestInput: React.FC<{
  label: string;
  value: string;
  choices: SuggestChoice[];
  className: string;
  onChange: (text: string) => void;
}> = ({ label, value, choices, className, onChange }) => {
  const [open, setOpen] = useState(false);
  // Right after the box is pressed everything is offered, also when a text is already in it
  const [all, setAll] = useState(true);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement | null>(null);

  // The panel around it scrolls, so the list could open below its edge
  useEffect(() => {
    if (open) box.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  const typed = all ? '' : value.trim().toLowerCase();
  const list = open ? choices.filter((c) => c.text.toLowerCase().includes(typed)).slice(0, MOST) : [];
  // The same number of leads that picking it will show
  const leadsWith = (text: string) => choices.reduce((n, c) => (c.text.toLowerCase().includes(text.toLowerCase()) ? n + c.count : n), 0);

  const pick = (text: string) => {
    onChange(text);
    setOpen(false);
  };
  const show = () => {
    setAll(true);
    setActive(-1);
    setOpen(true);
  };

  return (
    <div className="relative">
      <input
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls="suggest-choices"
        autoComplete="off"
        value={value}
        onFocus={(e) => {
          show();
          e.target.select();
        }}
        onClick={() => !open && show()}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          onChange(e.target.value);
          setAll(false);
          setActive(-1);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const next = Math.max(0, Math.min(list.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1)));
            setActive(next);
            document.getElementById(`suggest-${next}`)?.scrollIntoView({ block: 'nearest' });
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (list[active]) pick(list[active].text);
            else setOpen(false);
          } else if (e.key === 'Escape') {
            e.stopPropagation();
            setOpen(false);
          }
        }}
        className={className}
      />
      {open && (
        <div
          ref={box}
          id="suggest-choices"
          role="listbox"
          // Keeps the box focused, so a press on a choice is not taken as leaving the box
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {list.map((c, i) => (
            <button
              key={c.text}
              id={`suggest-${i}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={i === active}
              title={c.text}
              onClick={() => pick(c.text)}
              className={`flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left text-[13px] text-slate-800 hover:bg-slate-100 ${i === active ? 'bg-slate-100' : ''}`}
            >
              <span className="min-w-0 flex-1 truncate">{c.text}</span>
              <span className="shrink-0 text-[12px] text-slate-500">{leadsWith(c.text)}</span>
            </button>
          ))}
          {list.length === 0 && <p className="px-3 py-2 text-[13px] text-slate-500">Nothing found</p>}
        </div>
      )}
    </div>
  );
};

export default SuggestInput;
