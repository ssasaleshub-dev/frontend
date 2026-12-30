import React, { useState, useEffect } from 'react';
import { X, PhoneCall, PhoneIncoming, PhoneMissed, Clock, Mic, CheckCircle2, AlertCircle, FolderOpen } from 'lucide-react';
import callLogsService, {
  clientCallStatus,
  formatCallDuration,
  formatCallStatusLabel,
  type CallStatus,
} from '../../services/api/callLogsService';
import callTrackingService, { type PostCallModalEventDetail } from '../../services/callTrackingService';

/** For calls staff made */
const STATUS_OPTIONS: Array<{ value: CallStatus; label: string }> = [
  { value: 'CONNECTED', label: 'Connected' },
  { value: 'NOT_ANSWERED', label: 'Not Answered' },
  { value: 'BUSY', label: 'Busy' },
  { value: 'SWITCHED_OFF', label: 'Switched Off' },
  { value: 'VOICEMAIL', label: 'Voicemail' },
];

/** Asks about one call after the other: a call that ends while a form is open waits, so nothing typed is lost. */
export const PostCallOutcomeModal: React.FC = () => {
  const [calls, setCalls] = useState<PostCallModalEventDetail[]>([]);

  useEffect(() => {
    const handleOpen = (e: Event) => {
      const detail = (e as CustomEvent<PostCallModalEventDetail>).detail;
      if (detail?.detected) setCalls((prev) => [...prev, detail]);
    };

    const handleRecordingUpdate = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (!d) return;
      setCalls((prev) =>
        prev.map((one) =>
          one.detected.deviceCallId !== d.deviceCallId
            ? one
            : {
                ...one,
                recordingState: d.recordingState,
                recordingFileName: d.recordingFileName || one.recordingFileName,
                recordingError: d.recordingError,
                callLog: d.callLog || one.callLog,
              }
        )
      );
    };

    window.addEventListener('ssa_post_call_modal', handleOpen);
    window.addEventListener('ssa_call_recording_status', handleRecordingUpdate);
    return () => {
      window.removeEventListener('ssa_post_call_modal', handleOpen);
      window.removeEventListener('ssa_call_recording_status', handleRecordingUpdate);
    };
  }, []);

  if (!calls.length) return null;
  const id = calls[0].detected.deviceCallId;
  return (
    <CallOutcomeForm
      key={id}
      modalData={calls[0]}
      setRecordingState={(recordingState) =>
        setCalls((prev) => prev.map((one) => (one.detected.deviceCallId === id ? { ...one, recordingState } : one)))
      }
      close={() => setCalls((prev) => prev.filter((one) => one.detected.deviceCallId !== id))}
    />
  );
};

