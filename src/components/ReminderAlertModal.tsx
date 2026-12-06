import React, { useEffect, useRef, useState } from 'react';
import { Bell, Calendar, ExternalLink, Volume2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  REMINDER_ALERT_EVENT,
  type ReminderAlertPayload,
} from '../services/reminderAlertService';
import {
  startReminderAlarmLoop,
  stopReminderAlarmLoop,
} from '../utils/reminderTone';
import { formatIndianDateTime, cleanNotificationTitle, cleanNotificationMessage } from '../utils/dateTimeUtils';
import { resolveNotificationTarget } from '../utils/notificationNavigation';
import { useAuth } from '../context/AuthContext';
import reminderNotificationService from '../services/reminderNotificationService';

export const ReminderAlertModal: React.FC = () => {
  const [queue, setQueue] = useState<ReminderAlertPayload[]>([]);
  const navigate = useNavigate();
  const { user } = useAuth();
  const hadUser = useRef(false);

  // Signing out silences the alarm and drops the previous person's reminders
  useEffect(() => {
    if (user) {
      hadUser.current = true;
    } else if (hadUser.current) {
      hadUser.current = false;
      setQueue([]);
      stopReminderAlarmLoop();
    }
  }, [user]);

  useEffect(() => {
    const onReminderOpen = (e: Event) => {
      const detail = (e as CustomEvent<ReminderAlertPayload>).detail;
      if (!detail || !detail.title) return;

      setQueue((prev) => {
        const key = detail.referenceId ? `${detail.referenceType || 'EVENT'}_${detail.referenceId}` : detail.id;
        const alreadyQueued = prev.some((item) => {
          const itemKey = item.referenceId ? `${item.referenceType || 'EVENT'}_${item.referenceId}` : item.id;
          return itemKey === key || item.id === detail.id;
        });
        if (alreadyQueued) return prev;
        return [...prev, detail];
      });
    };

    window.addEventListener(REMINDER_ALERT_EVENT, onReminderOpen);
    return () => {
      window.removeEventListener(REMINDER_ALERT_EVENT, onReminderOpen);
      stopReminderAlarmLoop();
    };
  }, []);

  const current = queue[0] || null;

  useEffect(() => {
    if (current) {
      startReminderAlarmLoop();
    } else {
      stopReminderAlarmLoop();
    }
  }, [current?.id]);

  if (!current) return null;

  const cleanTitle = cleanNotificationTitle(current.title) || 'Reminder Due';
  const cleanDesc = cleanNotificationMessage(current.description || '', cleanTitle);
  const target = resolveNotificationTarget({
    type: 'REMINDER',
    referenceId: current.referenceId,
    referenceType: current.referenceType,
    leadId: current.leadId,
    url: current.url,
    title: cleanTitle,
    message: cleanDesc,
  });

  const acknowledgeCurrent = (navigateToTarget: boolean) => {
    const activeItem = current;
    const nextLength = queue.length - 1;
    if (nextLength <= 0) {
      stopReminderAlarmLoop();
    }
    if (activeItem.id) {
      reminderNotificationService.markAsRead(activeItem.id).catch(() => {});
    }
    setQueue((prev) => prev.slice(1));

    if (navigateToTarget) {
      const destPath = target?.path || activeItem.url || '/calendar';
      navigate(destPath, {
        state: {
          fromNotification: true,
          searchName: target?.searchName || activeItem.candidateName,
        },
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-900/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-alert-modal-title"
    >
      <div className="bg-white w-full max-w-sm rounded-lg shadow-xl border border-slate-200 overflow-hidden animate-in zoom-in-95 fade-in duration-150">
        {/* Header */}
        <div className="px-4 py-3 bg-blue-50/70 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-md bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Bell size={15} className="animate-pulse" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-blue-900 uppercase tracking-wide">
                Reminder Alert
              </p>
              {current.scheduledFor && (
                <p className="text-[11px] text-slate-600 truncate">
                  {formatIndianDateTime(current.scheduledFor)}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => acknowledgeCurrent(false)}
            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
            aria-label="Stop sound and dismiss reminder"
            title="Dismiss"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-2.5">
          <h3
            id="reminder-alert-modal-title"
            className="text-sm font-semibold text-slate-900 leading-snug"
          >
            {cleanTitle}
          </h3>

          {(current.candidateName || cleanDesc) && (
            <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
              {cleanDesc || current.candidateName}
            </p>
          )}

          <div className="flex items-center gap-1.5 pt-1 text-[11px] font-medium text-blue-700">
            <Volume2 size={13} className="shrink-0 animate-pulse" />
            <span>Reminder tone — dismiss to stop</span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          {(target?.path || current.url) && (
            <button
              type="button"
              onClick={() => acknowledgeCurrent(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              {target?.path?.startsWith('/leads') ? <ExternalLink size={12} /> : <Calendar size={12} />}
              <span>{target?.path?.startsWith('/leads') ? 'Open Lead' : 'View Calendar'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => acknowledgeCurrent(false)}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer shadow-xs"
          >
            Stop &amp; Dismiss
          </button>
        </div>
      </div>
    </div>
  );
};

export default ReminderAlertModal;
