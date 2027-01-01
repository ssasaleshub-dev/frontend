import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Plus,
  Clock,
  CheckCircle2,
  Circle,
  Check,
  Sparkles,
  PhoneCall,
  FileCheck,
  GraduationCap,
  CreditCard,
  Trash2,
  AlertCircle,
  Phone,
  Flag,
  X,
  Filter,
  Bell,
  User,
} from 'lucide-react';
import reminderNotificationService, {
  CalendarEvent,
  EventType,
  EventPriority,
  getRemainingTimeInfo,
  formatEventReadable,
} from '../services/reminderNotificationService';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { format12HourTime, IST_TIMEZONE, toLocalDateString } from '../utils/dateTimeUtils';
import PickerDialog from '../components/PickerDialog';
import ReminderForm from '../components/ReminderForm';
import CreateLead from '../components/leads/CreateLead';
import LeadViewTabs from '../components/leads/LeadViewTabs';
import { isMarketing } from '../utils/rbac';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatEventDateBadge(dateStr: string): string {
  if (!dateStr) return '';
  const today = toLocalDateString();
  if (dateStr === today) return 'Today';

  const d = new Date();
  d.setDate(d.getDate() - 1);
  const yesterday = toLocalDateString(d);
  if (dateStr === yesterday) return 'Yesterday';

  const t = new Date();
  t.setDate(t.getDate() + 1);
  const tomorrow = toLocalDateString(t);
  if (dateStr === tomorrow) return 'Tomorrow';

  const [y, m, day] = dateStr.split('-').map(Number);
  const eventDate = new Date(y, m - 1, day);
  return eventDate.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

interface AppleAgendaItemProps {
  evt: CalendarEvent;
  showDateBadge?: boolean;
  onToggleComplete: (id: string, e?: any) => void;
  onDelete: (id: string, e?: any) => void;
}

function AppleAgendaItem({ evt, showDateBadge, onToggleComplete, onDelete }: AppleAgendaItemProps) {
  const remaining = evt.isCompleted ? null : getRemainingTimeInfo(evt.eventDate, evt.eventTime);
  return (
    <div className={`flex items-start gap-3 rounded-[12px] border border-slate-200 bg-slate-50 px-3 py-2.5 ${evt.isCompleted ? 'opacity-70' : ''}`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleComplete(evt.id, e);
        }}
        className={`mt-px grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border cursor-pointer ${
          evt.isCompleted ? 'border-[#34c759] bg-[#34c759] text-white' : 'border-slate-300 bg-white hover:border-[#007aff]'
        }`}
        title={evt.isCompleted ? 'Mark incomplete' : 'Mark completed'}
        aria-label={evt.isCompleted ? 'Mark incomplete' : 'Mark completed'}
      >
        {evt.isCompleted && <Check size={12} strokeWidth={3} />}
      </button>

      <div className="min-w-0 flex-1">
        <p className={`break-words text-[14px] font-semibold leading-[20px] ${evt.isCompleted ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
          {evt.title}
          {(evt.priority === 'HIGH' || evt.priority === 'URGENT') && (
            <span className="ml-2 text-[12px] font-semibold text-red-600">{evt.priority === 'HIGH' ? 'High' : 'Urgent'}</span>
          )}
        </p>
        {evt.description && <p className="mt-0.5 line-clamp-2 break-words text-[12px] leading-[17px] text-slate-500">{evt.description}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] leading-[17px] text-slate-500">
          {showDateBadge && <span className="flex items-center gap-1"><Calendar size={12} />{formatEventDateBadge(evt.eventDate)}</span>}
          {evt.eventTime && <span className="flex items-center gap-1"><Clock size={12} />{format12HourTime(evt.eventTime)}</span>}
          {remaining && (remaining.isPast ? <span>Past</span> : <span className="font-semibold text-[#007aff]">{remaining.text}</span>)}
          {evt.candidateName && <span className="flex min-w-0 items-center gap-1 text-slate-900"><User size={12} className="shrink-0 text-slate-500" /><span className="min-w-0 break-words">{evt.candidateName}</span></span>}
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDelete(evt.id, e);
        }}
        className="grid h-7 w-7 shrink-0 place-items-center rounded-[8px] text-slate-400 hover:bg-slate-100 hover:text-red-600 cursor-pointer"
        title="Delete reminder"
        aria-label="Delete reminder"
      >
        <Trash2 size={14} />
      </button>
    </div>
  );
}

/** The reminders of a day inside its box: one with its time below, or two in a line each and how many more there are */
function DayReminders({ events }: { events: CalendarEvent[] }) {
  const single = events.length === 1;
  return (
    <span className="hidden min-w-0 flex-col gap-1 md:flex">
      {events.slice(0, 2).map((evt) => (
        <span
          key={evt.id}
          title={evt.title}
          className={`min-w-0 rounded-[7px] border border-slate-200 bg-slate-50 px-1.5 text-[12px] leading-[16px] text-slate-900 ${single ? 'block py-1' : 'flex justify-between gap-2 py-px'} ${evt.isCompleted ? 'opacity-70' : ''}`}
        >
          <span className={`block truncate font-semibold ${evt.isCompleted ? 'line-through' : ''}`}>{evt.title}</span>
          {evt.eventTime && <span className={`shrink-0 text-slate-500 ${single ? 'block' : 'hidden min-[1600px]:block'}`}>{format12HourTime(evt.eventTime)}</span>}
        </span>
      ))}
      {events.length > 2 && <span className="px-2 text-[11px] font-semibold leading-[13px] text-slate-500">+{events.length - 2} more</span>}
    </span>
  );
}

export default function CalendarPage() {
  const { user } = useAuth();
  const marketing = isMarketing(user);
  const { showConfirm, showAlert } = useAlert();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [selectedDateStr, setSelectedDateStr] = useState<string>(
    toLocalDateString()
  );
  const [selectedFilter, setSelectedFilter] = useState<'ALL' | 'REMINDER' | 'CALL' | 'HOLIDAY'>('ALL');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    eventDate: toLocalDateString(),
    eventTime: '10:00',
    eventType: 'REMINDER' as EventType,
    priority: 'MEDIUM' as EventPriority,
    candidateName: '',
    remindBeforeMinutes: 0,
  });

  // Apple iOS Confirmation Modal State
  const [successReminder, setSuccessReminder] = useState<{
    title: string;
    eventDate: string;
    eventTime: string;
    remainingText: string;
    isPast: boolean;
    remindBeforeMinutes: number;
    eventType: EventType;
  } | null>(null);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const loadEvents = async () => {
    const list = await reminderNotificationService.fetchEvents({ month: month + 1, year });
    setEvents(list);
  };

  useEffect(() => {
    loadEvents();
    const handleUpdate = () => {
      setEvents(reminderNotificationService.getCachedEvents());
    };
    window.addEventListener('ssa_events_updated', handleUpdate);
    return () => window.removeEventListener('ssa_events_updated', handleUpdate);
  }, [year, month]);

  // Calendar Math & Days Generation (Apple HIG 7-column Matrix)
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayIndex = new Date(year, month, 1).getDay(); // 0: Sunday

  const prevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const nextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const goToToday = () => {
    const today = new Date();
    setCurrentDate(today);
    setSelectedDateStr(toLocalDateString(today));
    setHistoryTab('ALL');
  };

  const handleSelectDate = (dateStr: string, targetYear?: number, targetMonth?: number) => {
    setSelectedDateStr(dateStr);
    if (targetYear !== undefined && targetMonth !== undefined && (targetYear !== year || targetMonth !== month)) {
      setCurrentDate(new Date(targetYear, targetMonth, 1));
    }
    setHistoryTab('SELECTED');
  };

  // Apple HIG Date Grid: Leading days, current month days, and trailing days
  const allCalendarDays = useMemo(() => {
    const prevMonthDaysCount = new Date(year, month, 0).getDate();
    const prevMonthYear = month === 0 ? year - 1 : year;
    const prevMonthMonth = month === 0 ? 11 : month - 1;

    // Days from previous month
    const prevDays = Array.from({ length: firstDayIndex }).map((_, i) => {
      const dayNum = prevMonthDaysCount - firstDayIndex + 1 + i;
      const dateStr = `${prevMonthYear}-${String(prevMonthMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      return {
        dayNum,
        dateStr,
        isCurrentMonth: false,
        targetYear: prevMonthYear,
        targetMonth: prevMonthMonth,
      };
    });

    // Days from current month
    const currentDays = Array.from({ length: daysInMonth }).map((_, i) => {
      const dayNum = i + 1;
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      return {
        dayNum,
        dateStr,
        isCurrentMonth: true,
        targetYear: year,
        targetMonth: month,
      };
    });

    // Trailing days from next month to complete standard Apple grid
    const totalSlots = firstDayIndex + daysInMonth <= 35 ? 35 : 42;
    const trailingCount = totalSlots - (firstDayIndex + daysInMonth);
    const nextMonthYear = month === 11 ? year + 1 : year;
    const nextMonthMonth = month === 11 ? 0 : month + 1;

    const nextDays = Array.from({ length: trailingCount }).map((_, i) => {
      const dayNum = i + 1;
      const dateStr = `${nextMonthYear}-${String(nextMonthMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      return {
        dayNum,
        dateStr,
        isCurrentMonth: false,
        targetYear: nextMonthYear,
        targetMonth: nextMonthMonth,
      };
    });

    return [...prevDays, ...currentDays, ...nextDays];
  }, [year, month, daysInMonth, firstDayIndex]);


  // Map of events keyed by date, each day in the order of time
  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    events.forEach((evt) => {
      if (!map[evt.eventDate]) map[evt.eventDate] = [];
      map[evt.eventDate].push(evt);
    });
    Object.values(map).forEach((list) => list.sort((a, b) => (a.eventTime || '').localeCompare(b.eventTime || '')));
    return map;
  }, [events]);

  // Events on selected date
  const selectedDateEvents = useMemo(() => {
    return eventsByDate[selectedDateStr] || [];
  }, [eventsByDate, selectedDateStr]);

  const [historyTab, setHistoryTab] = useState<'ALL' | 'TODAY' | 'SELECTED' | 'COMPLETED'>('ALL');

  // User configured reminders history (sorted with most recent dates first, and chronological within each date)
  const allUserReminders = useMemo(() => {
    return [...events].sort((a, b) => {
      const dateA = a.eventDate || '';
      const dateB = b.eventDate || '';
      if (dateA !== dateB) {
        return dateB.localeCompare(dateA);
      }
      return (a.eventTime || '').localeCompare(b.eventTime || '');
    });
  }, [events]);

  const completedEvents = useMemo(() => {
    return allUserReminders.filter((e) => e.isCompleted);
  }, [allUserReminders]);

  const selectedDateShort = useMemo(() => {
    if (!selectedDateStr) return 'Selected';
    const today = toLocalDateString();
    if (selectedDateStr === today) return 'Selected';
    const [y, m, d] = selectedDateStr.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
    });
  }, [selectedDateStr]);

  const todayStr = toLocalDateString();

  const todayEvents = useMemo(() => {
    return eventsByDate[todayStr] || [];
  }, [eventsByDate, todayStr]);

  const displayEvents = useMemo(() => {
    if (historyTab === 'TODAY') {
      return todayEvents;
    }
    if (historyTab === 'SELECTED') {
      return selectedDateEvents;
    }
    if (historyTab === 'COMPLETED') {
      return completedEvents;
    }
    return allUserReminders;
  }, [historyTab, todayEvents, selectedDateEvents, completedEvents, allUserReminders]);

  const selectedDateDisplay = useMemo(() => {
    if (!selectedDateStr) return '';
    const [y, m, d] = selectedDateStr.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }, [selectedDateStr]);

  // Open modal for a specific date
  const handleOpenModal = (dateStr?: string) => {
    let d = dateStr || selectedDateStr;
    const now = new Date();
    const defaultHour = String((now.getHours() + 1) % 24).padStart(2, '0');
    if (now.getHours() === 23 && d === toLocalDateString(now)) {
      const next = new Date(now);
      next.setDate(next.getDate() + 1);
      d = toLocalDateString(next);
    }
    setFormData({
      title: '',
      description: '',
      eventDate: d,
      eventTime: `${defaultHour}:00`,
      eventType: 'REMINDER',
      priority: 'MEDIUM',
      candidateName: '',
      remindBeforeMinutes: 0,
    });
    setSaveError(null);
    setShowMoreDetails(false);
    setIsModalOpen(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim()) return;
    if (getRemainingTimeInfo(formData.eventDate, formData.eventTime)?.isPast) {
      setSaveError('That time has already passed. Pick a later time.');
      return;
    }

    setIsSubmitting(true);
    setSaveError(null);

    try {
      const remainingInfo = getRemainingTimeInfo(formData.eventDate, formData.eventTime);

      const saved = await reminderNotificationService.saveEvent({
        userId: user?.login || 'admin',
        title: formData.title.trim(),
        description: formData.description.trim(),
        eventDate: formData.eventDate,
        eventTime: formData.eventTime,
        eventType: formData.eventType,
        priority: formData.priority,
        candidateName: formData.candidateName.trim() || undefined,
        isCompleted: false,
        remindBeforeMinutes: Number(formData.remindBeforeMinutes),
      });

      setIsModalOpen(false);

      // Present Apple iOS-style Confirmation Modal with dynamic countdown
      setSuccessReminder({
        title: formData.title.trim(),
        eventDate: formData.eventDate,
        eventTime: formData.eventTime,
        remainingText: remainingInfo?.text || 'Scheduled',
        isPast: !!remainingInfo?.isPast,
        remindBeforeMinutes: Number(formData.remindBeforeMinutes),
        eventType: formData.eventType,
      });
    } catch (err: any) {
      console.error('[CalendarPage] Failed to save reminder:', err);
      setSaveError(err?.message || 'Failed to save reminder. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteEvent = async (id: string, e?: any) => {
    e?.stopPropagation?.();
    const confirmed = await showConfirm({
      title: 'Delete Reminder',
      message: 'Are you sure you want to delete this reminder?',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      isDestructive: true,
    });
    if (confirmed) {
      try {
        await reminderNotificationService.deleteEvent(id);
      } catch (err: any) {
        showAlert({ title: 'Not deleted', message: err?.message || 'Please try again.' });
      }
    }
  };

  const handleToggleComplete = async (id: string, e?: any) => {
    e?.stopPropagation?.();
    try {
      await reminderNotificationService.toggleEventComplete(id);
    } catch (err: any) {
      showAlert({ title: 'Not updated', message: err?.message || 'Please try again.' });
    }
  };

  const newReminder = (
    <button
      type="button"
      onClick={() => handleOpenModal()}
      className="flex h-[34px] shrink-0 items-center gap-1.5 rounded-[10px] bg-[#007aff] px-3.5 text-[13px] font-semibold text-white hover:bg-[#0062cc] cursor-pointer"
    >
      <Plus size={16} />
      New Reminder
    </button>
  );
  const arrowButton = 'grid h-[34px] w-[34px] place-items-center rounded-[10px] text-slate-600 hover:bg-slate-100 cursor-pointer';
  const tabs = [
    { value: 'ALL', label: 'All', count: events.length },
    { value: 'TODAY', label: 'Today', count: todayEvents.length },
    { value: 'SELECTED', label: selectedDateShort, count: selectedDateEvents.length },
    { value: 'COMPLETED', label: 'Done', count: completedEvents.length },
  ] as const;

  // "Set Reminder" in the list: for the chosen day (not one that has passed), or when there is nothing to show
  const canSetHere = historyTab === 'SELECTED' ? selectedDateStr >= todayStr : historyTab !== 'COMPLETED' && displayEvents.length === 0;

  // The month, and the reminders beside it (below it on a phone).
  // On a wide screen it is exactly as high as the window (50px is the header) and the reminders scroll by themselves
  return (
    <div className="calendar-page flex min-h-screen flex-col font-sf-display lg:grid lg:h-[calc(100vh-50px)] lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_clamp(330px,26%,400px)]">
      <section className={`flex min-h-0 flex-col pb-4 md:pb-5 md:pt-5 px-4 pt-[14px] lg:overflow-y-auto ${marketing ? 'md:px-5' : 'md:px-6'}`}>
        {/* On phones the bottom bar leads to the board and the list, and new leads are added there */}
        {marketing && (
          <div className="mb-4 hidden space-y-3 md:block">
            <CreateLead />
            <LeadViewTabs />
          </div>
        )}
        <div className="mb-3 flex items-center justify-between md:hidden">
          <h1 className="text-[24px] font-bold leading-[30px] text-slate-900">Calendar</h1>
          {newReminder}
        </div>

        <div className="flex items-center gap-1 pb-4">
          <h2 className="mr-auto text-[20px] font-bold leading-[30px] text-slate-900 md:mr-3 md:text-[24px]">
            {MONTH_NAMES[month]} <span className="font-normal text-slate-500">{year}</span>
          </h2>
          <button
            type="button"
            onClick={goToToday}
            className="mr-1 h-[34px] rounded-[10px] border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
          >
            Today
          </button>
          <button type="button" onClick={prevMonth} title="Previous Month" aria-label="Previous Month" className={arrowButton}>
            <ChevronLeft size={18} strokeWidth={2.5} />
          </button>
          <button type="button" onClick={nextMonth} title="Next Month" aria-label="Next Month" className={arrowButton}>
            <ChevronRight size={18} strokeWidth={2.5} />
          </button>
          <div className="ml-auto hidden md:block">{newReminder}</div>
        </div>

        <div className="calendar-weekdays grid grid-cols-7 pb-1.5 text-center text-[12px] font-semibold text-slate-500 md:gap-2 md:pb-2 md:text-[13px]">
          {WEEKDAYS.map((day) => <div key={day}>{day}</div>)}
        </div>

        <div className="grid flex-1 auto-rows-fr grid-cols-7 md:gap-2">
          {allCalendarDays.map((day) => {
            const isToday = day.dateStr === todayStr;
            const isSelected = day.dateStr === selectedDateStr;
            const dayEvents = eventsByDate[day.dateStr] || [];
            return (
              <button
                key={day.dateStr}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelectDate(day.dateStr, day.targetYear, day.targetMonth)}
                className={`calendar-day flex min-w-0 flex-col items-center gap-1 py-1 focus:outline-none md:min-h-[94px] md:items-stretch md:p-1.5 md:text-left cursor-pointer ${day.isCurrentMonth ? '' : 'md:opacity-60'}`}
              >
                <span
                  className={`grid h-[36px] w-[36px] shrink-0 place-items-center rounded-full text-[15px] md:h-[28px] md:w-[28px] md:text-[14px] ${
                    isSelected
                      ? 'glass-accent font-semibold'
                      : isToday
                      ? 'font-bold text-[#007aff]'
                      : day.isCurrentMonth
                      ? 'font-semibold text-slate-900'
                      : 'text-slate-400'
                  }`}
                >
                  {day.dayNum}
                </span>
                <span className="flex h-1.5 gap-1 md:hidden">
                  {dayEvents.slice(0, 3).map((evt) => (
                    <span
                      key={evt.id}
                      className={`h-1.5 w-1.5 rounded-full ${
                        evt.isCompleted
                          ? 'bg-slate-300'
                          : evt.priority === 'HIGH' || evt.priority === 'URGENT'
                          ? 'bg-[#ff3b30]'
                          : evt.eventType === 'CALL'
                          ? 'bg-[#34c759]'
                          : 'bg-[#007aff]'
                      }`}
                    />
                  ))}
                </span>
                <DayReminders events={dayEvents} />
              </button>
            );
          })}
        </div>
      </section>

      <section className="flex min-h-0 flex-1 flex-col border-t border-slate-200 bg-white pb-24 pt-5 md:pb-0 lg:border-l lg:border-t-0">
        <h2 className="px-4 text-[18px] font-bold leading-[30px] text-slate-900 md:px-5">
          {historyTab === 'SELECTED' ? selectedDateDisplay : 'Reminders'}
        </h2>
        <div className="mx-4 mb-3 mt-3 flex shrink-0 rounded-[10px] bg-slate-100 p-1 md:mx-5">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              aria-pressed={historyTab === tab.value}
              onClick={() => setHistoryTab(tab.value)}
              className={`h-[28px] flex-auto whitespace-nowrap rounded-[7px] px-1.5 text-[12px] cursor-pointer ${
                historyTab === tab.value ? 'bg-white font-semibold text-slate-900 shadow-sm' : 'font-medium text-slate-500 hover:text-slate-900'
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 space-y-2 px-4 pb-6 md:px-5 lg:overflow-y-auto">
          {displayEvents.length === 0 ? (
            <p className={`text-center text-[14px] text-slate-500 ${canSetHere ? 'pb-2 pt-16' : 'py-16'}`}>{historyTab === 'COMPLETED' ? 'No completed reminders.' : 'No reminders.'}</p>
          ) : (
            displayEvents.map((evt) => (
              <AppleAgendaItem
                key={evt.id}
                evt={evt}
                showDateBadge={historyTab !== 'SELECTED'}
                onToggleComplete={handleToggleComplete}
                onDelete={handleDeleteEvent}
              />
            ))
          )}
          {canSetHere && (
            <button
              type="button"
              onClick={() => handleOpenModal(historyTab === 'SELECTED' ? selectedDateStr : todayStr)}
              className="mx-auto flex h-[34px] items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-[13px] font-semibold text-[#007aff] hover:bg-slate-100 cursor-pointer"
            >
              <Plus size={16} />
              Set Reminder
            </button>
          )}
        </div>
      </section>

      {/* New reminder, in the style of the calendar and the clock */}
      {isModalOpen && (
        <PickerDialog form title="New Reminder" onClose={() => setIsModalOpen(false)}>
          <ReminderForm
            title={formData.title}
            date={formData.eventDate}
            time={formData.eventTime}
            onTitleChange={(title) => setFormData((prev) => ({ ...prev, title }))}
            onDateChange={(eventDate) => setFormData((prev) => ({ ...prev, eventDate }))}
            onTimeChange={(eventTime) => setFormData((prev) => ({ ...prev, eventTime }))}
            remaining={getRemainingTimeInfo(formData.eventDate, formData.eventTime)}
            saving={isSubmitting}
            onSubmit={handleSaveEvent}
          >
            {saveError && (
              <div className="p-2.5 rounded-md bg-red-50 text-red-700 border border-red-200 text-xs flex items-center gap-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>{saveError}</span>
              </div>
            )}
          </ReminderForm>
        </PickerDialog>
      )}

      {/* Confirmation Modal */}
      {successReminder && (
        <div
          className="ios-modal-backdrop animate-in fade-in duration-200 z-[70]"
          onClick={() => setSuccessReminder(null)}
        >
          <div
            className="ios-material-thick rounded-3xl shadow-2xl border border-black/[0.08] max-w-[340px] w-full p-6 text-center animate-in zoom-in-95 duration-200 relative overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSuccessReminder(null)}
              className="absolute top-4 right-4 w-7 h-7 rounded-full bg-black/[0.04] hover:bg-black/[0.08] flex items-center justify-center text-[#86868b] hover:text-[#1d1d1f] transition-colors"
              title="Close"
            >
              <X size={13} strokeWidth={2.5} />
            </button>

            <div className="mx-auto w-12 h-12 rounded-full bg-[#0071e3]/10 text-[#0071e3] flex items-center justify-center mb-3">
              <CheckCircle2 size={24} strokeWidth={2.2} />
            </div>

            <h3 className="text-base font-semibold text-[#1d1d1f] tracking-tight">
              Reminder Scheduled
            </h3>
            <p className="text-xs text-[#86868b] mt-1 font-normal line-clamp-2 px-1">
              {successReminder.title}
            </p>

            <div className="mt-4 p-3.5 rounded-2xl bg-black/[0.03] border border-black/[0.04]">
              <div className="text-xs font-semibold text-[#1d1d1f]">
                {formatEventReadable(successReminder.eventDate, successReminder.eventTime)}
              </div>
              <div className="text-xs font-semibold text-[#0071e3] mt-1 flex items-center justify-center gap-1.5">
                <Clock size={13} strokeWidth={2.2} />
                <span>{successReminder.remainingText}</span>
              </div>
            </div>

            <div className="mt-5">
              <button
                type="button"
                onClick={() => setSuccessReminder(null)}
                className="w-full py-2.5 px-4 rounded-xl bg-[#0071e3] hover:bg-[#0062cc] text-white text-xs font-semibold shadow-xs transition-all active:scale-98 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
