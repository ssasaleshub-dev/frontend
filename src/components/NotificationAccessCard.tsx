import React, { useCallback, useEffect, useState } from 'react';
import pushNotificationService, { NotificationAccess } from '../services/pushNotificationService';

const TEXT: Record<NotificationAccess, string> = {
  on: 'On. Reminders reach you even when the app is closed.',
  off: 'Off. You will miss reminders while the app is closed.',
  blocked: 'Blocked by the phone. Turn on to open settings.',
  unsupported: 'This browser cannot show notifications.',
};

/** Shown only while notifications are off on the phone; lets the user turn them on. Hidden once allowed. */
export default function NotificationAccessCard() {
  const [access, setAccess] = useState<NotificationAccess | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');

  const refresh = useCallback(() => {
    pushNotificationService.getAccess().then(setAccess).catch(() => {});
  }, []);

  // An earlier instruction is stale once the state changes
  useEffect(() => setResult(''), [access]);

  // Re-check when the user comes back from the phone's settings screen
  useEffect(() => {
    refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setResult('');
    try {
      setResult(await action());
    } catch (err: any) {
      setResult(err?.message || 'That did not work. Please try again.');
    } finally {
      setBusy(false);
      refresh();
    }
  };

  if (!access || access === 'on') return null;

  return (
    <section className="card sec">
      <div className="hd">
        <h3>Notifications</h3>
      </div>
      <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 180px' }}>
          <b>Reminder alerts</b>
          <p className="text-xs text-slate-500 mt-0.5">{TEXT[access]}</p>
          {result && <p className="text-xs text-slate-700 mt-1" role="status">{result}</p>}
        </div>
        {access !== 'unsupported' && (
          <button
            type="button"
            role="switch"
            aria-checked={false}
            aria-label="Reminder alerts"
            disabled={busy}
            onClick={() => run(() => pushNotificationService.enable())}
            className="relative h-[31px] w-[51px] shrink-0 rounded-full bg-[#e5e5ea] transition-colors disabled:opacity-50 cursor-pointer"
          >
            <span className="absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow" />
          </button>
        )}
      </div>
    </section>
  );
}
