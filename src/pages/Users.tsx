import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  UserPlus,
  RefreshCw,
  Mail,
  CheckCircle2,
  Trash2,
  Edit2,
  X,
  AlertCircle,
  Eye,
  EyeOff,
  Users as UsersIcon,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import adminService, { type CreateUserData } from '../services/api/adminService';
import ReminderToneManager from '../components/tones/ReminderToneManager';
import { SkeletonBlock, SkeletonCircle } from '../components/common/SkeletonLoader';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { LEAD_CATEGORIES, USER_ROLES } from '../config/constants';
import { categoriesOfRoles, isSuperAdmin } from '../utils/rbac';
import type { User } from '../types';

/** Admin (sees everything), any number of lead categories, or support staff under one staff member. */
function RolePicker({
  value,
  error,
  onChange,
  staff,
  staffLogin,
  onStaff,
}: {
  value: string[];
  error?: string;
  onChange: (roles: string[]) => void;
  /** Who a support staff can work under; left out when the signed-in user may not make support staff */
  staff?: User[];
  staffLogin: string;
  onStaff: (login: string) => void;
}) {
  const support = value.includes(USER_ROLES.SUPPORT_STAFF);
  const admin = value.includes(USER_ROLES.ADMIN);
  const toggle = (role: string) => onChange(value.includes(role) ? value.filter((r) => r !== role) : [...value, role]);
  const categoryRoles: string[] = LEAD_CATEGORIES.map((c) => c.role);
  const toggleAdmin = () =>
    onChange(admin ? value.filter((r) => r !== USER_ROLES.ADMIN) : [...value.filter((r) => !categoryRoles.includes(r)), USER_ROLES.ADMIN]);

  const row = 'flex items-center gap-2.5 px-3 h-9 min-w-0 text-[13px] text-[#1c1c1e] cursor-pointer select-none';
  const box = 'w-4 h-4 shrink-0 accent-[#007aff] cursor-pointer';

  return (
    <div className="space-y-1.5">
      <div className={`rounded-lg bg-white ring-1 ring-inset ${error ? 'ring-[#ff3b30]' : 'ring-slate-300'}`}>
        {!support && (
          <label className={row}>
            <input type="checkbox" checked={admin} onChange={toggleAdmin} className={box} />
            Admin (all leads)
          </label>
        )}
        {staff && !admin && (
          <label className={`${row} ${support ? '' : 'border-t border-slate-200'}`}>
            <input type="checkbox" checked={support} onChange={() => onChange(support ? [] : [USER_ROLES.SUPPORT_STAFF])} className={box} />
            Support staff
          </label>
        )}
        {support && (
          <div className="border-t border-slate-200 p-3">
            <p className="mb-1 text-[12px] text-slate-600">Works under</p>
            <select aria-label="Works under" value={staffLogin} onChange={(e) => onStaff(e.target.value)} className="ios-input w-full">
              <option value="">Pick a staff member</option>
              {(staff || []).map((s) => (
                <option key={s.login} value={s.login}>
                  {`${s.firstName || ''} ${s.lastName || ''}`.trim() || s.login}
                </option>
              ))}
            </select>
          </div>
        )}
        {!admin && !support && (
          <div className="grid grid-cols-2 border-t border-slate-200 py-1">
            {LEAD_CATEGORIES.map((c) => (
              <label key={c.role} className={`${row} last:col-span-2`}>
                <input type="checkbox" checked={value.includes(c.role)} onChange={() => toggle(c.role)} className={box} />
                <span className="truncate">{c.label}</span>
              </label>
            ))}
          </div>
        )}
      </div>
      {error && <p className="text-[11px] font-medium text-[#ff3b30]">{error}</p>}
    </div>
  );
}

