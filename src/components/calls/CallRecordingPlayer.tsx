import React, { useState } from 'react';
import { Download, Loader2, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAlert } from '../../context/AlertContext';
import { isAdmin } from '../../utils/rbac';
import callLogsService from '../../services/api/callLogsService';

interface CallRecordingPlayerProps {
  callLogId: string | number;
  recordingUrl: string;
  leadId?: string | number | null;
  showDownload?: boolean;
  className?: string;
  audioClassName?: string;
  onDeleted?: (callLogId: string | number) => void;
}

/** Inline audio player for a call recording with admin-only delete action. */
export const CallRecordingPlayer: React.FC<CallRecordingPlayerProps> = ({
  callLogId,
  recordingUrl,
  leadId,
  showDownload = true,
  className = 'flex items-center gap-2',
  audioClassName = 'h-8 w-full max-w-md',
  onDeleted,
}) => {
  const { user } = useAuth();
  const { showAlert, showConfirm } = useAlert();
  const [deleting, setDeleting] = useState(false);
  const adminUser = isAdmin(user);

  const handleDelete = async () => {
    if (!adminUser || deleting) return;
    const confirmed = await showConfirm({
      title: 'Delete call recording',
      message: 'Remove this audio recording? The call log entry will remain.',
      confirmText: 'Delete',
      isDestructive: true,
    });
    if (!confirmed) return;

    setDeleting(true);
    try {
      await callLogsService.deleteRecording(callLogId);
      onDeleted?.(callLogId);
      window.dispatchEvent(
        new CustomEvent('ssa-call-logs-updated', leadId ? { detail: { leadId } } : undefined)
      );
    } catch (err: any) {
      showAlert({
        title: 'Delete recording',
        message: err?.message || 'Unable to delete call recording.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className={className}>
      <audio controls preload="metadata" src={recordingUrl} className={audioClassName} />
      {showDownload && (
        <a
          href={recordingUrl}
          target="_blank"
          rel="noopener noreferrer"
          download
          className="p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer shrink-0"
          title="Download recording"
          aria-label="Download recording"
        >
          <Download size={14} />
        </a>
      )}
      {adminUser && (
        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting}
          className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer shrink-0 disabled:opacity-50"
          title="Delete recording"
          aria-label="Delete recording"
        >
          {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
        </button>
      )}
    </div>
  );
};

export default CallRecordingPlayer;
