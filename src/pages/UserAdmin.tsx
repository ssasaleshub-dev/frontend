import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bell, Fingerprint, ScrollText, Users as UsersIcon } from 'lucide-react';
import biometricService from '../services/biometricService';
import ReminderToneManager from '../components/tones/ReminderToneManager';
import Users from './Users';
import BiometricApprovalsPage from './BiometricApprovalsPage';
import NotificationLog from './NotificationLog';

const TABS = [
  { key: 'users', label: 'Users', icon: UsersIcon },
  { key: 'biometrics', label: 'Biometric approvals', icon: Fingerprint },
  { key: 'notifications', label: 'Notification log', icon: ScrollText },
  { key: 'tones', label: 'Reminder tones', icon: Bell },
] as const;

/** Super admin only: users, biometric approvals, the notification log and reminder tones. The open tab is kept in the link. */
export default function UserAdmin() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.key === params.get('tab'))?.key || 'users';

  // How many devices wait for an approval, shown on the tab; without an answer there is just no number
  const [waiting, setWaiting] = useState(0);
  const countWaiting = useCallback(() => {
    biometricService
      .getPendingApprovals()
      .then((list) => setWaiting(Array.isArray(list) ? list.length : 0))
      .catch(() => {});
  }, []);
  useEffect(() => countWaiting(), [countWaiting]);

  return (
    <div className="mx-auto max-w-[1500px] pb-24">
      {/* The top bar with the page name is hidden on phones */}
      <h1 className="mb-1 text-[22px] font-bold tracking-tight text-slate-900 md:hidden">User Management</h1>
      <div role="tablist" aria-label="User management" className="mb-5 flex gap-5 overflow-x-auto border-b border-slate-300 md:gap-7" style={{ scrollbarWidth: 'none' }}>
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={(e) => {
              setParams(key === 'users' ? {} : { tab: key }, { replace: true });
              e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' });
            }}
            className={`inline-flex h-11 shrink-0 items-center gap-2 border-b-2 text-[14px] cursor-pointer ${
              tab === key ? 'border-[#007aff] font-semibold text-slate-900' : 'border-transparent font-medium text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon size={16} /> {label}
            {key === 'biometrics' && waiting > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 text-[11px] font-semibold leading-[18px] text-white">{waiting}</span>
            )}
          </button>
        ))}
      </div>

      {tab === 'users' && <Users />}
      {tab === 'biometrics' && <BiometricApprovalsPage onChanged={countWaiting} />}
      {tab === 'notifications' && <NotificationLog />}
      {tab === 'tones' && <ReminderToneManager />}
    </div>
  );
}
