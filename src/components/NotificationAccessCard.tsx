import React, { useCallback, useEffect, useState } from 'react';
import pushNotificationService, { NotificationAccess } from '../services/pushNotificationService';

const TEXT: Record<NotificationAccess, string> = {
  on: 'On. Reminders reach you even when the app is closed.',
  off: 'Off. You will miss reminders while the app is closed.',
  blocked: 'Blocked. Allow notifications in your settings.',
  unsupported: 'This browser cannot show notifications.',
};

/** Lets someone who skipped or refused the permission prompt turn notifications on, and test them. */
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

  if (!access) return null;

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
            disabled={busy}
            onClick={() =>
              run(access === 'on' ? () => pushNotificationService.sendTest() : () => pushNotificationService.enable())
            }
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[#007aff] text-white disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Please wait…' : access === 'on' ? 'Send test' : 'Turn on'}
          </button>
        )}
      </div>
    </section>
  );
}
