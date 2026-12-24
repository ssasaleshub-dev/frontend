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
import notificationApiService, {
  CalendarEventDTO,
} from '../services/api/notificationService';
import reminderNotificationService, {
  getRemainingTimeInfo,
  formatEventReadable,
} from '../services/reminderNotificationService';
import { format12HourTime, toLocalDateString } from '../utils/dateTimeUtils';
import { useAuth } from '../context/AuthContext';
import PickerDialog from './PickerDialog';
import ReminderForm from './ReminderForm';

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
    <PickerDialog
      form
      title={`Candidate Reminders${pendingCount > 0 ? ` (${pendingCount})` : ''}`}
      subtitle={[candidateName, candidateNumber].filter(Boolean).join(' · ')}
      onClose={onClose}
    >
        <div className="flex items-center gap-1 mb-3.5 bg-[#f2f2f7] p-0.5 rounded-full text-[11px] font-medium text-[#8e8e93] w-full">
          {([['NEW', 'Set Reminder'], ['LIST', `Reminders (${reminders.length})`]] as const).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`flex-1 py-1.5 rounded-full transition-all text-center cursor-pointer ${
                activeTab === tab ? 'bg-white text-[#0071e3] font-bold shadow-xs' : 'hover:text-[#1d1d1f]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="w-full space-y-3.5">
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
            <ReminderForm
              title={title}
              date={eventDate}
              time={eventTime}
              onTitleChange={setTitle}
              onDateChange={setEventDate}
              onTimeChange={setEventTime}
              remaining={getRemainingTimeInfo(eventDate, eventTime)}
              saving={isSubmitting}
              onSubmit={handleSaveReminder}
            />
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
                    className="px-4 py-1.5 bg-blue-600 text-white rounded-full text-xs font-medium cursor-pointer"
                  >
                    + Set Reminder
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-[12px] overflow-hidden">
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
    </PickerDialog>
  );
}

