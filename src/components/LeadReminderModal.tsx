import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Check,
  Plus,
  User,
  Sparkles,
} from 'lucide-react';
import { BrandReminderIcon } from './icons/BrandIcons';
import TimePicker12Hour from './TimePicker12Hour';
import notificationApiService, {
  CalendarEventDTO,
} from '../services/api/notificationService';
import reminderNotificationService, {
  getRemainingTimeInfo,
  formatEventReadable,
} from '../services/reminderNotificationService';
import { format12HourTime, toLocalDateString } from '../utils/dateTimeUtils';
import { useAuth } from '../context/AuthContext';

interface LeadReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidateId: string | number;
  candidateName: string;
  /** Shown next to the name, for example "Lead No 1001" */
  candidateNumber?: string;
  assignedStaff?: string;
  onReminderSaved?: () => void;
}

export default function LeadReminderModal({
  isOpen,
  onClose,
  candidateId,
  candidateName,
  candidateNumber,
  assignedStaff,
  onReminderSaved,
}: LeadReminderModalProps) {
  const { user: currentUser } = useAuth();
  // Existing candidate reminders
  const [reminders, setReminders] = useState<CalendarEventDTO[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'NEW' | 'LIST'>('NEW');

  // New Reminder form state
  const [title, setTitle] = useState('');
  const [eventDate, setEventDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1); // tomorrow by default
    return toLocalDateString(d);
  });
  const [eventTime, setEventTime] = useState('10:00');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Fetch reminders for this specific candidate
  const loadCandidateReminders = async () => {
    if (!candidateId) return;
    setLoading(true);
    try {
      // 1. Fetch from backend API
      const serverEvents = await notificationApiService.getEventsForCandidate(candidateId);
      if (Array.isArray(serverEvents)) {
        setReminders(serverEvents);
      } else {
        // Fallback to local cache filtered by candidateId
        const cached = reminderNotificationService.getCachedEvents();
        const filtered = cached.filter((e) => String(e.candidateId) === String(candidateId));
        setReminders(filtered);
      }
    } catch {
      const cached = reminderNotificationService.getCachedEvents();
      const filtered = cached.filter((e) => String(e.candidateId) === String(candidateId));
      setReminders(filtered);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadCandidateReminders();
      setFeedback(null);
      setTitle(`Follow-up with ${candidateName}`);
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      setEventDate(toLocalDateString(tomorrow));
      setEventTime('10:00');
      setActiveTab('NEW');
    }
  }, [isOpen, candidateId, candidateName]);

  if (!isOpen) return null;

  // Save new reminder
  const handleSaveReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !eventDate) {
      setFeedback({ type: 'error', message: 'Please enter a reminder title and scheduled date.' });
      return;
    }
    if (getRemainingTimeInfo(eventDate, eventTime)?.isPast) {
      setFeedback({ type: 'error', message: 'That time has already passed. Pick a later time.' });
      return;
    }

    setIsSubmitting(true);
    setFeedback(null);

    try {
      const newEventData: Omit<CalendarEventDTO, 'id' | 'createdAt' | 'updatedAt' | 'notificationSent'> = {
        userId: assignedStaff || currentUser?.login || 'admin',
        title: title.trim(),
        eventDate,
        eventTime,
        eventType: 'FOLLOWUP',
        priority: 'MEDIUM',
        candidateId,
        candidateName,
        isCompleted: false,
        remindBeforeMinutes: 0,
      };

      // Save via persistent service (dispatches both to PostgreSQL & optimistic local cache)
      await reminderNotificationService.saveEvent(newEventData);

      setFeedback({
        type: 'success',
        message: 'Reminder scheduled successfully. Push & in-app notifications will alert you when due.',
      });

      // Clear the title so a second tap cannot create the same reminder twice
      setTitle('');

      // Reload reminders and notify parent
      await loadCandidateReminders();
      if (onReminderSaved) {
        onReminderSaved();
      }

      // Reset form
      setTimeout(() => {
        setActiveTab('LIST');
      }, 1000);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Failed to schedule reminder. Please try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleComplete = async (reminderId: string) => {
    try {
      await reminderNotificationService.toggleEventComplete(reminderId);
      await loadCandidateReminders();
      if (onReminderSaved) onReminderSaved();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Could not update the reminder.' });
    }
  };

  const handleDeleteReminder = async (reminderId: string) => {
    try {
      await reminderNotificationService.deleteEvent(reminderId);
      await loadCandidateReminders();
      if (onReminderSaved) onReminderSaved();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Could not delete the reminder.' });
    }
  };

  const pendingCount = reminders.filter((r) => !r.isCompleted).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full sm:max-w-lg max-h-[88vh] rounded-t-xl sm:rounded-lg shadow-lg border-t sm:border border-slate-200 flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Candidate Reminders {pendingCount > 0 ? `(${pendingCount})` : ''}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {[candidateName, candidateNumber].filter(Boolean).join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Clean Underline Tabs */}
        <div className="px-4 border-b border-slate-200 flex items-center gap-5 bg-white shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('NEW')}
            className={`py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              activeTab === 'NEW'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Set Reminder
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('LIST')}
            className={`py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              activeTab === 'LIST'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Reminders ({reminders.length})
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {/* Feedback Banner */}
          {feedback && (
            <div
              className={`p-2.5 rounded-md text-xs font-medium flex items-center gap-2 border ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-red-50 text-red-700 border-red-200'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 size={14} className="shrink-0" />
              ) : (
                <AlertCircle size={14} className="shrink-0" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          {activeTab === 'NEW' ? (
            <form id="lead-reminder-form" onSubmit={handleSaveReminder} className="space-y-3.5">
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">Remind me to</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Call about visa documents"
                  className="w-full h-11 px-3 bg-white border border-slate-300 focus:border-blue-500 focus:outline-none rounded-lg text-base sm:text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">Date</label>
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { label: 'Today', offset: 0 },
                    { label: 'Tomorrow', offset: 1 },
                  ].map((opt) => {
                    const day = new Date();
                    day.setDate(day.getDate() + opt.offset);
                    const value = toLocalDateString(day);
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setEventDate(value)}
                        className={`h-11 px-4 rounded-lg text-sm font-medium border cursor-pointer ${
                          eventDate === value
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                  <input
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="flex-1 min-w-[150px] h-11 px-3 bg-white border border-slate-300 focus:border-blue-500 focus:outline-none rounded-lg text-base sm:text-sm text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">Time</label>
                <TimePicker12Hour
                  value={eventTime}
                  onChange={(t) => setEventTime(t)}
                  className="bg-white border-slate-300 px-3 py-2.5 text-sm rounded-lg"
                />
              </div>

              {(() => {
                const liveRem = getRemainingTimeInfo(eventDate, eventTime);
                if (!liveRem) return null;
                return (
                  <p className={`text-xs ${liveRem.isPast ? 'text-amber-700' : 'text-slate-500'}`}>{liveRem.text}</p>
                );
              })()}
            </form>
          ) : (
            /* Reminders List View */
            <div className="space-y-2.5">
              {loading ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Loading reminders...
                </div>
              ) : reminders.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-xs font-medium text-slate-700">No Reminders Set</p>
                  <p className="text-[11px] text-slate-500">
                    Schedule follow-up calls or document checks for {candidateName}.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('NEW')}
                    className="px-3 py-1.5 bg-blue-600 text-white rounded-md text-xs font-medium cursor-pointer"
                  >
                    + Set Reminder
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                  {reminders.map((r) => (
                    <div key={r.id} className="p-3 flex items-start justify-between gap-3 bg-white">
                      <button
                        type="button"
                        onClick={() => handleToggleComplete(r.id)}
                        className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center cursor-pointer shrink-0 ${
                          r.isCompleted
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 hover:border-blue-500'
                        }`}
                        title={r.isCompleted ? 'Mark incomplete' : 'Mark completed'}
                      >
                        {r.isCompleted && <Check size={11} strokeWidth={3} />}
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className={`text-xs font-medium truncate ${r.isCompleted ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                            {r.title}
                          </p>
                          {(r.priority === 'HIGH' || r.priority === 'URGENT') && (
                            <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-red-50 text-red-700 border border-red-200">
                              {r.priority}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500 flex-wrap">
                          <span>{r.eventDate}</span>
                          {r.eventTime && <span>· {format12HourTime(r.eventTime)}</span>}
                          {r.isCompleted && <span className="text-emerald-600 font-medium">· Completed</span>}
                        </div>
                        {r.description && (
                          <p className="text-[11px] text-slate-600 mt-1">{r.description}</p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteReminder(r.id)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                        title="Delete reminder"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500">
            {pendingCount} pending
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            {activeTab === 'NEW' && (
              <button
                type="submit"
                form="lead-reminder-form"
                disabled={isSubmitting || !title.trim() || !!getRemainingTimeInfo(eventDate, eventTime)?.isPast}
                className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Saving...' : 'Set Reminder'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

