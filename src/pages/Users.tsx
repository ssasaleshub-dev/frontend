import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { ArrowDown, ArrowUp, Pencil, Trash2, UserPlus } from 'lucide-react';
import adminService, { type CreateUserData } from '../services/api/adminService';
import { SkeletonBlock, SkeletonCircle } from '../components/common/SkeletonLoader';
import UserAvatar from '../components/UserAvatar';
import UserForm, { type FieldErrors } from '../components/admin/UserForm';
import { BTN, BTN_MAIN, FilterTabs, HEAD_ROW, PANEL, Pager, SearchBox, SectionHead, SidePanel, Status, Toast } from '../components/admin/ui';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { USER_ROLES } from '../config/constants';
import { categoriesOfRoles, isSuperAdmin } from '../utils/rbac';
import { toStaffPerson } from '../utils/staffList';
import { formatIndianDate, formatIndianDateTime, timeAgo } from '../utils/dateTimeUtils';
import type { User } from '../types';

const PAGE_SIZE = 20;
const FORM_ID = 'user-form';
const ICON =
  'grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer';

const stamp = (iso?: string | null, by?: string) => (iso ? `${formatIndianDateTime(iso)}${by ? ` by ${by}` : ''}` : '–');

const has = (u: User, role: string) => !!u.authorities?.includes(role);
const isSupport = (u: User) => has(u, USER_ROLES.SUPPORT_STAFF);
const isMarketingUser = (u: User) => has(u, USER_ROLES.MARKETING);
const isAdminUser = (u: User) => has(u, USER_ROLES.ADMIN) || has(u, USER_ROLES.SUPER_ADMIN);
const nameOf = (u: User) => `${u.firstName || ''} ${u.lastName || ''}`.trim();
const versionOf = (u: User) => u.activity?.appVersion || '1.0.80 or older';

type Group = 'ALL' | 'STAFF' | 'SUPPORT' | 'MARKETING' | 'ADMIN' | 'INACTIVE';
const inGroup = (u: User, group: Group) =>
  group === 'ALL' ||
  (group === 'INACTIVE' && !u.activated) ||
  (group === 'ADMIN' && isAdminUser(u)) ||
  (group === 'SUPPORT' && isSupport(u)) ||
  (group === 'MARKETING' && isMarketingUser(u)) ||
  (group === 'STAFF' && !isAdminUser(u) && !isSupport(u) && !isMarketingUser(u));