export default function Users() {
  const { user: currentUser } = useAuth();
  const { showAlert } = useAlert();
  // Only the super admin makes, changes and removes support staff
  const superAdmin = isSuperAdmin(currentUser);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string>('');
  const hasLoadedRef = useRef<boolean>(false);

  // Pagination state (default: page=0, size=20, sort=id,desc)
  const [page, setPage] = useState<number>(0);
  const pageSize = 20;

  // Modals state
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deletingUser, setDeletingUser] = useState<User | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string>('');
  const [fieldErrors, setFieldErrors] = useState<{
    login?: string;
    email?: string;
    password?: string;
    authorities?: string;
  }>({});
  const [showPassword, setShowPassword] = useState<boolean>(false);

  // Form state
  const initialFormState: CreateUserData = {
    login: '',
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    authorities: [],
    activated: true,
    langKey: 'en',
  };

  const [formData, setFormData] = useState<CreateUserData>(initialFormState);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res: any = await adminService.getUsers(0, 100, 'id,desc');
      const list = Array.isArray(res) ? res : res?.content || [];
      setUsers(list);
    } catch (err: any) {
      setError(
        err?.message ||
          'Failed to load user directory. Please verify your administrative permissions.'
      );
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true;
      fetchUsers();
    }
  }, [fetchUsers]);

  // Auto-dismiss success notification
  useEffect(() => {
    if (successToast) {
      const timer = setTimeout(() => setSuccessToast(''), 4500);
      return () => clearTimeout(timer);
    }
  }, [successToast]);

  const openCreateModal = () => {
    setFormData(initialFormState);
    setModalError('');
    setFieldErrors({});
    setShowPassword(false);
    setShowAddModal(true);
  };

  const openEditModal = (targetUser: User) => {
    setEditingUser(targetUser);
    // The super admin role is not editable here; the server keeps it on save
    const existingRoles = (targetUser.authorities || []).filter((r) => r !== USER_ROLES.SUPER_ADMIN);
    setFormData({
      login: targetUser.login || '',
      firstName: targetUser.firstName || '',
      lastName: targetUser.lastName || '',
      email: targetUser.email || '',
      password: '',
      authorities: existingRoles,
      activated: targetUser.activated !== undefined ? targetUser.activated : true,
      langKey: targetUser.langKey || 'en',
      staffLogin: targetUser.staffLogin || '',
    });
    setModalError('');
    setFieldErrors({});
    setShowPassword(false);
  };

  const handleRolesChange = (roles: string[]) => {
    setFormData((prev) => ({ ...prev, authorities: roles }));
    if (fieldErrors.authorities) {
      setFieldErrors((prev) => ({ ...prev, authorities: undefined }));
    }
  };

  const isSupport = (u: User) => !!u.authorities?.includes(USER_ROLES.SUPPORT_STAFF);
  const canManage = (u: User) => superAdmin || !isSupport(u);

  // Active staff members who are not admins can have support staff
  const supervisors = superAdmin
    ? users.filter(
        (u) =>
          u.activated &&
          !isSupport(u) &&
          u.login !== editingUser?.login &&
          !u.authorities?.some((r) => r === USER_ROLES.ADMIN || r === USER_ROLES.SUPER_ADMIN) &&
          categoriesOfRoles(u.authorities).length > 0
      )
    : undefined;

  const rolePicker = (
    <RolePicker
      value={formData.authorities || []}
      error={fieldErrors.authorities}
      onChange={handleRolesChange}
      staff={supervisors}
      staffLogin={formData.staffLogin || ''}
      onStaff={(login) => {
        setFormData((prev) => ({ ...prev, staffLogin: login }));
        setFieldErrors((prev) => ({ ...prev, authorities: undefined }));
      }}
    />
  );
  const support = !!formData.authorities?.includes(USER_ROLES.SUPPORT_STAFF);

  // Client-side validation helper
  const validateForm = (isCreate: boolean = true): boolean => {
    const errors: { login?: string; email?: string; password?: string; authorities?: string } = {};

    const cleanLogin = (formData.login || '').trim().toLowerCase();
    if (!cleanLogin) {
      errors.login = 'Username is required.';
    } else if (cleanLogin.length < 1 || cleanLogin.length > 50) {
      errors.login = 'Username must be between 1 and 50 characters.';
    } else if (!/^[a-zA-Z0-9_.-]+$/.test(cleanLogin)) {
      errors.login = 'Only letters, numbers, dot, underscore, and dash are allowed.';
    }

    const cleanEmail = (formData.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      errors.email = 'Email address is required.';
    } else if (cleanEmail.length < 5 || cleanEmail.length > 254) {
      errors.email = 'Email must be between 5 and 254 characters.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errors.email = 'Please enter a valid email format (e.g. name@domain.com).';
    }

    if (isCreate && formData.password && formData.password.length > 0) {
      if (formData.password.length < 4 || formData.password.length > 100) {
        errors.password = 'Password must be between 4 and 100 characters.';
      }
    }

    const roles = formData.authorities || [];
    if (roles.includes(USER_ROLES.SUPPORT_STAFF)) {
      if (!formData.staffLogin) errors.authorities = 'Pick the staff member they work under.';
    } else if (!roles.includes(USER_ROLES.ADMIN) && categoriesOfRoles(roles).length === 0) {
      errors.authorities = 'Pick at least one category, or Admin.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCreateUser = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setModalError('');

    if (!validateForm(true)) {
      return;
    }

    setSubmitting(true);

    try {
      const payload: CreateUserData = {
        login: formData.login.trim().toLowerCase(),
        firstName: formData.firstName?.trim() || '',
        lastName: formData.lastName?.trim() || '',
        email: formData.email.trim().toLowerCase(),
        activated: formData.activated !== undefined ? formData.activated : true,
        langKey: 'en',
        authorities: formData.authorities,
        staffLogin: support ? formData.staffLogin : null,
      };

      if (formData.password && formData.password.trim().length > 0) {
        payload.password = formData.password.trim();
      }

      await adminService.createUser(payload);

      setShowAddModal(false);
      setSuccessToast('User created successfully');
      setFormData(initialFormState);
      setFieldErrors({});
      await fetchUsers();
    } catch (err: any) {
      const status = err?.status || err?.response?.status;
      const errorMsg = String(err?.message || '').toLowerCase();
      const errorKey = String(err?.data?.errorKey || '').toLowerCase();
      const detail = String(err?.data?.detail || '').toLowerCase();
      const title = String(err?.data?.title || '').toLowerCase();

      if (status === 403) {
        setModalError('Access Denied: Only administrators can create staff accounts');
      } else if (
        status === 400 &&
        (errorKey.includes('userexists') ||
          detail.includes('login') ||
          title.includes('login') ||
          errorMsg.includes('userexists') ||
          errorMsg.includes('login already in use') ||
          errorMsg.includes('loginalreadyusedexception'))
      ) {
        setFieldErrors((prev) => ({ ...prev, login: 'Username already in use' }));
        setModalError('Username already in use. Please choose a different username.');
      } else if (
        status === 400 &&
        (errorKey.includes('emailexists') ||
          detail.includes('email') ||
          title.includes('email') ||
          errorMsg.includes('emailexists') ||
          errorMsg.includes('email already') ||
          errorMsg.includes('emailalreadyusedexception'))
      ) {
        setFieldErrors((prev) => ({ ...prev, email: 'Email already registered' }));
        setModalError('Email already registered. Please provide an unregistered email address.');
      } else {
        setModalError(
          err?.message ||
            'Failed to create user. Please review the inputs and try again.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateUser = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingUser) return;
    setModalError('');

    if (!validateForm(false)) {
      return;
    }

    setSubmitting(true);

    try {
      await adminService.updateUser({
        ...editingUser,
        login: formData.login.trim().toLowerCase(),
        firstName: formData.firstName?.trim() || '',
        lastName: formData.lastName?.trim() || '',
        email: formData.email.trim().toLowerCase(),
        authorities: formData.authorities,
        staffLogin: support ? formData.staffLogin : null,
        activated: formData.activated,
        langKey: formData.langKey || 'en',
      });
      setEditingUser(null);
      setSuccessToast(`User "${formData.login}" updated successfully`);
      await fetchUsers();
    } catch (err: any) {
      const status = err?.status || err?.response?.status;
      if (status === 403) {
        setModalError('Access Denied: Only administrators can update staff accounts');
      } else {
        setModalError(err?.message || 'Failed to update user.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deletingUser) return;
    setSubmitting(true);
    try {
      await adminService.deleteUser(deletingUser.login);
      setSuccessToast(`User "${deletingUser.login}" deleted successfully`);
      setDeletingUser(null);
      await fetchUsers();
    } catch (err: any) {
      showAlert({ title: 'User Management', message: `Failed to delete user: ${err?.message || 'Server error'}` });
    } finally {
      setSubmitting(false);
    }
  };

  // Helper to get role name
  const getRoleName = ({ authorities = [], staffLogin }: User) => {
    if (authorities.includes(USER_ROLES.SUPPORT_STAFF)) {
      const boss = users.find((u) => u.login.toLowerCase() === (staffLogin || '').toLowerCase());
      const name = `${boss?.firstName || ''} ${boss?.lastName || ''}`.trim() || staffLogin;
      return name ? `Support staff under ${name}` : 'Support staff';
    }
    if (authorities.includes(USER_ROLES.ADMIN)) return 'Admin';
    return categoriesOfRoles(authorities).map((c) => c.label).join(', ') || 'No category';
  };

  // Paginated slice
  const paginatedUsers = useMemo(() => {
    const startIndex = page * pageSize;
    return users.slice(startIndex, startIndex + pageSize);
  }, [users, page, pageSize]);

  const totalPages = Math.ceil(users.length / pageSize) || 1;

  // Statistics
  const stats = useMemo(() => {
    const total = users.length;
    const active = users.filter((u) => u.activated).length;
    const admins = users.filter((u) => u.authorities?.includes(USER_ROLES.ADMIN)).length;
    const workVisa = users.filter((u) =>
      u.authorities?.includes(USER_ROLES.WORK_VISA_COUNSELOR)
    ).length;
    const studyVisa = users.filter((u) =>
      u.authorities?.includes(USER_ROLES.STUDY_VISA_COUNSELOR)
    ).length;
    const domesticCollege = users.filter((u) =>
      categoriesOfRoles(u.authorities).some((c) => c.type.endsWith('_ADMISSION'))
    ).length;
    return { total, active, admins, workVisa, studyVisa, domesticCollege };
  }, [users]);

  return (
    <div className="space-y-6">
      {/* iOS Floating Success Toast */}
      {successToast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-[#1c1c1e]/90 text-white backdrop-blur-md shadow-2xl text-xs font-medium transition-all">
          <CheckCircle2 size={16} className="text-[#34c759]" />
          <span>{successToast}</span>
          <button
            onClick={() => setSuccessToast('')}
            className="ml-2 text-white/60 hover:text-white"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Header and Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 ios-card p-4 sm:p-5">
        <div>
          <h2 className="text-base font-bold text-[#1c1c1e] flex items-center gap-2">
            <span>User Management & Staff Accounts</span>
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={openCreateModal} className="ios-btn-primary text-xs">
            <UserPlus size={14} />
            <span>Create New User</span>
          </button>
        </div>
      </div>

      {/* Global Error Banner */}
      {error && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} className="text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={fetchUsers}
            className="px-2.5 py-1 bg-white border border-rose-300 rounded-lg text-rose-800 hover:bg-rose-50 text-[11px] font-medium transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {/* Apple HIG KPI Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {/* Total Users */}
        <div className="ios-card ios-card-hover p-4 flex flex-col justify-between">
          <h5 className="text-xs font-semibold text-black uppercase tracking-wider">Total Staff</h5>
          <p className="text-2xl font-bold tracking-tight text-black mt-2">{stats.total}</p>
          <p className="text-xs font-semibold text-black mt-0.5">{stats.active} active</p>
        </div>

        {/* Work Visa Staff */}
        <div className="ios-card ios-card-hover p-4 flex flex-col justify-between">
          <h5 className="text-xs font-semibold text-black uppercase tracking-wider">Work Visa Staff</h5>
          <p className="text-2xl font-bold tracking-tight text-black mt-2">{stats.workVisa}</p>
          <p className="text-xs font-semibold text-black mt-0.5">Overseas jobs</p>
        </div>

        {/* Study Visa Staff */}
        <div className="ios-card ios-card-hover p-4 flex flex-col justify-between">
          <h5 className="text-xs font-semibold text-black uppercase tracking-wider">USA Visa Staff</h5>
          <p className="text-2xl font-bold tracking-tight text-black mt-2">{stats.studyVisa}</p>
          <p className="text-xs font-semibold text-black mt-0.5">University admissions</p>
        </div>

        {/* Domestic College Admission Staff */}
        <div className="ios-card ios-card-hover p-4 flex flex-col justify-between">
          <h5 className="text-xs font-semibold text-black uppercase tracking-wider">College Admission</h5>
          <p className="text-2xl font-bold tracking-tight text-black mt-2">{stats.domesticCollege}</p>
          <p className="text-xs font-semibold text-black mt-0.5">LLB, MBA, M.Pharm, MPT, other</p>
        </div>

        {/* Admins */}
        <div className="ios-card ios-card-hover p-4 flex flex-col justify-between col-span-2 sm:col-span-1">
          <h5 className="text-xs font-semibold text-black uppercase tracking-wider">Administrators</h5>
          <p className="text-2xl font-bold tracking-tight text-black mt-2">{stats.admins}</p>
          <p className="text-xs font-semibold text-black mt-0.5">Full access</p>
        </div>
      </div>

      {/* User Directory: Table on desktop, Card list on mobile */}
      <div className="ios-card overflow-hidden">
        {/* ── MOBILE CARD LIST (shown only on small screens) ── */}
        <div className="sm:hidden divide-y divide-[rgba(60,60,67,0.06)]">
          {loading ? (
            <div className="divide-y divide-[rgba(60,60,67,0.06)]">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <SkeletonCircle size={36} />
                    <div className="space-y-1.5">
                      <SkeletonBlock className="w-32 h-3.5 rounded" />
                      <SkeletonBlock className="w-24 h-3 rounded" />
                    </div>
                  </div>
                  <SkeletonBlock className="w-16 h-6 rounded-full" />
                </div>
              ))}
            </div>
          ) : paginatedUsers.length === 0 ? (
            <div className="py-12 flex flex-col items-center gap-2 text-[#8e8e93]">
              <UsersIcon size={24} className="text-[#c7c7cc]" />
              <p className="font-semibold text-[#1c1c1e] text-sm">No users found</p>
              <p className="text-[11px] text-center max-w-xs">No staff accounts configured. Tap "Create New User" to add one.</p>
            </div>
          ) : (
            paginatedUsers.map((item) => {
              const isCurrent = currentUser?.login === item.login;
              const fullName =
                item.firstName || item.lastName
                  ? `${item.firstName || ''} ${item.lastName || ''}`.trim()
                  : '—';
              const initial = (item.firstName?.[0] || item.login?.[0] || 'U').toUpperCase();

              return (
                <div
                  key={item.login || item.id}
                  className="px-4 py-3.5 flex items-center justify-between gap-3"
                >
                  {/* Avatar + Name + Role */}
                  <div className="flex items-center gap-3 min-w-0">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.login}
                        className="w-10 h-10 rounded-full object-cover shrink-0 border border-[rgba(60,60,67,0.1)]"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm uppercase shrink-0 bg-gradient-to-tr from-slate-100 to-slate-200 text-slate-700 border border-[rgba(60,60,67,0.1)]">
                        {initial}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-[13px] text-[#1c1c1e] truncate">
                          {fullName}
                        </span>
                        {isCurrent && (
                          <span className="px-1.5 py-0.5 bg-[#007aff]/10 text-[#007aff] rounded text-[9px] font-semibold">
                            You
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#8e8e93] font-mono mt-0.5 truncate">@{item.login}</p>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <span className="text-[10px] text-[#515154] bg-[#f2f2f7] px-2 py-0.5 rounded-full font-medium">
                          {getRoleName(item)}
                        </span>
                        <span
                          className={`text-[10px] font-medium ${
                            item.activated ? 'text-[#34c759]' : 'text-[#8e8e93]'
                          }`}
                        >
                          {item.activated ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  {canManage(item) && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => openEditModal(item)}
                      title="Edit User"
                      className="w-9 h-9 flex items-center justify-center rounded-xl border border-[rgba(60,60,67,0.12)] bg-white text-[#3c3c43] hover:text-[#007aff] hover:border-[#007aff]/30 transition-all shadow-2xs active:scale-95"
                    >
                      <Edit2 size={14} />
                    </button>
                    <button
                      onClick={() => setDeletingUser(item)}
                      disabled={isCurrent}
                      title={isCurrent ? 'Cannot delete your own account' : 'Delete User'}
                      className="w-9 h-9 flex items-center justify-center rounded-xl border border-[rgba(60,60,67,0.12)] bg-white text-[#8e8e93] hover:text-[#ff3b30] hover:border-[#ff3b30]/30 transition-all shadow-2xs active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* ── DESKTOP TABLE (hidden on mobile) ── */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#f2f2f7]/60 border-b border-[rgba(60,60,67,0.1)] text-[11px] font-semibold text-[#8e8e93] uppercase tracking-wider">
                <th className="py-3 px-4">Username</th>
                <th className="py-3 px-4">Full Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(60,60,67,0.06)]">
              {loading ? (
                Array.from({ length: 7 }).map((_, i) => (
                  <tr key={i}>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <SkeletonCircle size={32} />
                        <div className="space-y-1.5">
                          <SkeletonBlock className="w-28 h-3.5 rounded" />
                          <SkeletonBlock className="w-20 h-3 rounded" />
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4"><SkeletonBlock className="w-36 h-3.5 rounded" /></td>
                    <td className="py-3.5 px-4"><SkeletonBlock className="w-24 h-5 rounded-md" /></td>
                    <td className="py-3.5 px-4"><SkeletonBlock className="w-20 h-3.5 rounded" /></td>
                    <td className="py-3.5 px-4"><SkeletonBlock className="w-16 h-5 rounded-full" /></td>
                    <td className="py-3.5 px-4 text-right"><SkeletonBlock className="w-16 h-7 rounded-md ml-auto" /></td>
                  </tr>
                ))
              ) : paginatedUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[#8e8e93]">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <UsersIcon size={24} className="text-[#c7c7cc]" />
                      <p className="font-semibold text-[#1c1c1e]">No users found</p>
                      <p className="text-[11px] text-[#8e8e93] max-w-sm">
                        No staff accounts configured. Click "Create New User" to add one.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedUsers.map((item) => {
                  const isCurrent = currentUser?.login === item.login;
                  const fullName =
                    item.firstName || item.lastName
                      ? `${item.firstName || ''} ${item.lastName || ''}`.trim()
                      : '—';
                  const initial = (item.firstName?.[0] || item.login?.[0] || 'U').toUpperCase();

                  return (
                    <tr
                      key={item.login || item.id}
                      className="hover:bg-[#f2f2f7]/50 transition-colors"
                    >
                      {/* Username */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.login}
                              className="w-7 h-7 rounded-full object-cover shrink-0 border border-[rgba(60,60,67,0.1)]"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-[11px] uppercase shrink-0 bg-slate-100 text-slate-700 border border-[rgba(60,60,67,0.1)]">
                              {initial}
                            </div>
                          )}
                          <div>
                            <span className="font-semibold text-[#1c1c1e] font-mono text-xs">
                              @{item.login}
                            </span>
                            {isCurrent && (
                              <span className="ml-1.5 px-1.5 py-0.5 bg-gray-100 text-[#1c1c1e] rounded text-[9px] font-medium">
                                You
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Full Name */}
                      <td className="py-3 px-4 text-[#1c1c1e] font-medium">
                        {fullName}
                      </td>

                      {/* Email */}
                      <td className="py-3 px-4 text-[#3c3c43]">
                        {item.email ? (
                          <div className="flex items-center gap-1.5">
                            <Mail size={12} className="text-[#8e8e93] shrink-0" />
                            <a
                              href={`mailto:${item.email}`}
                              className="hover:underline hover:text-[#007aff] truncate max-w-[200px]"
                            >
                              {item.email}
                            </a>
                          </div>
                        ) : (
                          <span className="text-[#c7c7cc] italic">No email</span>
                        )}
                      </td>

                      {/* Role */}
                      <td className="py-3 px-4 text-[#1c1c1e]">
                        {getRoleName(item)}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        <span className={item.activated ? 'text-[#1c1c1e]' : 'text-[#8e8e93]'}>
                          {item.activated ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        {canManage(item) && (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => openEditModal(item)}
                            title="Edit User"
                            className="p-1.5 text-[#3c3c43] hover:text-[#007aff] hover:bg-white rounded-lg border border-[rgba(60,60,67,0.1)] transition-colors shadow-2xs"
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            onClick={() => setDeletingUser(item)}
                            disabled={isCurrent}
                            title={
                              isCurrent
                                ? 'You cannot delete your own account'
                                : 'Delete User'
                            }
                            className="p-1.5 text-[#8e8e93] hover:text-[#ff3b30] hover:bg-white rounded-lg border border-[rgba(60,60,67,0.1)] transition-colors shadow-2xs disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Strip */}
        {totalPages > 1 && (
          <div className="p-3 bg-[#f2f2f7]/40 border-t border-[rgba(60,60,67,0.08)] flex items-center justify-between text-xs text-[#8e8e93]">
            <span>
              Page {page + 1} of {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
                className="px-2.5 py-1 rounded-lg border border-[rgba(60,60,67,0.12)] bg-white hover:bg-[#f2f2f7] disabled:opacity-40 disabled:cursor-not-allowed transition-colors font-medium"
              >
                ‹ Prev
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                disabled={page >= totalPages - 1}
                className="px-2.5 py-1 rounded-lg border border-[rgba(60,60,67,0.12)] bg-white hover:bg-[#f2f2f7] disabled:opacity-40 disabled:cursor-not-allowed transition-colors font-medium"
              >
                Next ›
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Notification sounds staff can choose from (this page is admin only) */}
      <ReminderToneManager />

      {/* CREATE NEW USER MODAL (Apple HIG Glass Sheet UI) */}
      {showAddModal && (
        <div className="ios-modal-backdrop">
          <div className="ios-modal-card max-w-lg animate-in zoom-in-95">
            <div className="ios-sheet-grabber" />
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.06]">
              <h3 className="text-base font-semibold text-[#1c1c1e] tracking-tight">
                Create Staff User
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="w-7 h-7 rounded-full bg-black/[0.05] text-[#8e8e93] hover:text-[#1c1c1e] hover:bg-black/[0.1] flex items-center justify-center transition-colors"
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>

            {/* Error Banner */}
            {modalError && (
              <div className="mt-3 p-2.5 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle size={14} className="shrink-0 text-rose-600 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="text-xs font-semibold text-slate-500 mt-3 mb-4">
              User details
            </div>

            <form onSubmit={handleCreateUser} className="text-xs">
              {/* Username (Login) (Required: Red Left Accent Bar) */}
              <div className="zoho-form-row">
                <label className="zoho-form-label" title="Username / Login">
                  Username (Login)
                </label>
                <div className="flex-1">
                  <input
                    type="text"
                    required
                    value={formData.login}
                    onChange={(e) => {
                      const clean = e.target.value.toLowerCase().replace(/\s+/g, '');
                      setFormData({ ...formData, login: clean });
                      if (fieldErrors.login) {
                        setFieldErrors((prev) => ({ ...prev, login: undefined }));
                      }
                    }}
                    className={`ios-input ios-input-required w-full font-mono ${
                      fieldErrors.login ? 'border-[#ff3b30] ring-1 ring-[#ff3b30]' : ''
                    }`}
                  />
                  {fieldErrors.login && (
                    <p className="text-[11px] text-[#ff3b30] font-medium mt-1 flex items-center gap-1">
                      <AlertCircle size={11} />
                      <span>{fieldErrors.login}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Work Email (Required: Red Left Accent Bar) */}
              <div className="zoho-form-row">
                <label className="zoho-form-label" title="Email">
                  Email
                </label>
                <div className="flex-1">
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => {
                      setFormData({ ...formData, email: e.target.value });
                      if (fieldErrors.email) {
                        setFieldErrors((prev) => ({ ...prev, email: undefined }));
                      }
                    }}
                    className={`ios-input ios-input-required w-full ${
                      fieldErrors.email ? 'border-[#ff3b30] ring-1 ring-[#ff3b30]' : ''
                    }`}
                  />
                  {fieldErrors.email && (
                    <p className="text-[11px] text-[#ff3b30] font-medium mt-1 flex items-center gap-1">
                      <AlertCircle size={11} />
                      <span>{fieldErrors.email}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* First Name */}
              <div className="zoho-form-row">
                <label className="zoho-form-label" title="First Name">
                  First Name
                </label>
                <div className="flex-1">
                  <input
                    type="text"
                    maxLength={50}
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    className="ios-input w-full"
                  />
                </div>
              </div>

              {/* Last Name */}
              <div className="zoho-form-row">
                <label className="zoho-form-label" title="Last Name">
                  Last Name
                </label>
                <div className="flex-1">
                  <input
                    type="text"
                    maxLength={50}
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                    className="ios-input w-full"
                  />
                </div>
              </div>

              {/* Password */}
              <div className="zoho-form-row">
                <label className="zoho-form-label" title="Password">
                  Password
                </label>
                <div className="flex-1 relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={formData.password}
                    onChange={(e) => {
                      setFormData({ ...formData, password: e.target.value });
                      if (fieldErrors.password) {
                        setFieldErrors((prev) => ({ ...prev, password: undefined }));
                      }
                    }}
                    className={`ios-input w-full pr-8 ${
                      fieldErrors.password ? 'border-[#ff3b30] ring-1 ring-[#ff3b30]' : ''
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  {fieldErrors.password && (
                    <p className="text-[11px] text-[#ff3b30] font-medium mt-1 flex items-center gap-1">
                      <AlertCircle size={11} />
                      <span>{fieldErrors.password}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Role Assignment Dropdown */}
              <div className="zoho-form-row sm:!items-start">
                <label className="zoho-form-label pt-2" title="Which leads this user can see">
                  {support ? 'Role' : 'Lead categories'}
                </label>
                <div className="flex-1">
                  {rolePicker}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 mt-2 border-t border-slate-100">
                <button
                  type="submit"
                  disabled={submitting}
                  className="zoho-btn-done"
                >
                  {submitting ? 'Creating...' : 'Done'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT USER MODAL (Apple HIG Glass Sheet UI) */}
      {editingUser && (
        <div className="ios-modal-backdrop">
          <div className="ios-modal-card max-w-lg animate-in zoom-in-95">
            <div className="ios-sheet-grabber" />
            <div className="flex items-center justify-between pb-3 border-b border-black/[0.06]">
              <h3 className="text-base font-semibold text-[#1c1c1e] tracking-tight">
                Edit User: @{editingUser.login}
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="w-7 h-7 rounded-full bg-black/[0.05] text-[#8e8e93] hover:text-[#1c1c1e] hover:bg-black/[0.1] flex items-center justify-center transition-colors"
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>

            {modalError && (
              <div className="mt-3 p-2.5 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle size={14} className="shrink-0 text-rose-600 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="text-xs font-semibold text-slate-500 mt-3 mb-4">
              User details
            </div>

            <form onSubmit={handleUpdateUser} className="text-xs">
              {/* User Login */}
              <div className="zoho-form-row">
                <label className="zoho-form-label" title="User Login">
                  User ID
                </label>
                <div className="flex-1">
                  <input
                    type="text"
                    disabled
                    value={editingUser.login}
                    className="ios-input w-full font-mono text-slate-700 opacity-90 cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Email */}
              <div className="zoho-form-row">
                <label className="zoho-form-label" title="Email">
                  Email
                </label>
                <div className="flex-1">
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="ios-input ios-input-required w-full"
                  />
                </div>
              </div>

              {/* First Name */}
              <div className="zoho-form-row">
                <label className="zoho-form-label" title="First Name">
                  First Name
                </label>
                <div className="flex-1">
                  <input
                    type="text"
                    maxLength={50}
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    className="ios-input w-full"
                  />
                </div>
              </div>

              {/* Last Name */}
              <div className="zoho-form-row">
                <label className="zoho-form-label" title="Last Name">
                  Last Name
                </label>
                <div className="flex-1">
                  <input
                    type="text"
                    maxLength={50}
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                    className="ios-input w-full"
                  />
                </div>
              </div>

              {/* Role Selection Dropdown */}
              <div className="zoho-form-row sm:!items-start">
                <label className="zoho-form-label pt-2" title="Which leads this user can see">
                  {support ? 'Role' : 'Lead categories'}
                </label>
                <div className="flex-1">
                  {rolePicker}
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 pt-4 mt-2 border-t border-slate-100">
                <button
                  type="submit"
                  disabled={submitting}
                  className="zoho-btn-done"
                >
                  {submitting ? 'Saving...' : 'Done'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deletingUser && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="ios-glass-modal max-w-sm w-full p-6 border border-black/[0.08]">
            <div className="flex items-center gap-3 mb-3 text-[#1c1c1e]">
              <div className="w-9 h-9 rounded-xl bg-[#ff3b30]/10 text-[#ff3b30] flex items-center justify-center border border-[#ff3b30]/20">
                <Trash2 size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#1c1c1e]">Delete Staff User</h3>
                <p className="text-[11px] text-[#8e8e93]">Permanent account removal</p>
              </div>
            </div>
            <p className="text-xs text-[#3c3c43] mb-4 leading-relaxed">
              Are you sure you want to permanently delete user{' '}
              <strong className="text-[#1c1c1e] font-mono">@{deletingUser.login}</strong>? This
              action calls <code className="text-[10px] bg-slate-100 px-1 py-0.5 rounded">{`DELETE /api/admin/users/${deletingUser.login}`}</code> and cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[rgba(60,60,67,0.1)]">
              <button
                type="button"
                onClick={() => setDeletingUser(null)}
                className="ios-btn-gray text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteUser}
                disabled={submitting}
                className="px-4 py-2 rounded-full font-semibold bg-[#ff3b30] hover:bg-[#e0352b] text-white text-xs disabled:opacity-50 flex items-center gap-1.5 shadow-md shadow-red-500/20"
              >
                {submitting ? (
                  <>
                    <RefreshCw size={13} className="animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 size={13} />
                    <span>Delete User</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
