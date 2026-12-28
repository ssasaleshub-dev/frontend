import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, Eye, EyeOff, ChevronDown } from 'lucide-react';
import CallRecordingPlayer from '../components/calls/CallRecordingPlayer';
import DotsLoader from '../components/common/DotsLoader';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { getDisplayName, getRoleBadgeInfo, isAdmin as checkIsAdmin, isMarketing, isSuperAdmin } from '../utils/rbac';
import attendanceService, { StaffAttendanceRecord } from '../services/api/attendanceService';
import { useBiometricAttendance } from '../hooks/useBiometricAttendance';
import { BiometricSuccessModal } from '../components/biometrics/BiometricSuccessModal';
import { PhoneApprovalSheet } from '../components/biometrics/PhoneApprovalSheet';
import { AttendanceCard } from '../components/attendance/AttendanceCard';
import ReminderTonePicker from '../components/tones/ReminderTonePicker';
import NotificationAccessCard from '../components/NotificationAccessCard';
import AppearanceCard from '../components/AppearanceCard';
import StaffLeadVisibilityCard from '../components/StaffLeadVisibilityCard';
import LeadBackupCard from '../components/LeadBackupCard';
import { Capacitor } from '@capacitor/core';
import attendanceVerificationService, {
  AttendanceVerification,
  describeRequestSource,
} from '../services/api/attendanceVerificationService';
import fileService from '../services/api/fileService';
import authService from '../services/api/authService';
import callTrackingService, { type CallTrackingSettings } from '../services/callTrackingService';
import callLogsService, {
  formatCallDuration,
  formatCallDirectionLabel,
  formatCallStatusLabel,
  type CallLogDTO,
} from '../services/api/callLogsService';
import { formatIndianTime, formatIndianDateTime } from '../utils/dateTimeUtils';