export default function Users() {
  const { user: currentUser } = useAuth();
  const { showAlert, showConfirm } = useAlert();
  // Only the super admin makes, changes and removes support staff
  const superAdmin = isSuperAdmin(currentUser);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string>('');
  const hasLoadedRef = useRef<boolean>(false);

  const [page, setPage] = useState<number>(0);
  const [group, setGroup] = useState<Group>('ALL');
  const [search, setSearch] = useState('');
  // Newest first, until a column heading is pressed
  const [sort, setSort] = useState<{ key: 'name' | 'active' | 'added'; up: boolean } | null>(null);
  const [viewingLogin, setViewingLogin] = useState<string | null>(null);

  // Modals state
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string>('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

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
    setShowAddModal(true);
  };

  const openEditModal = (targetUser: User) => {
    setViewingLogin(null);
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
  };

  // Changing a field takes its error away
  const changeForm = (patch: Partial<CreateUserData>) => {
    setFormData((prev) => ({ ...prev, ...patch }));
    setFieldErrors((prev) => ({
      login: 'login' in patch ? undefined : prev.login,
      email: 'email' in patch ? undefined : prev.email,
      password: 'password' in patch ? undefined : prev.password,
      authorities: 'authorities' in patch || 'staffLogin' in patch ? undefined : prev.authorities,
    }));
  };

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

  const support = !!formData.authorities?.includes(USER_ROLES.SUPPORT_STAFF);

  // Client-side validation helper
  const validateForm = (isCreate: boolean = true): boolean => {
    const errors: FieldErrors = {};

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
    } else if (!roles.includes(USER_ROLES.ADMIN) && !roles.includes(USER_ROLES.MARKETING) && categoriesOfRoles(roles).length === 0) {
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

  const askDelete = async (target: User) => {
    const ok = await showConfirm({
      title: 'Delete user',
      message: `Delete ${nameOf(target) || target.login} (@${target.login})? They can no longer sign in. This cannot be undone.`,
      confirmText: 'Delete',
      isDestructive: true,
    });
    if (!ok) return;
    setSubmitting(true);
    try {
      await adminService.deleteUser(target.login);
      setViewingLogin(null);
      setSuccessToast(`User "${target.login}" deleted`);
      await fetchUsers();
    } catch (err: any) {
      showAlert({ title: 'User Management', message: `Failed to delete user: ${err?.message || 'Server error'}` });
    } finally {
      setSubmitting(false);
    }
  };

  const findUser = (login?: string | null) => (login ? users.find((u) => u.login.toLowerCase() === login.toLowerCase()) : undefined);

  // What the person is, and which leads that lets them see
  const accessOf = (u: User): [string, string] => {
    if (isSupport(u)) {
      const boss = findUser(u.staffLogin);
      const name = (boss && nameOf(boss)) || u.staffLogin;
      return ['Support staff', name ? `Under ${name}` : 'Works under nobody'];
    }
    if (has(u, USER_ROLES.SUPER_ADMIN)) return ['Super admin', 'All leads and all settings'];
    if (has(u, USER_ROLES.ADMIN)) return ['Admin', 'All leads'];
    if (isMarketingUser(u)) return ['Marketing team', 'All leads, view only'];
    return ['Staff', categoriesOfRoles(u.authorities).map((c) => c.label).join(', ') || 'No category'];
  };

  // The person looking at this page is using the CRM now
  const lastActive = (u: User) => (currentUser?.login === u.login ? new Date().toISOString() : u.activity?.lastActiveAt);

  const query = search.trim().toLowerCase().replace(/^@/, '');
  const matching = users.filter((u) => !query || [u.login, nameOf(u), u.email, ...accessOf(u)].some((x) => x?.toLowerCase().includes(query)));
  const listed = matching.filter((u) => inGroup(u, group));
  if (sort) {
    const by = (u: User) => (sort.key === 'name' ? (nameOf(u) || u.login).toLowerCase() : (sort.key === 'active' ? lastActive(u) : u.createdDate) || '');
    listed.sort((a, b) => by(a).localeCompare(by(b)) * (sort.up ? 1 : -1));
  }
  const lastPage = Math.max(0, Math.ceil(listed.length / PAGE_SIZE) - 1);
  const shownPage = Math.min(page, lastPage);
  const rows = listed.slice(shownPage * PAGE_SIZE, (shownPage + 1) * PAGE_SIZE);

  const groups = useMemo(() => {
    const all: { value: Group; label: string }[] = [
      { value: 'ALL', label: 'All users' },
      { value: 'STAFF', label: 'Staff' },
      { value: 'SUPPORT', label: 'Support staff' },
      { value: 'MARKETING', label: 'Marketing' },
      { value: 'ADMIN', label: 'Admins' },
      { value: 'INACTIVE', label: 'Inactive' },
    ];
    return all.map((g) => ({ ...g, count: users.filter((u) => inGroup(u, g.value)).length })).filter((g) => g.value !== 'INACTIVE' || g.count > 0);
  }, [users]);

  const sortHead = (key: 'name' | 'active' | 'added', label: string) => (
    <button
      type="button"
      onClick={() => setSort((s) => (s?.key === key ? { key, up: !s.up } : { key, up: key === 'name' }))}
      className="inline-flex items-center gap-1 font-semibold cursor-pointer"
    >
      {label}
      {sort?.key === key && (sort.up ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
    </button>
  );

  const person = (u: User, size: number) => (
    <span className="flex min-w-0 items-center gap-3">
      <UserAvatar person={toStaffPerson(u)} name={nameOf(u) || u.login} size={size} />
      <span className="min-w-0 text-left">
        <span className="block truncate text-[13px] font-semibold text-slate-900">
          {nameOf(u) || u.login}
          {currentUser?.login === u.login && <span className="ml-1.5 font-normal text-slate-500">(you)</span>}
        </span>
        <span className="block truncate text-[12px] text-slate-500">@{u.login}</span>
      </span>
    </span>
  );

  const actions = (u: User) => {
    const self = currentUser?.login === u.login;
    return (
      canManage(u) && (
        <div className="flex items-center justify-end gap-1">
          <button type="button" title="Edit User" aria-label={`Edit ${u.login}`} onClick={() => openEditModal(u)} className={ICON}>
            <Pencil size={15} />
          </button>
          <button
            type="button"
            title={self ? 'You cannot delete your own account' : 'Delete User'}
            aria-label={`Delete ${u.login}`}
            disabled={self || submitting}
            onClick={() => askDelete(u)}
            className={`${ICON} hover:text-red-600`}
          >
            <Trash2 size={15} />
          </button>
        </div>
      )
    );
  };

  const viewing = findUser(viewingLogin);
  const helpers = viewing ? users.filter((u) => isSupport(u) && u.staffLogin?.toLowerCase() === viewing.login.toLowerCase()) : [];
  const formOpen = showAddModal || !!editingUser;
  const closeForm = () => {
    setShowAddModal(false);
    setEditingUser(null);
  };

  return (
    <div className="space-y-4">
      <Toast text={successToast} />

      <SectionHead title="Users" note="Who can sign in, and which leads they can see">
        <button type="button" onClick={openCreateModal} className={BTN_MAIN}>
          <UserPlus size={15} /> Add user
        </button>
      </SectionHead>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
          <span>{error}</span>
          <button type="button" onClick={fetchUsers} className={BTN}>
            Retry
          </button>
        </div>
      )}

      <div className={PANEL}>
        <FilterTabs
          value={group}
          items={groups}
          onChange={(g) => {
            setGroup(g);
            setPage(0);
          }}
        />
        <div className="border-b border-slate-200 px-4 py-3">
          <SearchBox
            label="Search by name, username, email or access"
            value={search}
            onChange={(v) => {
              setSearch(v);
              setPage(0);
            }}
          />
        </div>

        {/* Computer: table */}
        <div className="relative hidden overflow-x-auto md:block">
          <table className="w-full min-w-[860px] text-[13px]">
            <thead>
              <tr className={HEAD_ROW}>
                <th className="px-4 py-2.5">{sortHead('name', 'User')}</th>
                <th className="px-3 py-2.5">Email</th>
                <th className="px-3 py-2.5">Access</th>
                <th className="px-3 py-2.5">Android app</th>
                <th className="px-3 py-2.5">{sortHead('active', 'Last active')}</th>
                {/* Only where there is room; also in the details of a user */}
                <th className="hidden px-3 py-2.5 2xl:table-cell">{sortHead('added', 'Added')}</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading &&
                rows.map((u) => {
                  const [access, detail] = accessOf(u);
                  const active = lastActive(u);
                  return (
                    <tr key={u.login} className="hover:bg-slate-50">
                      <td className="max-w-[260px] px-4 py-3">
                        <button type="button" onClick={() => setViewingLogin(u.login)} className="block max-w-full cursor-pointer hover:underline">
                          {person(u, 34)}
                        </button>
                      </td>
                      <td className="max-w-[200px] truncate px-3 py-3 text-slate-700" title={u.email}>
                        {u.email ? (
                          <a href={`mailto:${u.email}`} className="hover:underline">
                            {u.email}
                          </a>
                        ) : (
                          <span className="text-slate-500">No email</span>
                        )}
                      </td>
                      <td className="max-w-[200px] px-3 py-3">
                        <p className="font-medium text-slate-900">{access}</p>
                        <p className="truncate text-[12px] text-slate-500" title={detail}>
                          {detail}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {u.activity ? <Status tone={u.activity.appSignedIn ? 'green' : 'grey'}>{u.activity.appSignedIn ? 'Signed in' : 'Not signed in'}</Status> : '–'}
                        {u.activity?.appSignedIn && <p className="pl-3.5 text-[12px] text-slate-500">Version {versionOf(u)}</p>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <p className="text-slate-900 first-letter:uppercase">{active ? timeAgo(active) : '–'}</p>
                        {active && <p className="text-[12px] text-slate-500">{formatIndianDateTime(active)}</p>}
                      </td>
                      <td className="hidden whitespace-nowrap px-3 py-3 text-slate-700 2xl:table-cell">{u.createdDate ? formatIndianDate(u.createdDate) : '–'}</td>
                      <td className="px-3 py-3">
                        <Status tone={u.activated ? 'green' : 'grey'}>{u.activated ? 'Active' : 'Inactive'}</Status>
                      </td>
                      <td className="px-3 py-3">{actions(u)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        {/* Phone: list */}
        {!loading && (
          <ul className="divide-y divide-slate-100 md:hidden">
            {rows.map((u) => {
              const [access, detail] = accessOf(u);
              const active = lastActive(u);
              return (
                <li key={u.login}>
                  <button type="button" onClick={() => setViewingLogin(u.login)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer">
                    <span className="min-w-0">
                      {person(u, 38)}
                      <span className="mt-1 block truncate pl-[50px] text-[12px] text-slate-600">
                        {access} · {detail}
                      </span>
                      <span className="mt-0.5 block truncate pl-[50px] text-[12px] text-slate-500">
                        {[u.activity && `App: ${u.activity.appSignedIn ? versionOf(u) : 'not signed in'}`, active && `Active ${timeAgo(active)}`].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <Status tone={u.activated ? 'green' : 'grey'}>{u.activated ? 'Active' : 'Inactive'}</Status>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {loading && (
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3">
                <SkeletonCircle size={34} />
                <SkeletonBlock className="h-3.5 w-40 rounded" />
              </div>
            ))}
          </div>
        )}
        {!loading && !error && rows.length === 0 && (
          <p className="px-4 py-12 text-center text-[13px] text-slate-500">{query ? 'No user matches your search.' : 'No users here.'}</p>
        )}
        {!loading && <Pager page={shownPage} pageSize={PAGE_SIZE} total={listed.length} onPage={setPage} />}
      </div>

      {/* One user */}
      {viewing && (
        <SidePanel
          title="User details"
          closeOutside
          onClose={() => setViewingLogin(null)}
          footer={
            canManage(viewing) && (
              <>
                <button type="button" onClick={() => openEditModal(viewing)} className={BTN_MAIN}>
                  <Pencil size={14} /> Edit
                </button>
                {currentUser?.login !== viewing.login && (
                  <button type="button" disabled={submitting} onClick={() => askDelete(viewing)} className={`${BTN} !text-red-600`}>
                    <Trash2 size={14} /> Delete
                  </button>
                )}
              </>
            )
          }
        >
          <div className="flex items-center gap-4">
            <UserAvatar person={toStaffPerson(viewing)} name={nameOf(viewing) || viewing.login} size={56} />
            <div className="min-w-0">
              <p className="truncate text-[17px] font-semibold text-slate-900">{nameOf(viewing) || viewing.login}</p>
              <Status tone={viewing.activated ? 'green' : 'grey'}>{viewing.activated ? 'Active' : 'Inactive'}</Status>
            </div>
          </div>
          <dl className="mt-6 divide-y divide-slate-100 border-y border-slate-100 text-[13px]">
            {(
              [
                ['Username', `@${viewing.login}`],
                ['Email', viewing.email || 'No email'],
                ['Access', accessOf(viewing)[0]],
                [isSupport(viewing) ? 'Works' : 'Leads', accessOf(viewing)[1]],
                ...(helpers.length ? [['Support staff', helpers.map((h) => nameOf(h) || h.login).join(', ')]] : []),
                ['Android app', viewing.activity ? (viewing.activity.appSignedIn ? `Signed in, version ${versionOf(viewing)}` : 'Not signed in') : '–'],
                ['Last active', stamp(lastActive(viewing))],
                ['Added', stamp(viewing.createdDate, viewing.createdBy)],
                ['Last changed', stamp(viewing.lastModifiedDate, viewing.lastModifiedBy)],
              ] as [string, string][]
            ).map(([label, text]) => (
              <div key={label} className="grid grid-cols-[120px_1fr] gap-3 py-3">
                <dt className="text-slate-500">{label}</dt>
                <dd className="min-w-0 break-words text-slate-900">{text}</dd>
              </div>
            ))}
          </dl>
        </SidePanel>
      )}

      {/* Add or change a user */}
      {formOpen && (
        <SidePanel
          title={editingUser ? `Edit @${editingUser.login}` : 'Add user'}
          onClose={closeForm}
          footer={
            <>
              <button type="submit" form={FORM_ID} disabled={submitting} className={BTN_MAIN}>
                {submitting ? 'Saving…' : editingUser ? 'Save changes' : 'Create user'}
              </button>
              <button type="button" onClick={closeForm} className={BTN}>
                Cancel
              </button>
            </>
          }
        >
          <UserForm
            id={FORM_ID}
            isNew={!editingUser}
            isSuper={!!editingUser && has(editingUser, USER_ROLES.SUPER_ADMIN)}
            value={formData}
            errors={fieldErrors}
            problem={modalError}
            staff={supervisors}
            onChange={changeForm}
            onSubmit={editingUser ? handleUpdateUser : handleCreateUser}
          />
        </SidePanel>
      )}
    </div>
  );
}
