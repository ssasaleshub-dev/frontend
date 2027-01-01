import React, { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Pause, Play, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAlert } from '../../context/AlertContext';
import { isAdmin, isSuperAdmin } from '../../utils/rbac';
import callLogsService from '../../services/api/callLogsService';
import VoiceWave from './VoiceWave';
import brandLogo from '../../assets/brand-logo.jpg';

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
 * SSA's own listen-only call recording player: green glass with the logo, its look is in index.css.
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

      <div className={`call-player ${loadError ? 'is-off' : ''} ${playerClassName}`}>
        <img src={brandLogo} alt="" draggable={false} />

        {loadError ? (
          <span className="flex-1 truncate">Recording unavailable</span>
        ) : (
          <>
            <time>{formatShortTime(currentTime)}</time>
            <div className="wave">
              <VoiceWave callLogId={callLogId} audioRef={audioRef} playing={isPlaying} time={currentTime} duration={duration} />
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.1}
                value={currentTime}
                onChange={handleSeek}
                disabled={!duration}
                aria-label="Seek recording"
              />
            </div>
            <time>{formatShortTime(duration)}</time>
          </>
        )}

        <button
          type="button"
          onClick={togglePlay}
          disabled={loadError}
          aria-label={isPlaying ? 'Pause recording' : 'Play recording'}
        >
          {isPlaying ? <Pause size={15} /> : <Play size={15} className="translate-x-[1px]" />}
        </button>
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
