import React, { useState, useEffect, useCallback } from 'react';
import {
  PhoneOutgoing,
  PhoneIncoming,
  PhoneMissed,
  Mic,
  RefreshCw,
  Edit3,
} from 'lucide-react';
import CallRecordingPlayer from './CallRecordingPlayer';
import CallTextButton from './CallTextButton';
import { CallNote } from '../leads/LeadNotes';
import type { CallTexts } from '../../hooks/useCallTexts';
import { useAuth } from '../../context/AuthContext';
import { isAdmin } from '../../utils/rbac';
import callLogsService, {
  formatCallDuration,
  formatCallDirectionLabel,
  formatCallStatusLabel,
  type CallLogDTO,
  type CallStatus,
} from '../../services/api/callLogsService';
import { formatIndianDateTime } from '../../utils/dateTimeUtils';

interface LeadCallLogsTabProps {
  leadIdOrToken: string | number;
  onCountChange?: (count: number) => void;
  callText?: CallTexts;
  /** For a page without the Notes: the text stands right under its recording, only to read */
  showText?: boolean;
}

const DIRECTION_ICON_COLOR: Record<string, string> = {
  OUTGOING: 'text-blue-600',
  INCOMING: 'text-emerald-600',
  MISSED: 'text-red-600',
  UNKNOWN: 'text-slate-500',
};

const EDIT_STATUS_OPTIONS: Array<{ value: CallStatus; label: string }> = [
  { value: 'CONNECTED', label: 'Connected' },
  { value: 'NOT_ANSWERED', label: 'No answer' },
  { value: 'BUSY', label: 'Busy' },
  { value: 'SWITCHED_OFF', label: 'Switched off' },
  { value: 'VOICEMAIL', label: 'Voicemail' },
  { value: 'MISSED', label: 'Missed' },
];

