import React from 'react';
import { format12HourTime, formatIndianDate, toISTDateKey } from '../utils/dateTimeUtils';
import DateField from './DateField';
import TimePicker12Hour from './TimePicker12Hour';

const DAY_MS = 24 * 60 * 60 * 1000;
const LABEL = 'block text-[12px] font-semibold text-[#1d1d1f] mb-1.5';
const BOX =
  'h-11 px-3 bg-[#f5f5f7] border border-black/[0.06] rounded-[12px] text-base sm:text-[13px] font-medium text-[#1d1d1f] focus:outline-none focus:ring-2 focus:ring-[#0071e3]/20';

interface ReminderFormProps {
  title: string;
  /** yyyy-mm-dd */
  date: string;
  /** 24-hour hh:mm */
  time: string;
  onTitleChange: (title: string) => void;
  onDateChange: (date: string) => void;
  onTimeChange: (time: string) => void;
  /** How long until the reminder */
  remaining: { text: string; isPast: boolean } | null;
  saving: boolean;
  onSubmit: (e: React.FormEvent) => void;
  /** An error to show above the button */
  children?: React.ReactNode;
}

/** What, which day and what time: the form of both reminder popups, in the style of the calendar and the clock. */
const ReminderForm: React.FC<ReminderFormProps> = ({
  title,
  date,
  time,
  onTitleChange,
  onDateChange,
  onTimeChange,
  remaining,
  saving,
  onSubmit,
  children,
}) => {
  const now = Date.now();
  const days = [
    { label: 'Today', key: toISTDateKey(now) },
    { label: 'Tomorrow', key: toISTDateKey(now + DAY_MS) },
  ];
  const when = [formatIndianDate(date), format12HourTime(time)].filter(Boolean).join(', ');

  return (
    <form onSubmit={onSubmit} className="w-full space-y-3.5">
      <label className="block">
        <span className={LABEL}>Remind me to</span>
        <input
          type="text"
          required
          autoFocus
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="e.g. Call about visa documents"
          className={`w-full ${BOX}`}
        />
      </label>

      <div>
        <span className={LABEL}>Date</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {days.map((d) => (
            <button
              key={d.label}
              type="button"
              aria-pressed={date === d.key}
              onClick={() => onDateChange(d.key)}
              className={`h-11 px-3.5 rounded-[12px] text-[12px] font-semibold transition-colors cursor-pointer ${
                date === d.key ? 'bg-[#0071e3] text-white' : 'bg-black/[0.04] hover:bg-black/[0.08] text-[#1d1d1f]'
              }`}
            >
              {d.label}
            </button>
          ))}
          <DateField aria-label="Date" required value={date} onChange={onDateChange} className={`flex-1 min-w-[140px] ${BOX}`} />
        </div>
      </div>

      <div>
        <span className={LABEL}>Time</span>
        <TimePicker12Hour value={time} onChange={onTimeChange} className="reminder-time h-11" />
      </div>

      {remaining && <p className={`text-[11px] ${remaining.isPast ? 'text-amber-700' : 'text-[#8e8e93]'}`}>{remaining.text}</p>}
      {children}

      <button
        type="submit"
        disabled={saving || !title.trim() || !!remaining?.isPast}
        className="w-full py-2.5 rounded-full bg-[#0071e3] hover:bg-[#0077ED] text-white text-[12px] font-semibold shadow-xs transition-all active:scale-98 cursor-pointer disabled:opacity-50 disabled:cursor-default"
      >
        {saving ? 'Saving…' : `Set Reminder • ${when}`}
      </button>
    </form>
  );
};

export default ReminderForm;
