import React, { useEffect, useState } from 'react';
import { Check, Play } from 'lucide-react';
import reminderToneService, { ReminderTone } from '../../services/api/reminderToneService';
import { playTone, stopTone, cacheReminderToneUrl } from '../../utils/reminderTone';
import { useAlert } from '../../context/AlertContext';

/** Each user: choose which of the admin's tones plays for their reminders. */
export default function ReminderTonePicker() {
  const { showAlert } = useAlert();
  const [tones, setTones] = useState<ReminderTone[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([reminderToneService.list(), reminderToneService.getPreference()])
      .then(([list, pref]) => {
        if (!active) return;
        setTones(Array.isArray(list) ? list : []);
        setSelected(pref?.toneId ?? null);
        cacheReminderToneUrl(pref?.tone?.url);
      })
      .catch(() => {})
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
      stopTone();
    };
  }, []);

  const defaultTone = tones.find((t) => t.isDefault);
  // A deleted pick falls back to the default
  const effective = selected !== null && tones.some((t) => t.id === selected) ? selected : null;

  const choose = async (toneId: number | null) => {
    const previous = selected;
    setSelected(toneId);
    const preview = toneId === null ? defaultTone : tones.find((t) => t.id === toneId);
    if (preview) playTone(preview.url).catch(() => {});
    try {
      const pref = await reminderToneService.setPreference(toneId);
      cacheReminderToneUrl(pref?.tone?.url);
    } catch (err: any) {
      setSelected(previous);
      showAlert({ title: 'Reminder tone', message: err?.message || 'Could not save your choice.' });
    }
  };

  const row = (key: string, label: string, isOn: boolean, onClick: () => void, url?: string) => (
    <li key={key} className="flex items-center gap-2 pr-3">
      <button
        type="button"
        onClick={onClick}
        className="flex-1 min-w-0 flex items-center gap-3 px-5 py-3 text-left cursor-pointer"
      >
        <Check size={18} className={isOn ? 'text-[#007aff]' : 'invisible'} strokeWidth={2.5} />
        <span className="truncate text-[15px] text-[#1c1c1e]">{label}</span>
      </button>
      {url && (
        <button
          type="button"
          onClick={() => playTone(url).catch(() => {})}
          aria-label={`Play ${label}`}
          className="w-9 h-9 shrink-0 rounded-full bg-[#f2f2f7] text-[#007aff] flex items-center justify-center cursor-pointer"
        >
          <Play size={14} />
        </button>
      )}
    </li>
  );

  return (
    <div className="bg-white rounded-2xl border border-black/[0.06] overflow-hidden">
      <div className="px-5 py-4 border-b border-black/[0.06]">
        <h3 className="text-[17px] font-semibold text-[#1c1c1e]">Reminder tone</h3>
        <p className="text-[13px] text-[#8e8e93]">Plays when a reminder is due while the app is open</p>
      </div>
      {loading ? (
        <p className="px-5 py-6 text-center text-[13px] text-[#8e8e93]">Loading…</p>
      ) : tones.length === 0 ? (
        <p className="px-5 py-6 text-center text-[13px] text-[#8e8e93]">
          Your admin has not added any tones yet. You will hear the standard chime.
        </p>
      ) : (
        <ul className="divide-y divide-black/[0.06]">
          {row(
            'default',
            defaultTone ? `Default (${defaultTone.name})` : 'Default',
            effective === null,
            () => choose(null),
            defaultTone?.url
          )}
          {tones.map((t) => row(String(t.id), t.name, effective === t.id, () => choose(t.id), t.url))}
        </ul>
      )}
    </div>
  );
}