const CallOutcomeForm: React.FC<{
  modalData: PostCallModalEventDetail;
  setRecordingState: (state: PostCallModalEventDetail['recordingState']) => void;
  close: () => void;
}> = ({ modalData, setRecordingState, close }) => {
  const { detected, callLog, recordingState, recordingFileName, recordingError, queuedOffline } = modalData;
  const effectiveDuration = callLog?.durationSeconds ?? detected.durationSeconds ?? 0;
  const savedStatus = callLog?.status;
  const onlyStatus = clientCallStatus(detected.direction);
  const [status, setStatus] = useState<CallStatus>(
    onlyStatus ??
      (effectiveDuration > 0
        ? 'CONNECTED'
        : savedStatus && savedStatus !== 'CONNECTED'
        ? savedStatus
        : 'NOT_ANSWERED')
  );
  const [notes, setNotes] = useState<string>(callLog?.notes || '');
  const [saving, setSaving] = useState<boolean>(false);
  const [pickingFolder, setPickingFolder] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const durationLabel = formatCallDuration(effectiveDuration);
  const statusOptions = onlyStatus ? [{ value: onlyStatus, label: formatCallStatusLabel(onlyStatus) }] : STATUS_OPTIONS;
  const displayName = callLog?.leadName || detected.leadName || detected.phoneNumber || 'Unknown Number';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      const trimmedNotes = notes.trim();
      if (callLog?.id) {
        await callLogsService.updateCallLog(callLog.id, {
          status,
          notes: trimmedNotes || undefined,
        });
      } else if (queuedOffline && detected.deviceCallId) {
        await callTrackingService.updateQueuedOfflineCall(detected.deviceCallId, {
          status,
          notes: trimmedNotes || undefined,
        });
      }
      window.dispatchEvent(
        new CustomEvent('ssa-call-logs-updated', { detail: { leadId: callLog?.leadId || detected.leadId } })
      );
      window.dispatchEvent(new CustomEvent('crm-data-updated'));
      close();
    } catch (err: any) {
      setSaveError(
        err?.isServerDown
          ? 'Could not save. Check the internet and try again.'
          : err?.message || 'Failed to save call outcome.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePickFallbackFolder = async () => {
    setPickingFolder(true);
    try {
      const res = await callTrackingService.pickRecordingFolder();
      if (!res?.cancelled && res?.folderUri) {
        if (callLog?.id) {
          setRecordingState('CHECKING');
          callTrackingService.scanAndUploadRecording(callLog.id, detected).catch(() => {});
        } else if (queuedOffline) {
          setRecordingState('QUEUED_OFFLINE');
        } else {
          setRecordingState('NOT_FOUND');
        }
      }
    } catch (err: any) {
      setSaveError(err?.message || 'Unable to select folder.');
    } finally {
      setPickingFolder(false);
    }
  };

  const DirectionIcon =
    detected.direction === 'INCOMING'
      ? PhoneIncoming
      : detected.direction === 'MISSED'
      ? PhoneMissed
      : PhoneCall;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/45 flex items-end sm:items-center justify-center sm:p-4"
      onClick={close}
    >
      <div
        className="bg-white w-full sm:max-w-md max-h-[88vh] rounded-t-xl sm:rounded-lg shadow-lg border-t sm:border border-slate-200 flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">Log Call Outcome</h2>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {displayName} {detected.phoneNumber && displayName !== detected.phoneNumber ? `· ${detected.phoneNumber}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
            title="Dismiss"
          >
            <X size={16} />
          </button>
        </div>

        <form id="post-call-outcome-form" onSubmit={handleSave} className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {/* Detected Call Summary Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-xs">
            <div className="flex items-center gap-2 text-slate-800 font-medium">
              <DirectionIcon size={14} className="text-blue-600 shrink-0" />
              <span>{detected.direction}</span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-700 font-semibold">
              <Clock size={13} className="text-slate-400" />
              <span>{durationLabel}</span>
            </div>
          </div>

          {/* Recording Sync Indicator */}
          {recordingError ? (
            <div role="alert" className="flex items-start gap-2 p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs">
              <AlertCircle size={14} className="shrink-0 mt-0.5" />
              <span>{recordingError}</span>
            </div>
          ) : (
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 px-1">
            <div className="flex items-center gap-2 min-w-0">
              {recordingState === 'UPLOADED' ? (
                <>
                  <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                  <span className="text-emerald-700 font-medium truncate">
                    Recording synced{recordingFileName ? `: ${recordingFileName}` : ''}
                  </span>
                </>
              ) : recordingState === 'CHECKING' ? (
                <>
                  <Mic size={13} className="text-blue-600 shrink-0" />
                  <span>Auto-scanning device for call recording...</span>
                </>
              ) : recordingState === 'QUEUED_OFFLINE' ? (
                <>
                  <AlertCircle size={13} className="text-amber-600 shrink-0" />
                  <span className="text-amber-700">Offline: call &amp; recording queued to sync</span>
                </>
              ) : recordingState === 'NO_FOLDER' ? (
                <>
                  <Mic size={13} className="text-slate-400 shrink-0" />
                  <span>Enable audio access or select recording folder</span>
                </>
              ) : (
                <>
                  <Mic size={13} className="text-slate-400 shrink-0" />
                  <span>No auto-matched recording found</span>
                </>
              )}
            </div>
            {(recordingState === 'NOT_FOUND' || recordingState === 'NO_FOLDER' || recordingState === 'FAILED') &&
              callTrackingService.isAndroidNative() && (
                <button
                  type="button"
                  disabled={pickingFolder}
                  onClick={handlePickFallbackFolder}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <FolderOpen size={11} />
                  <span>{pickingFolder ? 'Opening...' : 'Select Folder'}</span>
                </button>
              )}
          </div>
          )}

          {/* Disposition Status Picker */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Call Outcome
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {statusOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatus(opt.value)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md border text-center transition-colors cursor-pointer ${
                    status === opt.value
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Call Notes (Optional)
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Summarize what was discussed..."
              className="w-full px-3 py-1.5 bg-white border border-slate-300 focus:border-blue-500 focus:outline-none rounded-md text-xs text-slate-900 resize-none"
            />
          </div>

          {saveError && (
            <div className="p-2 rounded bg-red-50 border border-red-200 text-red-700 text-xs">
              {saveError}
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={close}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            Skip
          </button>
          <button
            type="submit"
            form="post-call-outcome-form"
            disabled={saving}
            className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Outcome'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PostCallOutcomeModal;