export const LeadCallLogsTab: React.FC<LeadCallLogsTabProps> = ({
  leadIdOrToken,
  onCountChange,
  callText,
  showText,
}) => {
  const { user } = useAuth();
  const adminUser = isAdmin(user);

  const [logs, setLogs] = useState<CallLogDTO[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | number | null>(null);
  const [editStatus, setEditStatus] = useState<CallStatus>('CONNECTED');
  const [editNotes, setEditNotes] = useState<string>('');
  const [savingId, setSavingId] = useState<string | number | null>(null);

  const loadLogs = useCallback(async () => {
    if (!leadIdOrToken) return;
    setLoading(true);
    setError(null);
    try {
      const list = await callLogsService.getLeadCallLogs(leadIdOrToken);
      const sorted = [...list].sort((a, b) => {
        const ta = new Date(a.endedAt || a.startedAt || a.createdAt || 0).getTime();
        const tb = new Date(b.endedAt || b.startedAt || b.createdAt || 0).getTime();
        return tb - ta;
      });
      setLogs(sorted);
      onCountChange?.(sorted.length);
    } catch (err: any) {
      const isNotFound =
        err?.response?.status === 404 ||
        String(err?.message || '').includes('404') ||
        String(err?.message || '').includes('No static resource');

      if (isNotFound) {
        setLogs([]);
        onCountChange?.(0);
      } else {
        setError(err?.message || 'Unable to load call history.');
      }
    } finally {
      setLoading(false);
    }
  }, [leadIdOrToken, onCountChange]);

  useEffect(() => {
    loadLogs();
    const handleRefresh = () => {
      loadLogs();
    };
    window.addEventListener('ssa-call-logs-updated', handleRefresh);
    window.addEventListener('app:pull-to-refresh', handleRefresh);
    return () => {
      window.removeEventListener('ssa-call-logs-updated', handleRefresh);
      window.removeEventListener('app:pull-to-refresh', handleRefresh);
    };
  }, [loadLogs]);

  const startEdit = (log: CallLogDTO) => {
    if (!adminUser) return;
    setEditingId(log.id);
    setEditStatus(log.status || 'CONNECTED');
    setEditNotes(log.notes || '');
  };

  const handleSaveEdit = async (logId: string | number) => {
    if (!adminUser) return;
    setSavingId(logId);
    try {
      const updated = await callLogsService.updateCallLog(logId, {
        status: editStatus,
        notes: editNotes.trim(),
      });
      setLogs((prev) => prev.map((l) => (String(l.id) === String(logId) ? { ...l, ...updated } : l)));
      setEditingId(null);
      window.dispatchEvent(new CustomEvent('crm-data-updated'));
    } catch {
      // Keep editor open if update failed
    } finally {
      setSavingId(null);
    }
  };

  const writing = !!callText && logs.some((log) => callText.states[String(log.id)] === 'WRITING');

  return (
    <div className={writing ? 'ai-card' : undefined}>
      {writing && (
        <>
          <i />
          <i />
        </>
      )}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
          <h3 className="text-[13px] font-semibold text-slate-900">Calls &amp; Recordings</h3>
          <button
            type="button"
            onClick={loadLogs}
            disabled={loading}
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-900 cursor-pointer disabled:opacity-50"
            title="Refresh call logs"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>

        {error && (
          <div className="px-4 py-2.5 text-xs text-red-700 bg-red-50 border-b border-red-200">
            {error}
          </div>
        )}

        {loading && logs.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">Loading...</div>
        ) : logs.length === 0 ? (
          <div className="py-8 px-4 text-center text-xs text-slate-400">
            No call logs yet
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((log) => {
              const iconColor = DIRECTION_ICON_COLOR[log.direction] || DIRECTION_ICON_COLOR.OUTGOING;
              const dirLabel = formatCallDirectionLabel(log.direction);
              const DirIcon =
                log.direction === 'INCOMING'
                  ? PhoneIncoming
                  : log.direction === 'MISSED'
                    ? PhoneMissed
                    : log.direction === 'UNKNOWN'
                      ? Mic
                      : PhoneOutgoing;
              const statusText = formatCallStatusLabel(log.status);
              const timestamp = log.endedAt || log.startedAt || log.createdAt;
              const isEditing = String(editingId) === String(log.id);
              const text = showText && callText?.texts.find((t) => String(t.callId) === String(log.id));

              return (
                <div key={log.id} className="px-4 py-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 text-[13px]">
                      <DirIcon size={14} className={`${iconColor} shrink-0`} />
                      <span className="font-medium text-slate-900">{dirLabel}</span>
                      {statusText && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span
                            className={
                              log.status === 'MISSED' || log.status === 'NOT_ANSWERED'
                                ? 'text-red-600'
                                : 'text-slate-600'
                            }
                          >
                            {statusText}
                          </span>
                        </>
                      )}
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600 tabular-nums">
                        {formatCallDuration(log.durationSeconds)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>
                        {log.agentName || log.agentLogin ? `${log.agentName || log.agentLogin} · ` : ''}
                        {timestamp ? formatIndianDateTime(timestamp) : '—'}
                      </span>
                      {adminUser && !isEditing && (
                        <button
                          type="button"
                          onClick={() => startEdit(log)}
                          className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                          title="Edit outcome or notes"
                        >
                          <Edit3 size={12} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Notes display or inline editor */}
                  {adminUser && isEditing ? (
                    <div className="ml-5 p-2.5 bg-slate-50 border border-slate-200 rounded space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value)}
                          className="px-2 py-1 text-xs bg-white border border-slate-300 rounded text-slate-800"
                        >
                          {EDIT_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-2 ml-auto">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEdit(log.id)}
                            disabled={savingId === log.id}
                            className="px-3 py-1 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700 cursor-pointer disabled:opacity-50"
                          >
                            {savingId === log.id ? 'Saving...' : 'Save'}
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Add call notes..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded text-slate-800 resize-none focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  ) : (
                    log.notes && (
                      <p className="ml-5 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                        {log.notes}
                      </p>
                    )
                  )}

                  {/* The player, and on the same line at the right the text of the call */}
                  {log.recordingUrl && (
                    <div className="ml-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
                      <CallRecordingPlayer
                        callLogId={log.id}
                        recordingUrl={log.recordingUrl}
                        leadId={leadIdOrToken}
                        className="flex flex-1 basis-64 max-w-[500px] items-center gap-2"
                        onDeleted={(deletedId) =>
                          setLogs((prev) =>
                            prev.map((l) =>
                              String(l.id) === String(deletedId) ? { ...l, recordingUrl: null } : l
                            )
                          )
                        }
                      />
                      {callText && !text && (
                        <CallTextButton state={callText.states[String(log.id)]} onAsk={() => callText.ask(log.id)} />
                      )}
                    </div>
                  )}
                  {text && (
                    <ul className="ml-5">
                      <CallNote call={text} />
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default LeadCallLogsTab;
