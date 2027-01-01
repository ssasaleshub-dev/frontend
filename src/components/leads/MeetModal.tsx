import { useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import DateField from '../DateField';
import TimePicker12Hour from '../TimePicker12Hour';
import { useAlert } from '../../context/AlertContext';
import { useAuth } from '../../context/AuthContext';
import type { LeadEmail } from '../../hooks/useLeadRecords';
import integrationsService from '../../services/api/integrationsService';
import leadActivityService from '../../services/api/leadActivityService';
import type { Lead } from '../../types';
import { toLocalDateString } from '../../utils/dateTimeUtils';
import { leadNo } from '../../utils/leadNumber';

interface MeetModalProps {
  lead: Lead;
  /** The lead's id or token for the history */
  leadId: string | number;
  googleEmail: string;
  onClose: () => void;
  onWhatsApp: (text: string) => void;
  onEmailSent: (email: LeadEmail) => Promise<unknown>;
  /** After the history has its new lines */
  onDone?: () => void;
}

/** One hour from now, on the hour; after 11 PM it falls on the next day. */
const nextHour = () => {
  const now = new Date();
  now.setHours(now.getHours() + 1);
  return { date: toLocalDateString(now), time: `${String(now.getHours()).padStart(2, '0')}:00` };
};

/** Makes a Google Meet with the lead and sends the link; on the lead page of the staff and of the marketing team. Open it afresh each time. */
export default function MeetModal({ lead, leadId, googleEmail, onClose, onWhatsApp, onEmailSent, onDone }: MeetModalProps) {
  const { user } = useAuth();
  const currentUser = user as any;
  const { showAlert } = useAlert();
  const [meetTitle, setMeetTitle] = useState(`Follow-up with ${lead.customerName || lead.fullName || 'Candidate'}`);
  const [meetDate, setMeetDate] = useState(() => nextHour().date);
  const [meetTime, setMeetTime] = useState(() => nextHour().time);
  const [meetDuration, setMeetDuration] = useState(30);
  const [meetSendWhatsApp, setMeetSendWhatsApp] = useState(!!lead.phoneNumber);
  const [meetSendEmail, setMeetSendEmail] = useState(!!lead.email);
  const [meetCustomNotes, setMeetCustomNotes] = useState('');
  const [schedulingMeet, setSchedulingMeet] = useState(false);

  const getMeetRemainingTime = (dateStr: string, timeStr: string) => {
    if (!dateStr || !timeStr) return null;
    const target = new Date(`${dateStr}T${timeStr}`);
    if (isNaN(target.getTime())) return null;
    const diffMs = target.getTime() - Date.now();
    if (diffMs <= 0) return { isPast: true, text: 'Scheduled for earlier or past time' };
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    if (hours === 0) return { isPast: false, text: `${mins} min remaining` };
    return { isPast: false, text: `${hours} hour${hours > 1 ? 's' : ''} ${mins} min remaining` };
  };

  const handleConfirmAndSendMeet = async () => {
    if (meetDate && meetTime && new Date(`${meetDate}T${meetTime}`).getTime() <= Date.now()) {
      showAlert({ title: 'Meeting time', message: 'That time has already passed. Pick a later time.' });
      return;
    }
    setSchedulingMeet(true);
    try {
      const candidateName = lead.customerName || lead.fullName || 'Candidate';
      const startDate = meetDate && meetTime ? new Date(`${meetDate}T${meetTime}`) : new Date(Date.now() + 3600000);
      const endDate = new Date(startDate.getTime() + (meetDuration || 30) * 60000);

      const res = await integrationsService.createGoogleMeet(meetTitle || `Consultation - ${candidateName}`, {
        description: `Candidate consultation with ${candidateName}${lead.phoneNumber ? ` (${lead.phoneNumber})` : ''}${meetCustomNotes ? `\n\nNotes: ${meetCustomNotes}` : ''}`,
        startTime: startDate.toISOString(),
        endTime: endDate.toISOString(),
      });

      const meetUrl = res?.meetUrl || res?.url || res?.hangoutsLink;
      if (!meetUrl) throw new Error('No Google Meet link returned');

      try {
        await navigator.clipboard.writeText(meetUrl);
      } catch {
        // Ignore clipboard errors
      }

      const formattedDateStr = startDate.toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });

      const messageText = `Hi ${candidateName}, your Google Meet consultation with SSA SalesHub has been scheduled for ${formattedDateStr}.\n\n🔗 Meeting Link: ${meetUrl}\n\nPlease join 5 minutes prior to the scheduled time.\n- SSA SalesHub`;

      const dispatchChannels: string[] = [];
      const logs: Promise<unknown>[] = [];

      // 1. Dispatch via WhatsApp if selected
      if (meetSendWhatsApp && lead.phoneNumber) {
        onWhatsApp(messageText);
        dispatchChannels.push('WhatsApp');
      }

      // 2. Dispatch via Email if selected
      if (meetSendEmail && lead.email) {
        try {
          await integrationsService.sendTestEmail({
            to: lead.email.trim(),
            subject: `Google Meet Scheduled: ${meetTitle || `Consultation with SSA SalesHub`}`,
            body: messageText,
          });

          await onEmailSent({
            id: String(Date.now()),
            from: googleEmail || 'Connected Gmail',
            to: lead.email.trim(),
            subject: `Google Meet Scheduled: ${meetTitle || `Consultation with SSA SalesHub`}`,
            body: messageText,
            sentAt: new Date().toISOString(),
          });
          dispatchChannels.push('Email');

          logs.push(leadActivityService.logActivity(leadId, {
            userName: currentUser?.login || currentUser?.firstName || 'Counselor',
            userRole: currentUser?.authorities?.[0],
            actionType: 'OUTREACH',
            title: 'Google Meet Link Sent via Email',
            description: `Sent Google Meet link to ${lead.email}: ${meetUrl}`,
            metadata: { meetUrl, scheduledAt: startDate.toISOString(), email: lead.email },
          }));
        } catch (emailErr) {
          console.error('Failed to send meet link via email:', emailErr);
        }
      }

      // Log general schedule event
      logs.push(leadActivityService.logActivity(leadId, {
        userName: currentUser?.login || currentUser?.firstName || 'Counselor',
        userRole: currentUser?.authorities?.[0],
        actionType: 'OUTREACH',
        title: 'Google Meet Consultation Scheduled',
        description: `Scheduled consultation for ${formattedDateStr} (${meetDuration} mins). Link: ${meetUrl}`,
        metadata: { meetUrl, scheduledAt: startDate.toISOString(), durationMinutes: meetDuration },
      }));

      onClose();
      if (onDone) void Promise.all(logs).then(onDone);

      const channelsMsg = dispatchChannels.length > 0 ? ` and dispatched via ${dispatchChannels.join(' & ')}` : '';
      showAlert({
        title: 'Google Meet Scheduled',
        message: `Meeting created for ${formattedDateStr}${channelsMsg}!\n\nLink copied to clipboard:\n${meetUrl}`,
      });
    } catch (err: any) {
      if (err?.response?.status === 412) {
        try {
          await integrationsService.connectGoogle();
          return;
        } catch {
          // Fall through
        }
      }
      showAlert({
        title: 'Google Meet',
        message: err?.response?.data?.error || err?.response?.data?.message || err?.message || 'Failed to create Google Meet link.',
      });
    } finally {
      setSchedulingMeet(false);
    }
  };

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
              Schedule Google Meet
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {lead.customerName || lead.fullName || 'Candidate'} · {leadNo(lead)}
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {/* Quick Presets */}
          <div>
            <span className="block text-[11px] font-medium text-slate-500 mb-1.5">
              Quick Presets
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[
                {
                  label: 'Follow-up Call',
                  title: `Follow-up call with ${lead.customerName || lead.fullName || 'Candidate'}`,
                  duration: 30,
                },
                {
                  label: 'Doc Verification',
                  title: `Verify academic & visa docs for ${lead.customerName || lead.fullName || 'Candidate'}`,
                  duration: 30,
                },
                {
                  label: 'Counseling Session',
                  title: `Admission counseling session with ${lead.customerName || lead.fullName || 'Candidate'}`,
                  duration: 45,
                },
                {
                  label: 'Fee Confirmation',
                  title: `Confirm visa processing fee receipt for ${lead.customerName || lead.fullName || 'Candidate'}`,
                  duration: 30,
                },
              ].map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setMeetTitle(preset.title);
                    setMeetDuration(preset.duration);
                  }}
                  className="px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded text-[11px] font-medium cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Meeting Title <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={meetTitle}
              onChange={(e) => setMeetTitle(e.target.value)}
              required
              placeholder={`Consultation - ${lead.customerName || lead.fullName || 'Candidate'}`}
              className="w-full px-3 py-1.5 bg-white border border-slate-300 focus:border-blue-500 focus:outline-none rounded-md text-xs text-slate-900"
            />
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700">Date</label>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setMeetDate(toLocalDateString(new Date()))}
                    className="text-blue-600 hover:underline cursor-pointer"
                  >
                    Today
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      d.setDate(d.getDate() + 1);
                      setMeetDate(toLocalDateString(d));
                    }}
                    className="text-blue-600 hover:underline cursor-pointer"
                  >
                    Tomorrow
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      d.setDate(d.getDate() + 2);
                      setMeetDate(toLocalDateString(d));
                    }}
                    className="text-blue-600 hover:underline cursor-pointer"
                  >
                    +2d
                  </button>
                </div>
              </div>
              <DateField
                value={meetDate}
                onChange={setMeetDate}
                required
                className="w-full px-3 py-1.5 bg-white border border-slate-300 focus:border-blue-500 focus:outline-none rounded-md text-xs text-slate-900"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700">Time</label>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setMeetTime('10:00')}
                    className="text-blue-600 hover:underline cursor-pointer"
                  >
                    10 AM
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => setMeetTime('14:30')}
                    className="text-blue-600 hover:underline cursor-pointer"
                  >
                    2:30 PM
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => setMeetTime('17:00')}
                    className="text-blue-600 hover:underline cursor-pointer"
                  >
                    5 PM
                  </button>
                </div>
              </div>
              <TimePicker12Hour
                value={meetTime}
                onChange={setMeetTime}
                className="bg-white border-slate-300 px-3 py-1.5 text-xs rounded-md"
              />
            </div>
          </div>

          {(() => {
            const liveRem = getMeetRemainingTime(meetDate, meetTime);
            if (!liveRem) return null;
            return (
              <p className={`text-[11px] ${liveRem.isPast ? 'text-amber-700' : 'text-slate-500'}`}>
                {liveRem.text}
              </p>
            );
          })()}

          {/* Duration & Send Via */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Duration
              </label>
              <select
                value={meetDuration}
                onChange={(e) => setMeetDuration(Number(e.target.value))}
                className="w-full px-3 py-1.5 bg-white border border-slate-300 focus:border-blue-500 focus:outline-none rounded-md text-xs text-slate-800 cursor-pointer"
              >
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>60 minutes (1 hour)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Send Link Via
              </label>
              <div className="flex items-center gap-3 h-[30px]">
                <label className={`inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer ${!lead.phoneNumber ? 'opacity-40 cursor-not-allowed' : ''}`}>
                  <input
                    type="checkbox"
                    checked={meetSendWhatsApp}
                    disabled={!lead.phoneNumber}
                    onChange={(e) => setMeetSendWhatsApp(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>WhatsApp</span>
                </label>
                <label className={`inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer ${!lead.email ? 'opacity-40 cursor-not-allowed' : ''}`}>
                  <input
                    type="checkbox"
                    checked={meetSendEmail}
                    disabled={!lead.email}
                    onChange={(e) => setMeetSendEmail(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Email</span>
                </label>
              </div>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={meetCustomNotes}
              onChange={(e) => setMeetCustomNotes(e.target.value)}
              placeholder="Add meeting agenda or notes..."
              className="w-full px-3 py-1.5 bg-white border border-slate-300 focus:border-blue-500 focus:outline-none rounded-md text-xs text-slate-900 resize-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500 truncate">
            {meetSendWhatsApp && lead.phoneNumber
              ? `WhatsApp: ${lead.phoneNumber}`
              : meetSendEmail && lead.email
                ? `Email: ${lead.email}`
                : 'Manual'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={schedulingMeet || !meetTitle.trim() || (!meetSendWhatsApp && !meetSendEmail && !lead.phoneNumber && !lead.email)}
              onClick={handleConfirmAndSendMeet}
              className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              {schedulingMeet && <RefreshCw size={12} className="animate-spin" />}
              <span>{schedulingMeet ? 'Scheduling...' : 'Schedule & Send Link'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
