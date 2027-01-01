import React, { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Pause, Play, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAlert } from '../../context/AlertContext';
import { isAdmin, isSuperAdmin } from '../../utils/rbac';
import callLogsService from '../../services/api/callLogsService';

let activeAudioEl: HTMLAudioElement | null = null;

/** Links to recordings end after some hours. Each that did not play is asked for anew once. */
const askedAgain = new Set<string>();

function formatShortTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

interface CallRecordingPlayerProps {
  callLogId: string | number;
  recordingUrl: string;
  leadId?: string | number | null;
  className?: string;
  playerClassName?: string;
  onDeleted?: (callLogId: string | number) => void;
}

/**
 * iOS-style listen-only call recording player.
 * Only the super admin can download; shows delete action for admins only.
 */
export const CallRecordingPlayer: React.FC<CallRecordingPlayerProps> = ({
  callLogId,
  recordingUrl,
  leadId,
  className = 'flex items-center gap-2',
  playerClassName = 'w-full max-w-md',
  onDeleted,
}) => {
  const { user } = useAuth();
  const { showAlert, showConfirm } = useAlert();
  const adminUser = isAdmin(user);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const pauseSelf = () => {
    const el = audioRef.current;
    if (el && !el.paused) {
      el.pause();
    }
    if (el && activeAudioEl === el) {
      activeAudioEl = null;
    }
    setIsPlaying(false);
  };

  useEffect(() => {
    const el = audioRef.current;
    return () => {
      if (el) {
        el.pause();
        if (activeAudioEl === el) {
          activeAudioEl = null;
        }
      }
    };
  }, []);

  // A new link came: it can be played again
  useEffect(() => setLoadError(false), [recordingUrl]);

  const failed = () => {
    setIsPlaying(false);
    setLoadError(true);
    if (!recordingUrl.includes('X-Amz-') || askedAgain.has(recordingUrl)) return;
    askedAgain.add(recordingUrl);
    window.dispatchEvent(new CustomEvent('ssa-call-logs-updated', leadId ? { detail: { leadId } } : undefined));
  };

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || loadError) return;

    if (!el.paused) {
      pauseSelf();
      return;
    }

    if (activeAudioEl && activeAudioEl !== el) {
      activeAudioEl.pause();
    }
    activeAudioEl = el;

    try {
      await el.play();
      setIsPlaying(true);
    } catch {
      if (activeAudioEl === el) activeAudioEl = null;
      failed();
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = audioRef.current;
    const next = Number(e.target.value);
    setCurrentTime(next);
    if (el && Number.isFinite(next)) {
      el.currentTime = next;
    }
  };

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const { url } = await callLogsService.getRecordingLink(callLogId);
      const link = document.createElement('a');
      link.href = url;
      link.click();
    } catch (err: any) {
      showAlert({
        title: 'Download recording',
        message: err?.message || 'Unable to download this recording. Try again.',
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleDelete = async () => {
    if (!adminUser || deleting) return;
    const confirmed = await showConfirm({
      title: 'Delete call recording',
      message: 'Remove this audio recording? The call log entry will remain.',
      confirmText: 'Delete',
      isDestructive: true,
    });
    if (!confirmed) return;

    pauseSelf();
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

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div className={className} onContextMenu={(e) => e.preventDefault()}>
      <audio
        ref={audioRef}
        src={recordingUrl}
        preload="metadata"
        controlsList="nodownload noplaybackrate"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
        onEnded={(e) => {
          setIsPlaying(false);
          setCurrentTime(0);
          if (activeAudioEl === e.currentTarget) activeAudioEl = null;
        }}
        onError={failed}
        className="hidden"
      />

      <div
        className={`h-9 pl-1.5 pr-3 rounded-full bg-[#f2f2f7] border border-black/[0.06] flex items-center gap-2.5 select-none ${playerClassName}`}
      >
        <button
          type="button"
          onClick={togglePlay}
          disabled={loadError}
          aria-label={isPlaying ? 'Pause recording' : 'Play recording'}
          style={{ color: isPlaying ? '#ffffff' : '#007aff' }}
          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 transition-all active:scale-95 ${
            isPlaying
              ? 'bg-[#007aff] shadow-xs'
              : 'bg-white border border-black/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.08)] hover:bg-[#fafafa]'
          }`}
        >
          {isPlaying ? (
            <Pause size={12} fill="currentColor" stroke="none" />
          ) : (
            <Play size={12} fill="currentColor" stroke="none" className="translate-x-[0.5px]" />
          )}
        </button>

        {loadError ? (
          <span className="flex-1 text-[11px] text-[#8e8e93] truncate">Recording unavailable</span>
        ) : (
          <div className="relative flex-1 h-5 flex items-center">
            <div className="w-full h-1 rounded-full bg-[#d1d1d6] overflow-hidden pointer-events-none">
              <div
                className="h-full bg-[#007aff] rounded-full transition-[width] duration-75"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            {duration > 0 && (
              <div
                className="w-2.5 h-2.5 rounded-full bg-[#007aff] shadow-xs absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none"
                style={{ left: `clamp(5px, ${progressPct}%, calc(100% - 5px))` }}
              />
            )}
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={currentTime}
              onChange={handleSeek}
              disabled={!duration}
              aria-label="Seek recording"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-default"
            />
          </div>
        )}

        <span className="text-[11px] font-medium text-[#636366] tabular-nums shrink-0">
          {formatShortTime(currentTime)} / {formatShortTime(duration)}
        </span>
      </div>

      {isSuperAdmin(user) && (
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          className="p-1.5 text-slate-400 hover:text-blue-600 rounded cursor-pointer shrink-0 disabled:opacity-50"
          title="Download recording"
          aria-label="Download recording"
        >
          {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
        </button>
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
