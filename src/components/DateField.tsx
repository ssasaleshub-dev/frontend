import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatIndianDate, toISTDateKey } from '../utils/dateTimeUtils';
import PickerDialog from './PickerDialog';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

/** yyyy-mm-dd; days and months outside their range roll over. */
const dateKey = (year: number, month: number, day: number): string => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);

const shiftDays = (key: string, days: number): string => {
  const [y, m, d] = key.split('-').map(Number);
  return dateKey(y, m - 1, d + days);
};

// Phones open their own calendar as soon as an editable date field is touched
const isTouch = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;

interface CalendarProps {
  value: string;
  min?: string;
  max?: string;
  required?: boolean;
  onChange: (value: string) => void;
  onClose: () => void;
}

const Calendar: React.FC<CalendarProps> = ({ value, min, max, required, onChange, onClose }) => {
  const today = toISTDateKey(new Date());
  const [mode, setMode] = useState<'day' | 'month'>('day');
  const [shown, setShown] = useState(() => {
    const [y, m] = (value || today).split('-').map(Number);
    return { year: y, month: m - 1 };
  });

  const allowed = (key: string) => (!min || key >= min) && (!max || key <= max);
  const move = (months: number) =>
    setShown(({ year, month }) => {
      const next = year * 12 + month + months;
      return { year: Math.floor(next / 12), month: next % 12 };
    });
  const pick = (key: string) => {
    const [y, m] = key.split('-').map(Number);
    setShown({ year: y, month: m - 1 });
    onChange(key);
  };

  const blanks = new Date(Date.UTC(shown.year, shown.month, 1)).getUTCDay();
  const days = new Date(Date.UTC(shown.year, shown.month + 1, 0)).getUTCDate();
  const step = mode === 'day' ? 1 : 12;
  const quick = [
    { label: 'Today', key: today },
    { label: 'Tomorrow', key: shiftDays(today, 1) },
    { label: '+7 days', key: shiftDays(today, 7) },
  ];
  const arrow = 'w-8 h-8 rounded-full bg-black/[0.05] hover:bg-black/[0.1] flex items-center justify-center text-[#1d1d1f] cursor-pointer';
  const small = 'py-1 text-[11px] font-medium rounded-[8px] transition-colors';

  return (
    <PickerDialog title="Date Picker" doneLabel={value ? `Done • ${formatIndianDate(value)}` : 'Done'} onClose={onClose}>
      <div className="flex items-center justify-between w-full bg-[#f5f5f7] rounded-[16px] p-2 mb-2 border border-black/[0.04]">
        <button type="button" className={arrow} onClick={() => move(-step)} aria-label={mode === 'day' ? 'Previous month' : 'Previous year'}>
          <ChevronLeft size={16} />
        </button>
        <span className="text-[16px] font-bold text-[#1d1d1f]" aria-live="polite">
          {mode === 'day' ? `${MONTHS[shown.month]} ${shown.year}` : shown.year}
        </span>
        <button type="button" className={arrow} onClick={() => move(step)} aria-label={mode === 'day' ? 'Next month' : 'Next year'}>
          <ChevronRight size={16} />
        </button>
      </div>

      <div className="flex items-center gap-1 mb-2 bg-[#f2f2f7] p-0.5 rounded-full text-[11px] font-medium text-[#8e8e93] w-full justify-center">
        {(['day', 'month'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`flex-1 py-1 rounded-full transition-all text-center cursor-pointer ${
              mode === m ? 'bg-white text-[#0071e3] font-bold shadow-xs' : 'hover:text-[#1d1d1f]'
            }`}
          >
            {m === 'day' ? 'Pick Day' : 'Pick Month'}
          </button>
        ))}
      </div>

      {/* Same height for every month, so the box does not jump */}
      <div className="w-full h-[222px]">
        {mode === 'day' ? (
          <div className="grid grid-cols-7 gap-y-0.5 justify-items-center">
            {WEEKDAYS.map((d) => (
              <span key={d} className="h-6 flex items-center text-[11px] font-semibold text-[#8e8e93]">
                {d}
              </span>
            ))}
            {Array.from({ length: blanks }, (_, i) => (
              <span key={`blank-${i}`} />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const key = dateKey(shown.year, shown.month, i + 1);
              const selected = key === value;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={!allowed(key)}
                  aria-pressed={selected}
                  aria-label={formatIndianDate(key)}
                  onClick={() => pick(key)}
                  className={`w-[31px] h-[31px] rounded-full text-[12px] font-semibold cursor-pointer disabled:opacity-30 disabled:cursor-default ${
                    selected ? 'bg-[#0071e3] text-white' : key === today ? 'text-[#0071e3] bg-black/[0.05]' : 'text-[#1d1d1f] hover:bg-black/[0.08]'
                  }`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2 pt-1">
            {MONTHS.map((name, month) => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  setShown({ year: shown.year, month });
                  setMode('day');
                }}
                className={`h-11 rounded-[12px] text-[12px] font-semibold cursor-pointer ${
                  month === shown.month ? 'bg-[#0071e3] text-white' : 'bg-black/[0.04] hover:bg-black/[0.08] text-[#1d1d1f]'
                }`}
              >
                {name.slice(0, 3)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={`grid ${required ? 'grid-cols-3' : 'grid-cols-4'} gap-1.5 w-full mt-2.5 pt-2 border-t border-black/[0.05]`}>
        {quick.map((q) => (
          <button
            key={q.label}
            type="button"
            disabled={!allowed(q.key)}
            onClick={() => pick(q.key)}
            className={`${small} cursor-pointer disabled:opacity-30 disabled:cursor-default ${
              value === q.key ? 'bg-[#0071e3] text-white' : 'bg-black/[0.04] hover:bg-black/[0.08] text-[#1d1d1f]'
            }`}
          >
            {q.label}
          </button>
        ))}
        {!required && (
          <button
            type="button"
            disabled={!value}
            onClick={() => {
              onChange('');
              onClose();
            }}
            className={`${small} cursor-pointer disabled:opacity-30 disabled:cursor-default bg-black/[0.04] hover:bg-black/[0.08] text-[#1d1d1f]`}
          >
            Clear
          </button>
        )}
      </div>
    </PickerDialog>
  );
};

type DateFieldProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'min' | 'max'> & {
  /** yyyy-mm-dd, or empty */
  value: string;
  min?: string;
  max?: string;
  onChange: (value: string) => void;
};

/** A date box that opens our own calendar, in the style of the clock, instead of the browser's. Dates can still be typed. */
const DateField: React.FC<DateFieldProps> = ({ value, min, max, required, onChange, className = '', ...rest }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <input
        {...rest}
        type="date"
        value={value}
        min={min}
        max={max}
        required={required}
        readOnly={isTouch()}
        className={`date-field ${className}`}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => {
          e.preventDefault();
          setOpen(true);
        }}
        onKeyDown={(e) => {
          // The keys that open the browser's calendar
          if (e.key === ' ' || e.key === 'F4' || (e.altKey && e.key === 'ArrowDown')) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      />
      {open && <Calendar value={value} min={min} max={max} required={required} onChange={onChange} onClose={() => setOpen(false)} />}
    </>
  );
};

export default DateField;
