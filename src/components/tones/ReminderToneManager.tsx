import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Play, Square, Trash2, Upload } from 'lucide-react';
import reminderToneService, { ReminderTone } from '../../services/api/reminderToneService';
import { playTone, stopTone, refreshReminderTone } from '../../utils/reminderTone';
import { useAlert } from '../../context/AlertContext';

const MAX_BYTES = 5 * 1024 * 1024;

/** Admin: upload the reminder tones staff can choose from, and pick the default. */
export default function ReminderToneManager() {
  const { showAlert, showConfirm } = useAlert();
  const [tones, setTones] = useState<ReminderTone[]>([]);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const load = async () => {
    try {
      const list = await reminderToneService.list();
      setTones(Array.isArray(list) ? list : []);
    } catch (err: any) {
      showAlert({ title: 'Reminder Tones', message: err?.message || 'Could not load tones.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    return () => stopTone();
  }, []);

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const failed: string[] = [];
    // One at a time, so exactly one tone becomes the first default
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setProgress(`Uploading ${i + 1} of ${files.length}…`);
      if (file.size > MAX_BYTES) {
        failed.push(`${file.name} (larger than 5 MB)`);
        continue;
      }
      try {
        await reminderToneService.upload(file);
      } catch (err: any) {
        failed.push(`${file.name} (${err?.message || 'upload failed'})`);
      }
    }
    setProgress(null);
    await load();
    refreshReminderTone();
    if (failed.length) {
      showAlert({ title: 'Some files were not added', message: failed.join('\n') });
    }
  };

  const togglePlay = (tone: ReminderTone) => {
    if (playingId === tone.id) {
      stopTone();
      setPlayingId(null);
      return;
    }
    setPlayingId(tone.id);
    playTone(tone.url, () => setPlayingId(null)).catch(() => {
      setPlayingId(null);
      showAlert({ title: 'Reminder Tones', message: 'This file could not be played.' });
    });
  };

  const makeDefault = async (tone: ReminderTone) => {
    try {
      await reminderToneService.setDefault(tone.id);
      await load();
      refreshReminderTone();
    } catch (err: any) {
      showAlert({ title: 'Reminder Tones', message: err?.message || 'Could not set the default.' });
    }
  };

  const remove = async (tone: ReminderTone) => {
    const ok = await showConfirm({
      title: 'Delete tone',
      message: `Delete "${tone.name}"? Staff who chose it will hear the default instead.`,
      confirmText: 'Delete',
      isDestructive: true,
    });
    if (!ok) return;
    try {
      stopTone();
      await reminderToneService.remove(tone.id);
      await load();
      refreshReminderTone();
    } catch (err: any) {
      showAlert({ title: 'Reminder Tones', message: err?.message || 'Could not delete the tone.' });
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-black/[0.06] overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-black/[0.06]">
        <div>
          <h3 className="text-[17px] font-semibold text-[#1c1c1e]">Reminder tones</h3>
          <p className="text-[13px] text-[#8e8e93]">MP3, M4A, WAV or OGG · up to 5 MB each</p>
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={Boolean(progress)}
          className="shrink-0 h-10 px-4 rounded-xl bg-[#007aff] text-white text-[14px] font-semibold flex items-center gap-2 disabled:opacity-60 cursor-pointer"
        >
          {progress ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
          {progress || 'Upload'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".mp3,.m4a,.wav,.ogg,audio/*"
          multiple
          className="hidden"
          onChange={handleFiles}
        />
      </div>

      {loading ? (
        <p className="px-5 py-8 text-center text-[13px] text-[#8e8e93]">Loading…</p>
      ) : tones.length === 0 ? (
        <p className="px-5 py-8 text-center text-[13px] text-[#8e8e93]">
          No tones yet. Reminders use the standard chime.
        </p>
      ) : (
        <ul className="divide-y divide-black/[0.06]">
          {tones.map((tone) => (
            <li key={tone.id} className="flex items-center gap-3 px-5 py-3">
              <button
                type="button"
                onClick={() => togglePlay(tone)}
                aria-label={playingId === tone.id ? `Stop ${tone.name}` : `Play ${tone.name}`}
                className="w-9 h-9 shrink-0 rounded-full bg-[#f2f2f7] text-[#007aff] flex items-center justify-center cursor-pointer"
              >
                {playingId === tone.id ? <Square size={14} /> : <Play size={14} />}
              </button>
              <span className="min-w-0 flex-1 truncate text-[15px] text-[#1c1c1e]">{tone.name}</span>
              {tone.isDefault ? (
                <span className="text-[13px] text-[#8e8e93]">Default</span>
              ) : (
                <button
                  type="button"
                  onClick={() => makeDefault(tone)}
                  className="text-[13px] font-medium text-[#007aff] cursor-pointer"
                >
                  Set default
                </button>
              )}
              <button
                type="button"
                onClick={() => remove(tone)}
                aria-label={`Delete ${tone.name}`}
                className="p-2 text-[#8e8e93] hover:text-[#ff3b30] cursor-pointer"
              >
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
