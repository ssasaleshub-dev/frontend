import { useState, useEffect, useMemo } from 'react';
import { Loader2 } from 'lucide-react';
import UserAvatar from '../components/UserAvatar';
import { BTN, BTN_MAIN, FilterTabs, HEAD_ROW, PANEL, SearchBox, SectionHead, Status, Toast } from '../components/admin/ui';
import { useAlert } from '../context/AlertContext';
import biometricService, { StaffBiometricCredential } from '../services/biometricService';
import { formatIndianDateTime } from '../utils/dateTimeUtils';

/** onChanged is called after a device was approved or revoked */
export default function BiometricApprovalsPage({ onChanged }: { onChanged?: () => void }) {
  const { showAlert, showConfirm } = useAlert();

  const [activeTab, setActiveTab] = useState<'PENDING' | 'ALL'>('PENDING');
  const [credentials, setCredentials] = useState<StaffBiometricCredential[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string>('');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 4000);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      if (activeTab === 'PENDING') {
        const pending = await biometricService.getPendingApprovals();
        setCredentials(pending);
      } else {
        const all = await biometricService.getAllCredentials();
        setCredentials(all);
      }
    } catch (err: any) {
      console.warn('Failed loading biometric credentials:', err);
      showAlert({
        title: 'Biometric Approvals',
        message: `Failed to load credentials: ${err?.message || 'Server error'}`,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeTab]);

  // Swipe down on the phone refreshes this list
  useEffect(() => {
    const refresh = () => loadData();
    window.addEventListener('app:pull-to-refresh', refresh);
    return () => window.removeEventListener('app:pull-to-refresh', refresh);
  }, [activeTab]);

  // Admin Approve & Lock Action
  const handleApproveAndLock = async (item: StaffBiometricCredential) => {
    if (!item.id) return;
    const staffName = item.userName || item.userId;
    const confirmed = await showConfirm({
      title: 'Approve & Lock Fingerprint',
      message: `Are you sure you want to permanently lock this fingerprint to this office device for ${staffName}?`,
      confirmText: 'Approve & Lock',
      cancelText: 'Cancel',
    });
    if (!confirmed) return;

    setActionLoadingId(item.id);
    try {
      const updated = await biometricService.lockCredential(item.id);
      showToast('Biometric credential locked successfully! Employee can now check in using this office device.');

      // Update state locally
      setCredentials((prev) =>
        prev
          .map((c) => (c.id === item.id ? { ...c, ...updated, status: 'LOCKED', isLocked: true } : c))
          .filter((c) => (activeTab === 'PENDING' ? c.status === 'PENDING_APPROVAL' : true))
      );
      loadData();
      onChanged?.();
    } catch (err: any) {
      showAlert({
        title: 'Device Lock Error',
        message: err?.response?.data?.message || err?.message || 'Failed to lock biometric credential',
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  // Admin Revoke Action
  const handleRevoke = async (item: StaffBiometricCredential) => {
    if (!item.id) return;
    const staffName = item.userName || item.userId;
    const confirmed = await showConfirm({
      title: 'Revoke Biometric Credential',
      message: `Are you sure you want to revoke biometric check-in access for ${staffName} on device ${item.deviceId}?`,
      confirmText: 'Revoke Credential',
      cancelText: 'Cancel',
    });
    if (!confirmed) return;

    setActionLoadingId(item.id);
    try {
      const updated = await biometricService.revokeCredential(item.id);
      showToast(`Biometric credential for ${staffName} has been revoked.`);

      setCredentials((prev) =>
        prev
          .map((c) => (c.id === item.id ? { ...c, ...updated, status: 'REVOKED', isLocked: false } : c))
          .filter((c) => (activeTab === 'PENDING' ? c.status === 'PENDING_APPROVAL' : true))
      );
      loadData();
      onChanged?.();
    } catch (err: any) {
      showAlert({
        title: 'Revoke Error',
        message: err?.response?.data?.message || err?.message || 'Failed to revoke biometric credential',
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  // Filtered list by search
  const filteredCredentials = useMemo(() => {
    if (!searchQuery.trim()) return credentials;
    const q = searchQuery.toLowerCase().trim();
    return credentials.filter((c) => {
      const name = (c.userName || '').toLowerCase();
      const uId = (c.userId || '').toLowerCase();
      const devId = (c.deviceId || '').toLowerCase();
      const devName = (c.deviceName || '').toLowerCase();
      const key = (c.biometricKeyId || '').toLowerCase();
      return name.includes(q) || uId.includes(q) || devId.includes(q) || devName.includes(q) || key.includes(q);
    });
  }, [credentials, searchQuery]);

  const pendingCount = useMemo(() => {
    if (activeTab === 'PENDING') return credentials.length;
    return credentials.filter((c) => c.status === 'PENDING_APPROVAL').length;
  }, [credentials, activeTab]);

  const tone = (item: StaffBiometricCredential) => {
    if (item.status === 'PENDING_APPROVAL') return <Status tone="amber">Waiting for approval</Status>;
    if (item.status === 'REVOKED') return <Status tone="grey">Revoked</Status>;
    return item.status === 'LOCKED' || item.isLocked ? <Status tone="green">Approved</Status> : <Status tone="grey">{item.status}</Status>;
  };

  const action = (item: StaffBiometricCredential) => {
    const busy = actionLoadingId === item.id;
    const spin = busy && <Loader2 size={14} className="animate-spin" />;
    if (item.status === 'PENDING_APPROVAL') {
      return (
        <button type="button" disabled={busy} onClick={() => handleApproveAndLock(item)} className={BTN_MAIN}>
          {spin} Approve
        </button>
      );
    }
    if (item.status === 'REVOKED') {
      return (
        <button type="button" disabled={busy} onClick={() => handleApproveAndLock(item)} className={BTN}>
          {spin} Approve again
        </button>
      );
    }
    return item.status === 'LOCKED' || item.isLocked ? (
      <button type="button" disabled={busy} onClick={() => handleRevoke(item)} className={`${BTN} !text-red-600`}>
        {spin} Revoke
      </button>
    ) : null;
  };

  const person = (item: StaffBiometricCredential) => (
    <span className="flex min-w-0 items-center gap-3">
      <UserAvatar name={item.userName || item.userId} size={34} />
      <span className="min-w-0">
        <span className="block truncate font-semibold text-slate-900">{item.userName || item.userId}</span>
        <span className="block truncate text-[12px] text-slate-500">@{item.userId}</span>
      </span>
    </span>
  );

  return (
    <div className="space-y-4">
      <Toast text={toastMessage} />
      <SectionHead title="Biometric approvals" note="Approve the office device a staff member uses to check in with a fingerprint" />

      <div className={PANEL}>
        <FilterTabs<'PENDING' | 'ALL'>
          value={activeTab}
          onChange={setActiveTab}
          items={[
            { value: 'PENDING', label: 'Waiting for approval', count: loading ? undefined : pendingCount },
            { value: 'ALL', label: 'All devices' },
          ]}
        />
        <div className="border-b border-slate-200 px-4 py-3">
          <SearchBox label="Search by staff or device" value={searchQuery} onChange={setSearchQuery} />
        </div>

        {/* Computer: table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead>
              <tr className={HEAD_ROW}>
                <th className="px-4 py-2.5">Staff</th>
                <th className="px-4 py-2.5">Device</th>
                <th className="px-4 py-2.5">Asked on</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading &&
                filteredCredentials.map((item) => (
                  <tr key={item.id || item.biometricKeyId} className="hover:bg-slate-50">
                    <td className="max-w-[240px] px-4 py-3">{person(item)}</td>
                    <td className="max-w-[300px] px-4 py-3">
                      <p className="truncate font-medium text-slate-900">{item.deviceName || 'Office device'}</p>
                      <p className="truncate text-[12px] text-slate-500" title={item.deviceId}>
                        {item.deviceId}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">{formatIndianDateTime(item.createdAt, { fallback: '–' })}</td>
                    <td className="px-4 py-3">{tone(item)}</td>
                    <td className="px-4 py-3 text-right">{action(item)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        {/* Phone: list */}
        {!loading && (
          <ul className="divide-y divide-slate-100 text-[13px] md:hidden">
            {filteredCredentials.map((item) => (
              <li key={item.id || item.biometricKeyId} className="space-y-2.5 px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  {person(item)}
                  {tone(item)}
                </div>
                <div className="flex items-end justify-between gap-3">
                  <div className="min-w-0 text-[12px] text-slate-600">
                    <p className="truncate font-medium text-slate-800">{item.deviceName || 'Office device'}</p>
                    <p className="break-all">{item.deviceId}</p>
                    <p>{formatIndianDateTime(item.createdAt, { fallback: '–' })}</p>
                  </div>
                  {action(item)}
                </div>
              </li>
            ))}
          </ul>
        )}

        {(loading || filteredCredentials.length === 0) && (
          <p className="px-4 py-12 text-center text-[13px] text-slate-500">
            {loading
              ? 'Loading…'
              : searchQuery.trim()
                ? 'Nothing matches your search.'
                : activeTab === 'PENDING'
                  ? 'Nothing is waiting for approval.'
                  : 'No staff member has set up a fingerprint on an office device yet.'}
          </p>
        )}
      </div>
    </div>
  );
}