export default function StaffProfile() {
  const { user, updateUserAvatar, updateUserProfile, logout } = useAuth();
  const { showAlert, showConfirm } = useAlert();
  const navigate = useNavigate();
  const isAdmin = checkIsAdmin(user);

  const displayName = getDisplayName(user);
  const badgeInfo = getRoleBadgeInfo(user);
  const userInitial = (displayName?.[0] || user?.login?.[0] || 'A').toUpperCase();
  const userId = user?.login || (user?.id ? String(user.id) : '');

  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  // Edit Profile State
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [showPersonalInfo, setShowPersonalInfo] = useState(false);
  const [showCallTracking, setShowCallTracking] = useState(true);
  // Wide screens: left menu picks which section shows on the right
  const [section, setSection] = useState<string>('personal');
  const [isWide, setIsWide] = useState<boolean>(
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 841px)').matches : true
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 841px)');
    const onChange = () => setIsWide(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const show = (id: string) => !isWide || section === id;
  const [editFullName, setEditFullName] = useState(displayName);
  const [editEmail, setEditEmail] = useState(user?.email || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Change Password State & Modal
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordStep, setPasswordStep] = useState<1 | 2>(1);
  const [currentPassword, setCurrentPassword] = useState('');
  const [passwordOtp, setPasswordOtp] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const otpInputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpCountdown, setOtpCountdown] = useState(0);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  // Call Tracking & Recording Sync Settings
  const isAndroidNative = callTrackingService.isAndroidNative();
  const [callSettings, setCallSettings] = useState<CallTrackingSettings>({
    folderUri: null,
    folderName: null,
    hasPhonePermission: false,
    hasAudioPermission: false,
    hasCallLogPermission: false,
    listenerStarted: false,
  });
  const [pickingFolder, setPickingFolder] = useState(false);
  const [requestingCallPerms, setRequestingCallPerms] = useState(false);
  const [offlineQueues, setOfflineQueues] = useState<{ pendingCalls: number; pendingRecordings: number }>({
    pendingCalls: 0,
    pendingRecordings: 0,
  });
  const [retryingOffline, setRetryingOffline] = useState(false);
  const [showCallHistoryModal, setShowCallHistoryModal] = useState(false);
  const [callHistoryLogs, setCallHistoryLogs] = useState<CallLogDTO[]>([]);
  const [loadingCallHistory, setLoadingCallHistory] = useState(false);

  const refreshCallTrackingState = async () => {
    const s = await callTrackingService.getSettings();
    setCallSettings(s);
    setOfflineQueues(callTrackingService.getOfflineQueueCounts());
  };

  useEffect(() => {
    refreshCallTrackingState();
    const onUpdate = () => setOfflineQueues(callTrackingService.getOfflineQueueCounts());
    // Back from the phone's settings
    const onVisible = () => document.visibilityState === 'visible' && refreshCallTrackingState();
    window.addEventListener('ssa-call-logs-updated', onUpdate);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('ssa-call-logs-updated', onUpdate);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const handlePickRecordingFolder = async () => {
    setPickingFolder(true);
    try {
      const res = await callTrackingService.pickRecordingFolder();
      if (!res?.cancelled && res?.folderUri) {
        await refreshCallTrackingState();
        showToast(`Folder set: ${res.folderName || 'Call Recordings'}`);
      }
    } catch (err: any) {
      showAlert({ title: 'Folder Picker', message: err?.message || 'Unable to select Call Recordings folder.' });
    } finally {
      setPickingFolder(false);
    }
  };

  const handleClearRecordingFolder = async () => {
    await callTrackingService.clearRecordingFolder();
    await refreshCallTrackingState();
    showToast('Recording folder cleared');
  };

  const handleRequestCallPermissions = async () => {
    // Google Play asks for this notice before the call log permission
    if ((await callTrackingService.getSettings()).needsCallLog) {
      const agreed = await showConfirm({
        title: 'Allow call tracking',
        message:
          'SSA CRM reads your call log when a call ends, also while the app is closed, to notice calls with your leads and ask you for the call status. Each new number is checked with the CRM server; only calls with leads are saved, with the call recording if one is found on the phone.',
        confirmText: 'Agree',
        cancelText: 'Not now',
      });
      if (!agreed) return;
    }
    setRequestingCallPerms(true);
    try {
      const res = await callTrackingService.requestPermissions();
      await refreshCallTrackingState();
      if (res.hasPhonePermission && res.hasAudioPermission && !res.needsCallLog) {
        showToast('Automatic call & recording detection enabled');
      } else if (res.hasPhonePermission) {
        showToast(res.needsCallLog ? 'Allow Call logs in Android Settings to get incoming calls' : 'Call tracking enabled (select recording folder manually if needed)');
      } else {
        showAlert({
          title: 'Permissions Needed',
          message: 'Please allow Phone and Audio/Music permissions in Android Settings for automatic call and recording sync.',
        });
      }
    } finally {
      setRequestingCallPerms(false);
    }
  };

  const handleRetryOfflineSync = async () => {
    setRetryingOffline(true);
    try {
      await callTrackingService.processOfflineQueues();
      setOfflineQueues(callTrackingService.getOfflineQueueCounts());
      showToast('Offline call queue synced');
    } finally {
      setRetryingOffline(false);
    }
  };

  const handleOpenCallHistory = async () => {
    setShowCallHistoryModal(true);
    setLoadingCallHistory(true);
    try {
      const list = isAdmin
        ? await callLogsService.getAllCallLogs(50, 0)
        : await callLogsService.getMyCallLogs();
      setCallHistoryLogs(list);
    } catch {
      setCallHistoryLogs([]);
    } finally {
      setLoadingCallHistory(false);
    }
  };

  useEffect(() => {
    let timer: any;
    if (otpCountdown > 0) {
      timer = setTimeout(() => setOtpCountdown((c) => c - 1), 1000);
    }
    return () => clearTimeout(timer);
  }, [otpCountdown]);

  // Toast message
  const [toastMessage, setToastMessage] = useState<string>('');
  const toastTimerRef = useRef<any>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(''), 2000);
  };

  // Keep fields synced
  useEffect(() => {
    if (user) {
      setEditFullName(getDisplayName(user));
      setEditEmail(user.email || '');
    }
  }, [user]);

  // Attendance state for staff (the calendar lives inside AttendanceCard)
  const [todayRecord, setTodayRecord] = useState<StaffAttendanceRecord | null>(null);
  const [history, setHistory] = useState<StaffAttendanceRecord[]>([]);
  const [loadingAttendance, setLoadingAttendance] = useState<boolean>(true);
  const [punching, setPunching] = useState<boolean>(false);

  const loadAttendance = async (force = false) => {
    if (!userId || isAdmin) return;
    setLoadingAttendance(true);
    try {
      if (force) {
        attendanceService.invalidateTodayCache(userId);
      }
      const [today, records] = await Promise.all([
        attendanceService.getTodayAttendance(userId, force).catch(() => null),
        attendanceService.getMyHistory(userId).catch(() => []),
      ]);
      if (today) setTodayRecord(today);
      if (Array.isArray(records)) setHistory(records);
    } catch (err) {
      console.warn('Failed loading attendance:', err);
    } finally {
      setLoadingAttendance(false);
    }
  };

  useEffect(() => {
    if (isAdmin || !userId) return;
    loadAttendance(true);

    const handleUpdate = () => loadAttendance(true);
    window.addEventListener('ssa_attendance_updated', handleUpdate);
    window.addEventListener('app:pull-to-refresh', handleUpdate);

    // While a check-in waits for the phone, useBiometricAttendance asks the server itself and stops when it is done
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadAttendance(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);

    return () => {
      window.removeEventListener('ssa_attendance_updated', handleUpdate);
      window.removeEventListener('app:pull-to-refresh', handleUpdate);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
    };
  }, [userId, isAdmin]);

  // Biometric Flow Hook
  const {
    biometricCred,
    enrollingBiometric,
    punching: punchingBiometric,
    successModal: checkInSuccessModal,
    closeSuccessModal,
    handleRegisterBiometric,
    handleBiometricCheckIn,
    phoneApproval,
    cancelPhoneApproval,
  } = useBiometricAttendance({
    userId,
    userName: displayName,
    userRole: badgeInfo.displayText,
    workMode: 'OFFICE',
    showToast,
    onSuccess: (res) => {
      if (res) {
        setTodayRecord(res);
      }
      loadAttendance(true);
    },
  });

  // In the app: a check-in started on the web that is waiting for this phone (in case the push was missed)
  const [pendingWebRequest, setPendingWebRequest] = useState<AttendanceVerification | null>(null);
  useEffect(() => {
    if (isAdmin || !userId || !Capacitor.isNativePlatform()) return;
    let active = true;
    const check = () =>
      attendanceVerificationService
        .getPending()
        .then((p) => active && setPendingWebRequest(p && p.source === 'WEB' ? p : null))
        .catch(() => { });
    check();
    const timer = setInterval(check, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isAdmin, userId]);

  const handleCheckIn = async () => {
    await handleBiometricCheckIn();
  };

  const handleCheckOut = async () => {
    if (!userId) return;
    setPunching(true);
    try {
      const res = await attendanceService.checkOut({ userId });
      setTodayRecord(res);
      showToast('Checked out successfully!');
      loadAttendance();
    } catch (err: any) {
      showAlert({ title: 'Profile', message: `Check-out failed: ${err?.message || 'Server error'}` });
    } finally {
      setPunching(false);
    }
  };

  // Avatar Photo Upload
  const handleAvatarSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please select an image file (PNG, JPG, WebP).');
      return;
    }

    setAvatarUploading(true);
    try {
      const res = await fileService.uploadFile(file, 'avatars');
      if (res?.url) {
        await updateUserAvatar(res.url);
        showToast('Photo updated');
      }
    } catch (err: any) {
      showToast(`Upload failed: ${err?.message || 'Server error'}`);
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  // Save Profile Details
  const handleSaveProfile = async () => {
    const nameTrimmed = editFullName.trim();
    const emailTrimmed = editEmail.trim();

    if (!nameTrimmed || !/^\S+@\S+$/.test(emailTrimmed)) {
      showToast('Enter a valid name and email');
      return;
    }

    setSavingProfile(true);
    const parts = nameTrimmed.split(/\s+/);
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ') || '';

    try {
      if (updateUserProfile) {
        await updateUserProfile({
          firstName,
          lastName,
          email: emailTrimmed,
        });
      } else {
        await authService.updateAccount({
          ...user,
          firstName,
          lastName,
          email: emailTrimmed,
        });
      }
      setIsEditingProfile(false);
      showToast('Profile updated');
    } catch (err: any) {
      showToast(err?.message || 'Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  };

  // Step 1: Validate passwords and request email OTP to go to Step 2
  const handleProceedToOtp = async () => {
    setPasswordError('');
    if (!currentPassword) {
      setPasswordError('Enter your current password');
      return;
    }
    if (newPassword.length < 4) {
      setPasswordError('New password must be at least 4 characters');
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError('New password must be different from current password');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match');
      return;
    }

    setSendingOtp(true);
    try {
      await authService.requestChangePasswordOtp();
      setOtpSent(true);
      setOtpCountdown(60);
      setPasswordStep(2);
      setPasswordOtp('');
      setOtpDigits(['', '', '', '', '', '']);
      setTimeout(() => {
        otpInputsRef.current[0]?.focus();
      }, 100);
    } catch (err: any) {
      const data = err?.response?.data || err?.data;
      const msg = data?.title || data?.message || err?.message || 'Failed to send OTP to email';
      setPasswordError(msg);
    } finally {
      setSendingOtp(false);
    }
  };

  const handleOtpDigitChange = (index: number, val: string) => {
    setPasswordError('');
    const clean = val.replace(/\D/g, '');
    if (clean.length > 1) {
      const newDigits = [...otpDigits];
      for (let i = 0; i < 6; i++) {
        newDigits[i] = clean[i] || '';
      }
      setOtpDigits(newDigits);
      setPasswordOtp(newDigits.join(''));
      const nextIdx = Math.min(clean.length, 5);
      otpInputsRef.current[nextIdx]?.focus();
      return;
    }

    const digit = clean.slice(-1);
    const newDigits = [...otpDigits];
    newDigits[index] = digit;
    setOtpDigits(newDigits);
    setPasswordOtp(newDigits.join(''));

    if (digit && index < 5) {
      otpInputsRef.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputsRef.current[index - 1]?.focus();
    }
  };

  // Step 2: Resend OTP
  const handleResendOtp = async () => {
    setPasswordError('');
    setSendingOtp(true);
    try {
      await authService.requestChangePasswordOtp();
      setOtpCountdown(60);
      showToast('Verification code resent to your email');
    } catch (err: any) {
      const data = err?.response?.data || err?.data;
      const msg = data?.title || data?.message || err?.message || 'Failed to resend OTP';
      setPasswordError(msg);
    } finally {
      setSendingOtp(false);
    }
  };

  // Step 2: Submit Password Change with verified OTP
  const handleSubmitPassword = async () => {
    setPasswordError('');
    if (!passwordOtp || passwordOtp.trim().length !== 6) {
      setPasswordError('Please enter the 6-digit OTP code sent to your email');
      return;
    }

    setPasswordLoading(true);
    try {
      await authService.changePassword(currentPassword, newPassword, passwordOtp);
      handleClosePasswordModal();
      showToast('Password updated successfully');
    } catch (err: any) {
      const data = err?.response?.data || err?.data;
      let msg = 'Failed to update password';
      if (data?.title && (data?.title.includes('OTP') || data?.title.includes('verification'))) {
        msg = data.title;
      } else if (data?.type?.includes('invalid-password') || data?.detail?.toLowerCase()?.includes('incorrect password')) {
        msg = 'Incorrect current password. Please go back and check your password.';
      } else if (data?.detail && typeof data.detail === 'string' && !data.detail.startsWith('error.')) {
        msg = data.detail;
      } else if (data?.message && typeof data.message === 'string' && !data.message.startsWith('error.')) {
        msg = data.message;
      } else if (err?.message && !err.message.startsWith('error.')) {
        msg = err.message;
      } else if (err?.response?.status === 400) {
        msg = 'Invalid OTP or incorrect password. Please check your inputs.';
      }
      setPasswordError(msg);
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleClosePasswordModal = () => {
    setShowPasswordModal(false);
    setPasswordStep(1);
    setCurrentPassword('');
    setPasswordOtp('');
    setOtpDigits(['', '', '', '', '', '']);
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setPasswordError('');
    setOtpSent(false);
  };

  const handleLogout = () => {
    showToast('Signing out…');
    setTimeout(() => {
      logout();
      navigate('/login');
    }, 400);
  };



  return (
    <div className="crm-p" id="crmP">
      <div className="layout">
        {/* Left Profile Card */}
        <aside className="card me">
          <div className="avw">
            <div className="av" id="av">
              {avatarUploading ? (
                <DotsLoader size="sm" />
              ) : user?.imageUrl ? (
                <img src={user.imageUrl} alt={displayName} />
              ) : (
                userInitial
              )}
            </div>
            <button
              type="button"
              className="cam"
              id="cam"
              onClick={() => avatarInputRef.current?.click()}
              aria-label="Change photo"
              title="Change photo"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                <circle cx="12" cy="13" r="3.5" />
              </svg>
            </button>
            <input
              type="file"
              ref={avatarInputRef}
              onChange={handleAvatarSelect}
              accept="image/*"
              hidden
            />
          </div>

          <h1 id="hn">{displayName}</h1>
          <p id="he">{user?.email || 'admin@localhost'}</p>

          <div className="chips">
            <span
              className="chip cursor-pointer hover:bg-slate-200 transition"
              onClick={() => {
                navigator.clipboard?.writeText(userId);
                showToast(`Copied @${userId} to clipboard`);
              }}
              title="Click to copy username"
            >
              @{userId}
            </span>
          </div>

          {isWide && (
            <nav className="mt-4 border-t border-[#e3e6ea] pt-2 text-left" aria-label="Profile sections">
              {([
                ['personal', 'Personal Information'],
                ...(!isAdmin ? [['attendance', 'Attendance']] : []),
                ...(!isMarketing(user) ? [['calls', 'Call Tracking & Recordings']] : []),
                ['notifications', 'Notifications'],
                ['appearance', 'Appearance'],
                ...(isAdmin ? [['visibility', 'Lead visibility']] : []),
                ...(isSuperAdmin(user) ? [['backup', 'Daily lead backup']] : []),
                ['tone', 'Reminder tone'],
                ['security', 'Security'],
              ] as [string, string][]).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  className={`block w-full rounded-md px-3 py-2.5 text-left text-[14px] cursor-pointer ${
                    section === id ? 'bg-[#e7f0ff] font-semibold text-[#0866ff]' : 'text-[#172B4D] hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={handleLogout}
                className="mt-1 block w-full rounded-md px-3 py-2.5 text-left text-[14px] font-medium text-red-600 hover:bg-red-50 cursor-pointer"
              >
                Sign out
              </button>
              <div className="px-3 pt-1 text-[12px] text-slate-400">v1.0.67</div>
            </nav>
          )}

          <div className="links">
            {isAdmin ? (
              <>
                <a
                  href="#weekly-report"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/weekly-report');
                  }}
                  data-t="Opening Weekly Report…"
                >
                  <div>
                    Weekly Report
                    <small>Leads by source, Sunday to Saturday</small>
                  </div>
                  <span style={{ color: 'var(--blue)' }}>›</span>
                </a>
                <a
                  href="#attendance"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/attendance');
                  }}
                  data-t="Opening Staff Attendance…"
                >
                  <div>
                    Staff Attendance
                    <small>Daily register &amp; roster records</small>
                  </div>
                  <span style={{ color: 'var(--blue)' }}>›</span>
                </a>
                {isSuperAdmin(user) && (
                  <a
                    href="#staff"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/users');
                    }}
                    data-t="Opening User Management…"
                  >
                    <div>
                      User Management
                      <small>Users, biometric approvals &amp; notification log</small>
                    </div>
                    <span style={{ color: 'var(--blue)' }}>›</span>
                  </a>
                )}
              </>
            ) : null}
          </div>
        </aside>

        {/* Right Main Column */}
        <main>
          {/* Section 1: Personal Information */}
          {show('personal') && (
          <>
          <section className="card sec">
            <div
              className="hd"
              style={{ cursor: isWide ? 'default' : 'pointer', borderBottom: (isWide || showPersonalInfo) ? undefined : 'none' }}
              onClick={() => !isWide && !isEditingProfile && setShowPersonalInfo((open) => !open)}
            >
              <h3>Personal Information</h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                {(isWide || showPersonalInfo) && !isEditingProfile && (
                  <button
                    type="button"
                    className="lk"
                    id="ed"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsEditingProfile(true);
                    }}
                  >
                    Edit
                  </button>
                )}
                {!isEditingProfile && !isWide && (
                  <button type="button" className="lk" aria-expanded={showPersonalInfo} aria-label="Show personal information">
                    <ChevronDown
                      size={18}
                      style={{ transform: showPersonalInfo ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}
                    />
                  </button>
                )}
              </div>
            </div>

            {(isWide || showPersonalInfo) && (
            <div className="fl">
              <div className="f">
                <label>Full name</label>
                {!isEditingProfile ? (
                  <span id="vn">{displayName}</span>
                ) : (
                  <input
                    id="in"
                    type="text"
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    placeholder="Full name"
                  />
                )}
              </div>

              <div className="f">
                <label>Email address</label>
                {!isEditingProfile ? (
                  <span id="ve">{user?.email || 'admin@localhost'}</span>
                ) : (
                  <input
                    id="ie"
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="Email address"
                  />
                )}
              </div>

              <div className="f">
                <label>Login username</label>
                <span>
                  @{userId}
                </span>
              </div>

              <div className="f">
                <label>Assigned department</label>
                <span>{badgeInfo.deskTitle || (isAdmin ? 'Super Administrator' : 'Staff Counselor')}</span>
              </div>
            </div>
            )}

            <div className={`bar ${isEditingProfile ? 'show' : ''}`} id="bar">
              <button
                type="button"
                className="b p"
                id="sv"
                onClick={handleSaveProfile}
                disabled={savingProfile}
              >
                {savingProfile ? 'Saving…' : 'Save'}
              </button>
              <button
                type="button"
                className="b"
                id="cx"
                onClick={() => {
                  setIsEditingProfile(false);
                  setEditFullName(displayName);
                  setEditEmail(user?.email || '');
                }}
              >
                Cancel
              </button>
            </div>
          </section>

          </>
          )}
          {/* Section 1.5: Attendance (non-admin staff) */}
          {show('attendance') && !isAdmin && (
          <>
          {!isAdmin && pendingWebRequest && (
            <button
              type="button"
              onClick={() => navigate(`/attendance/verify/${pendingWebRequest.id}`)}
              className="w-full text-left bg-white rounded-2xl border border-black/[0.06] px-4 py-3.5 mb-3 flex items-center gap-3 active:bg-[#f2f2f7] cursor-pointer"
            >
              <span className="w-2 h-2 rounded-full bg-[#007aff] shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-[#1c1c1e]">Approve your check-in</p>
                <p className="text-[13px] text-[#8e8e93] truncate">
                  Requested from {describeRequestSource(pendingWebRequest.requestedFrom)}
                </p>
              </div>
              <span className="text-[#c7c7cc] text-xl leading-none">›</span>
            </button>
          )}
          {!isAdmin && (
            <div style={{ marginBottom: 16 }}>
              <AttendanceCard
                todayRecord={todayRecord}
                history={history}
                credential={biometricCred}
                isNativeApp={Capacitor.isNativePlatform()}
                enrolling={enrollingBiometric}
                checkingIn={punchingBiometric}
                checkingOut={punching}
                onRegister={handleRegisterBiometric}
                onCheckIn={handleCheckIn}
                onCheckOut={handleCheckOut}
              />
            </div>
          )}

          </>
          )}
          {/* Section 1.8: Call Tracking & Recording Sync */}
          {show('calls') && !isMarketing(user) && (
          <>
          <section className="card sec">
            <div
              className="hd"
              style={{ cursor: isWide ? 'default' : 'pointer', borderBottom: (isWide || showCallTracking) ? undefined : 'none' }}
              onClick={() => !isWide && setShowCallTracking((open) => !open)}
            >
              <h3>Call Tracking &amp; Recordings</h3>
              {!isWide && <button type="button" className="lk" aria-expanded={showCallTracking} aria-label="Show call tracking">
                <ChevronDown
                  size={18}
                  style={{ transform: showCallTracking ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}
                />
              </button>}
            </div>

            {(isWide || showCallTracking) && (
            <>
            {isAndroidNative && (
              <>
                <div className="row">
                  <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                    <b>Auto Call &amp; Recording Detection</b>
                    <small>
                      {callSettings.hasPhonePermission && callSettings.hasAudioPermission && !callSettings.needsCallLog
                        ? 'Auto-detects calls & matches recordings by phone number'
                        : callSettings.hasPhonePermission && callSettings.needsCallLog
                        ? 'Allow Call logs to be asked about calls your leads make to you'
                        : callSettings.hasPhonePermission
                        ? 'Phone active · enable Audio access for auto-recording'
                        : 'Allow Phone & Audio access for automatic call & recording sync'}
                    </small>
                  </div>
                  {callSettings.hasPhonePermission && callSettings.hasAudioPermission && !callSettings.needsCallLog ? (
                    <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded">
                      Auto Active
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="b"
                      disabled={requestingCallPerms}
                      onClick={handleRequestCallPermissions}
                      style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                    >
                      {requestingCallPerms ? 'Enabling...' : 'Enable Auto'}
                    </button>
                  )}
                </div>

                {callSettings.hasCallLogPermission && (
                  <div className="row">
                    <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                      <b>Popup After Call</b>
                      <small>
                        {callSettings.canShowPopup
                          ? 'Opens by itself after a call with a lead. On Xiaomi, Oppo, Vivo and Realme also allow “Open new windows while running in the background”'
                          : 'Allow “Display over other apps” to be asked right after the call. Without it you get a notification'}
                      </small>
                    </div>
                    {callSettings.canShowPopup ? (
                      <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded">
                        Allowed
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="b"
                        onClick={() => callTrackingService.openPopupSettings()}
                        style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                      >
                        Allow
                      </button>
                    )}
                  </div>
                )}

                <div className="row">
                  <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                    <b>Call Recordings Folder (Manual Fallback)</b>
                    <small style={{ display: 'block', overflowWrap: 'anywhere' }}>
                      {callSettings.folderUri
                        ? `Selected: ${callSettings.folderName || 'Call Recordings'}`
                        : 'Optional: pick folder manually if auto-detection fails on your phone'}
                    </small>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap' }}>
                    {callSettings.folderUri && (
                      <button
                        type="button"
                        className="b"
                        onClick={handleClearRecordingFolder}
                        style={{ whiteSpace: 'nowrap' }}
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      className="b"
                      disabled={pickingFolder}
                      onClick={handlePickRecordingFolder}
                      style={{ whiteSpace: 'nowrap' }}
                    >
                      {pickingFolder ? 'Opening...' : callSettings.folderUri ? 'Change' : 'Choose Folder'}
                    </button>
                  </div>
                </div>

                {(offlineQueues.pendingCalls > 0 || offlineQueues.pendingRecordings > 0) && (
                  <div className="row">
                    <div style={{ minWidth: 0, flex: '1 1 180px' }}>
                      <b>Offline Sync Queue</b>
                      <small>
                        {offlineQueues.pendingCalls} call(s), {offlineQueues.pendingRecordings} recording(s) waiting
                      </small>
                    </div>
                    <button
                      type="button"
                      className="b"
                      disabled={retryingOffline}
                      onClick={handleRetryOfflineSync}
                      style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                    >
                      {retryingOffline ? 'Syncing...' : 'Retry Sync'}
                    </button>
                  </div>
                )}
              </>
            )}

            <div
              className="row"
              style={{ cursor: 'pointer' }}
              onClick={handleOpenCallHistory}
            >
              <div style={{ minWidth: 0, flex: '1 1 180px' }}>
                <b>{isAdmin ? 'Team Call History' : 'My Call History'}</b>
                <small>View recent calls &amp; listen to synced recordings</small>
              </div>
              <button
                type="button"
                className="b"
                style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenCallHistory();
                }}
              >
                View Calls
              </button>
            </div>
            </>
            )}
          </section>

          </>
          )}
          {show('notifications') && <NotificationAccessCard />}

          {show('appearance') && <AppearanceCard alwaysOpen={isWide} />}

          {isAdmin && show('visibility') && <StaffLeadVisibilityCard alwaysOpen={isWide} />}

          {isSuperAdmin(user) && show('backup') && <LeadBackupCard alwaysOpen={isWide} />}

          {show('tone') && (
          <>
          {/* Reminder notification sound */}
          <div style={{ marginBottom: 16 }}>
            <ReminderTonePicker />
          </div>

          </>
          )}
          {show('security') && (
          <>
          {/* Section 2: Security & Password */}
          <section className="card sec">
            <div className="hd">
              <h3>Security</h3>
            </div>
            <div
              className="row"
              style={{ cursor: 'pointer' }}
              onClick={() => setShowPasswordModal(true)}
            >
              <div style={{ minWidth: 0, flex: '1 1 180px' }}>
                <b>Password</b>
                <small>Change your login password</small>
              </div>
              <button
                type="button"
                className="b"
                id="pw"
                style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowPasswordModal(true);
                }}
              >
                Change
              </button>
            </div>
          </section>

          </>
          )}
          {/* Section 3: Sign Out & Version */}
          {!isWide && (
          <section className="card sec">
            <div className="out">
              <button
                type="button"
                id="so"
                onClick={handleLogout}
              >
                Sign out
              </button>
              <span>v1.0.67</span>
            </div>
          </section>
          )}
        </main>
      </div>

      {/* Change Password Dialog Modal - Clean 2-Step Flow */}
      {showPasswordModal && (
      <div
        className="ov show"
        id="ov"
        onClick={(e) => {
          if (e.target === e.currentTarget) handleClosePasswordModal();
        }}
      >
        {passwordStep === 1 ? (
          /* STEP 1: Enter Current & New Passwords */
          <div className="md" role="dialog" aria-modal="true" style={{ borderRadius: '14px', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid var(--line)' }}>
              <div>
                <h3 style={{ margin: 0, padding: 0, fontSize: '16px', fontWeight: 700, border: 'none' }}>Change password</h3>
              </div>
              <button
                type="button"
                onClick={handleClosePasswordModal}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '20px', color: 'var(--muted)', padding: '4px', lineHeight: 1 }}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div className="bd" style={{ padding: '20px', display: 'grid', gap: '14px' }}>
              <label>
                Current password
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    id="p0"
                    type={showCurrentPassword ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder="Enter current password"
                    autoFocus
                    style={{ paddingRight: '42px', width: '100%' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPassword((prev) => !prev)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#94a3b8',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '4px',
                    }}
                    title={showCurrentPassword ? 'Hide password' : 'Show password'}
                  >
                    {showCurrentPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>
              <label>
                New password
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    id="p1"
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="At least 4 characters"
                    style={{ paddingRight: '42px', width: '100%' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#94a3b8',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '4px',
                    }}
                    title={showNewPassword ? 'Hide password' : 'Show password'}
                  >
                    {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>
              <label>
                Confirm new password
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    id="p2"
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Re-enter new password"
                    style={{ paddingRight: '42px', width: '100%' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#94a3b8',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '4px',
                    }}
                    title={showConfirmPassword ? 'Hide password' : 'Show password'}
                  >
                    {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>

              {passwordError && (
                <div className="err" id="pe" style={{ color: '#ef4444', fontSize: '12px', fontWeight: 500 }}>
                  {passwordError}
                </div>
              )}
            </div>

            <div className="ft" style={{ padding: '14px 20px', borderTop: '1px solid var(--line)', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="b"
                id="pc"
                onClick={handleClosePasswordModal}
              >
                Cancel
              </button>
              <button
                type="button"
                className="b p"
                id="ps_next"
                onClick={handleProceedToOtp}
                disabled={sendingOtp}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                {sendingOtp ? 'Sending code…' : 'Next: Verify OTP →'}
              </button>
            </div>
          </div>
        ) : (
          /* STEP 2: Minimalist 6-Box OTP Verification (Matching User Reference) */
          <div className="md" role="dialog" aria-modal="true" style={{ maxWidth: '380px', borderRadius: '18px', overflow: 'hidden', padding: '28px 24px 20px 24px', background: 'var(--field-bg, #ffffff)', boxShadow: '0 20px 40px rgba(0,0,0,0.12)' }}>
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: '0 0 6px 0', fontSize: '18px', fontWeight: 700, color: 'var(--color-slate-900, #0f172a)', border: 'none', padding: 0 }}>
                Verification Code
              </h3>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--color-slate-500, #64748b)', lineHeight: 1.4 }}>
                Enter the 6-digit code sent to<br />
                <strong style={{ color: 'var(--color-slate-900, #0f172a)' }}>{user?.email || 'your email'}</strong>
              </p>
            </div>

            {/* 6 Individual Rounded Digit Boxes (Exact match to user's screenshot) */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginBottom: '22px' }}>
              {otpDigits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    otpInputsRef.current[idx] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                  onPaste={(e) => {
                    e.preventDefault();
                    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                    const newDigits = [...otpDigits];
                    for (let i = 0; i < 6; i++) {
                      newDigits[i] = pasted[i] || '';
                    }
                    setOtpDigits(newDigits);
                    setPasswordOtp(newDigits.join(''));
                    const nextIdx = Math.min(pasted.length, 5);
                    otpInputsRef.current[nextIdx]?.focus();
                  }}
                  autoFocus={idx === 0}
                  style={{
                    width: '44px',
                    height: '50px',
                    textAlign: 'center',
                    fontSize: '22px',
                    fontWeight: 700,
                    color: 'var(--color-slate-900, #0f172a)',
                    background: 'var(--field-bg, #ffffff)',
                    border: digit ? '2px solid #007aff' : '1.5px solid var(--color-slate-300, #cbd5e1)',
                    borderRadius: '10px',
                    outline: 'none',
                    transition: 'all 0.15s ease',
                    boxShadow: digit ? '0 0 0 3px rgba(0, 122, 255, 0.12)' : 'none',
                  }}
                />
              ))}
            </div>

            {passwordError && (
              <div style={{ marginBottom: '14px', textAlign: 'center', color: '#ef4444', fontSize: '12px', fontWeight: 500 }}>
                {passwordError}
              </div>
            )}

            {/* Clean Full-Width Action Button (Just like user's reference) */}
            <button
              type="button"
              onClick={handleSubmitPassword}
              disabled={passwordLoading || passwordOtp.length !== 6}
              style={{
                width: '100%',
                padding: '13px',
                borderRadius: '12px',
                fontSize: '15px',
                fontWeight: 600,
                background: passwordOtp.length === 6 ? '#007aff' : '#e2e8f0',
                color: passwordOtp.length === 6 ? '#ffffff' : '#94a3b8',
                border: 'none',
                cursor: passwordOtp.length === 6 && !passwordLoading ? 'pointer' : 'not-allowed',
                transition: 'all 0.2s',
                boxShadow: passwordOtp.length === 6 ? '0 4px 12px rgba(0, 122, 255, 0.25)' : 'none',
              }}
            >
              {passwordLoading ? 'Verifying…' : 'Verify Code'}
            </button>

            {/* Clean Footer Navigation (Just like user's reference) */}
            <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  setPasswordStep(1);
                  setPasswordError('');
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--color-slate-500, #64748b)',
                  fontSize: '13px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  padding: '4px',
                }}
              >
                Cancel
              </button>

              <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                Didn't receive code?{' '}
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={otpCountdown > 0 || sendingOtp}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: otpCountdown > 0 ? '#94a3b8' : '#007aff',
                    fontWeight: 600,
                    cursor: otpCountdown > 0 ? 'default' : 'pointer',
                    padding: 0,
                  }}
                >
                  {sendingOtp ? 'Resending…' : otpCountdown > 0 ? `Resend in ${otpCountdown}s` : 'Resend Code'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      )}

      {/* Web check-in waiting for approval on the phone */}
      <PhoneApprovalSheet expiresAt={phoneApproval?.expiresAt ?? null} onCancel={cancelPhoneApproval} />

      {/* Biometric Confirmation Modal */}
      <BiometricSuccessModal
        isOpen={Boolean(checkInSuccessModal?.isOpen)}
        onClose={closeSuccessModal}
        userName={displayName}
        userId={userId}
        timestamp={checkInSuccessModal?.timestamp || ''}
        deviceId={checkInSuccessModal?.deviceName}
      />

      {/* Call History & Recordings Modal */}
      {showCallHistoryModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setShowCallHistoryModal(false)}
        >
          <div
            className="bg-white w-full sm:max-w-lg max-h-[86vh] rounded-t-xl sm:rounded-lg shadow-lg border-t sm:border border-slate-200 flex flex-col overflow-hidden"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-semibold text-slate-900 m-0">
                {isAdmin ? 'Team Call History' : 'My Recent Calls'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCallHistoryModal(false)}
                className="px-2 py-0.5 text-slate-400 hover:text-slate-600 text-lg leading-none cursor-pointer"
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {loadingCallHistory ? (
                <div className="py-10 text-center text-xs text-slate-500">Loading call history...</div>
              ) : callHistoryLogs.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-slate-500">
                  No call logs recorded yet.
                </div>
              ) : (
                callHistoryLogs.map((log) => (
                  <div key={log.id} className="p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {log.leadName || log.phoneNumber}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatCallDirectionLabel(log.direction)} · {formatCallStatusLabel(log.status || 'LOGGED')} · {formatCallDuration(log.durationSeconds)}
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-500 shrink-0">
                        {(log.endedAt || log.startedAt) ? formatIndianDateTime((log.endedAt || log.startedAt) as string) : ''}
                      </span>
                    </div>
                    {log.notes && <p className="text-xs text-slate-700 m-0">{log.notes}</p>}
                    {log.recordingUrl && (
                      <CallRecordingPlayer
                        callLogId={log.id}
                        recordingUrl={log.recordingUrl}
                        leadId={log.leadId}
                        className="flex items-center gap-2 mt-1"
                        playerClassName="flex-1"
                        onDeleted={(deletedId) =>
                          setCallHistoryLogs((prev) =>
                            prev.map((l) =>
                              String(l.id) === String(deletedId) ? { ...l, recordingUrl: null } : l
                            )
                          )
                        }
                      />
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      <div className={`toast ${toastMessage ? 'show' : ''}`} id="toast">
        {toastMessage}
      </div>
    </div>
  );
}
