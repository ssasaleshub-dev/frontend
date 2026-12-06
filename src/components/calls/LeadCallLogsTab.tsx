import React, { useState, useEffect, useCallback } from 'react';
import {
  PhoneOutgoing,
  PhoneIncoming,
  PhoneMissed,
  RefreshCw,
  Clock,
  Volume2,
  Edit3,
  Check,
  X,
} from 'lucide-react';
import callLogsService, {
  formatCallDuration,
  isCallStatusOptionDisabled,
  type CallLogDTO,
  type CallStatus,
} from '../../services/api/callLogsService';
import { formatIndianDateTime } from '../../utils/dateTimeUtils';

interface LeadCallLogsTabProps {
  leadIdOrToken: string | number;
  onCountChange?: (count: number) => void;
}

const DIRECTION_STYLES: Record<string, { label: string; badgeClass: string }> = {
  OUTGOING: {
    label: 'OUTGOING',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  INCOMING: {
    label: 'INCOMING',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  MISSED: {
    label: 'MISSED',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
};

const EDIT_STATUS_OPTIONS: Array<{ value: CallStatus; label: string }> = [
  { value: 'CONNECTED', label: 'CONNECTED' },
  { value: 'NOT_ANSWERED', label: 'NOT ANSWERED' },
  { value: 'BUSY', label: 'BUSY' },
  { value: 'SWITCHED_OFF', label: 'SWITCHED OFF' },
  { value: 'VOICEMAIL', label: 'VOICEMAIL' },
  { value: 'MISSED', label: 'MISSED' },
];

export const LeadCallLogsTab: React.FC<LeadCallLogsTabProps> = ({
  leadIdOrToken,
  onCountChange,
}) => {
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
    return () => window.removeEventListener('ssa-call-logs-updated', handleRefresh);
  }, [loadLogs]);

  const startEdit = (log: CallLogDTO) => {
    const isOutgoing = log.direction === 'OUTGOING';
    const duration = Number(log.durationSeconds) || 0;
    let initialStatus: CallStatus = log.status || 'CONNECTED';
    if (isOutgoing && duration > 0) {
      initialStatus = 'CONNECTED';
    } else if (isOutgoing && duration <= 0 && initialStatus === 'CONNECTED') {
      initialStatus = 'NOT_ANSWERED';
    }
    setEditingId(log.id);
    setEditStatus(initialStatus);
    setEditNotes(log.notes || '');
  };

  const handleSaveEdit = async (logId: string | number) => {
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

  return (
    <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
        <div>
          <h3 className="text-[13px] font-semibold text-slate-900">Calls &amp; Recordings</h3>
          <p className="text-[11px] text-slate-500">
            Synced SIM call history and attached call recordings
          </p>
        </div>
        <button
          type="button"
          onClick={loadLogs}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="px-4 py-3 text-xs text-red-700 bg-red-50 border-b border-red-200">
          {error}
        </div>
      )}

      {loading && logs.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500">Loading call history...</div>
      ) : logs.length === 0 ? (
        <div className="py-10 px-4 text-center space-y-1">
          <p className="text-xs font-semibold text-slate-800">No Call Logs Recorded</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {logs.map((log) => {
            const dir = DIRECTION_STYLES[log.direction] || DIRECTION_STYLES.OUTGOING;
            const DirIcon =
              log.direction === 'INCOMING'
                ? PhoneIncoming
                : log.direction === 'MISSED'
                  ? PhoneMissed
                  : PhoneOutgoing;
            const timestamp = log.endedAt || log.startedAt || log.createdAt;
            const isEditing = String(editingId) === String(log.id);

            return (
              <div key={log.id} className="p-4 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold border rounded ${dir.badgeClass}`}
                    >
                      <DirIcon size={11} />
                      <span>{dir.label}</span>
                    </span>
                    {log.status && (
                      <span className="px-2 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200 rounded">
                        {log.status.replace(/_/g, ' ')}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800">
                      <Clock size={12} className="text-slate-400" />
                      <span>{formatCallDuration(log.durationSeconds)}</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <span>
                      {log.agentName || log.agentLogin ? `${log.agentName || log.agentLogin} · ` : ''}
                      {timestamp ? formatIndianDateTime(timestamp) : '—'}
                    </span>
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => startEdit(log)}
                        className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                        title="Edit call status or notes"
                      >
                        <Edit3 size={12} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Notes display or inline editor */}
                {isEditing ? (
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value)}
                        className="px-2 py-1 text-xs bg-white border border-slate-300 rounded text-slate-800"
                      >
                        {EDIT_STATUS_OPTIONS.map((opt) => (
                          <option
                            key={opt.value}
                            value={opt.value}
                            disabled={isCallStatusOptionDisabled(
                              log.direction,
                              log.durationSeconds,
                              opt.value
                            )}
                          >
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(log.id)}
                          disabled={savingId === log.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700 cursor-pointer"
                        >
                          <Check size={12} />
                          <span>Save</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded hover:bg-slate-50 cursor-pointer"
                        >
                          <X size={12} />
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
                    <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                      {log.notes}
                    </p>
                  )
                )}

                {/* Inline Audio Player when recordingUrl is present */}
                {log.recordingUrl && (
                  <div className="pt-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-600 mb-1">
                      <div className="flex items-center gap-1.5">
                        <Volume2 size={12} className="text-blue-600" />
                        <span>Call Recording</span>
                      </div>
                      <a
                        href={log.recordingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        download
                        className="text-[10px] text-blue-600 hover:text-blue-800 hover:underline"
                      >
                        Download / Open
                      </a>
                    </div>
                    <audio
                      controls
                      preload="metadata"
                      src={log.recordingUrl}
                      className="w-full h-9"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default LeadCallLogsTab;
