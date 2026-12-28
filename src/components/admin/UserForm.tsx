import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { CreateUserData } from '../../services/api/adminService';
import { LEAD_CATEGORIES, USER_ROLES } from '../../config/constants';
import type { User } from '../../types';

export type FieldErrors = { login?: string; email?: string; password?: string; authorities?: string };

const CATEGORY_ROLES: string[] = LEAD_CATEGORIES.map((c) => c.role);
const ACCESS = [
  { key: 'staff', label: 'Staff', note: 'Works on the leads of the categories you tick' },
  { key: 'support', label: 'Support staff', note: 'Works only on leads given to them by one staff member' },
  { key: 'marketing', label: 'Marketing team', note: 'Sees all leads and reports, but cannot change a lead' },
  { key: 'admin', label: 'Admin', note: 'Sees and manages all leads' },
] as const;

function Field({ label, error, note, children }: { label: string; error?: string; note?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block">
        <span className="mb-1 block text-[13px] font-medium text-slate-700">{label}</span>
        {children}
      </label>
      {error ? <p className="mt-1 text-[12px] font-medium text-red-600">{error}</p> : note && <p className="mt-1 text-[12px] text-slate-500">{note}</p>}
    </div>
  );
}

/** The fields to add or change a user. Saving and checking stay with the page. */
export default function UserForm({
  id,
  isNew,
  isSuper,
  value,
  errors,
  problem,
  staff,
  onChange,
  onSubmit,
}: {
  id: string;
  isNew: boolean;
  /** The person being changed is the super admin */
  isSuper: boolean;
  value: CreateUserData;
  errors: FieldErrors;
  /** What the server said when it refused */
  problem: string;
  /** Who a support staff can work under; left out when the signed-in user may not make support staff */
  staff?: User[];
  onChange: (patch: Partial<CreateUserData>) => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const roles = value.authorities || [];
  const access = roles.includes(USER_ROLES.SUPPORT_STAFF)
    ? 'support'
    : roles.includes(USER_ROLES.ADMIN)
      ? 'admin'
      : roles.includes(USER_ROLES.MARKETING)
        ? 'marketing'
        : 'staff';
  const input = (bad?: string) => `h-10 w-full ${bad ? '!border-red-500' : ''}`;

  const pickAccess = (next: (typeof ACCESS)[number]['key']) => {
    if (next === access) return;
    // Roles this form does not show are kept, except for support staff and marketing, who have only that one
    const shown: string[] = [...CATEGORY_ROLES, USER_ROLES.ADMIN, USER_ROLES.SUPPORT_STAFF, USER_ROLES.MARKETING];
    const other = roles.filter((r) => !shown.includes(r));
    const rolesOf = {
      staff: other,
      support: [USER_ROLES.SUPPORT_STAFF],
      marketing: [USER_ROLES.MARKETING],
      admin: [...other, USER_ROLES.ADMIN],
    };
    onChange({ authorities: rolesOf[next] });
  };
  const toggle = (role: string) => onChange({ authorities: roles.includes(role) ? roles.filter((r) => r !== role) : [...roles, role] });

  return (
    <form id={id} onSubmit={onSubmit} noValidate className="space-y-7">
      {problem && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-700">
          {problem}
        </p>
      )}

      <section className="space-y-4">
        <h3 className="text-[14px] font-semibold text-slate-900">Account</h3>
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name">
            <input type="text" maxLength={50} value={value.firstName || ''} onChange={(e) => onChange({ firstName: e.target.value })} className={input()} />
          </Field>
          <Field label="Last name">
            <input type="text" maxLength={50} value={value.lastName || ''} onChange={(e) => onChange({ lastName: e.target.value })} className={input()} />
          </Field>
        </div>
        <Field label="Username" error={errors.login} note={isNew ? 'They sign in with this. It cannot be changed later.' : 'Cannot be changed'}>
          <input
            type="text"
            disabled={!isNew}
            autoCapitalize="none"
            autoComplete="off"
            value={value.login}
            onChange={(e) => onChange({ login: e.target.value.toLowerCase().replace(/\s+/g, '') })}
            className={`${input(errors.login)} disabled:opacity-60`}
          />
        </Field>
        <Field label="Email" error={errors.email}>
          <input type="email" autoComplete="off" value={value.email} onChange={(e) => onChange({ email: e.target.value })} className={input(errors.email)} />
        </Field>
        {isNew && (
          <Field label="Password" error={errors.password} note="Left empty, they set their own with Forgot password on the sign-in page.">
            <span className="relative block">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={value.password || ''}
                onChange={(e) => onChange({ password: e.target.value })}
                className={input(errors.password)}
                style={{ paddingRight: 40 }}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((s) => !s)}
                className="absolute inset-y-0 right-0 grid w-10 place-items-center text-slate-500 cursor-pointer"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </span>
          </Field>
        )}
      </section>

      <section>
        <h3 className="text-[14px] font-semibold text-slate-900">Access</h3>
        {isSuper && <p className="mt-1 text-[13px] text-slate-500">This is the super admin. That role stays, whatever is picked here.</p>}
        <div role="radiogroup" aria-label="Access" className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-300">
          {ACCESS.filter((a) => a.key !== 'support' || staff).map((a) => (
            <div key={a.key} className="px-3.5 py-3">
              <label className="flex cursor-pointer items-start gap-3">
                <input type="radio" name="access" checked={access === a.key} onChange={() => pickAccess(a.key)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#007aff]" />
                <span>
                  <span className="block text-[13px] font-semibold text-slate-900">{a.label}</span>
                  <span className="block text-[12px] text-slate-500">{a.note}</span>
                </span>
              </label>
              {a.key === 'staff' && access === 'staff' && (
                <div className="mt-2 grid grid-cols-2 pl-7">
                  {LEAD_CATEGORIES.map((c) => (
                    <label key={c.role} className="flex h-9 min-w-0 cursor-pointer items-center gap-2.5 text-[13px] text-slate-800">
                      <input type="checkbox" checked={roles.includes(c.role)} onChange={() => toggle(c.role)} className="h-4 w-4 shrink-0 accent-[#007aff]" />
                      <span className="truncate">{c.label}</span>
                    </label>
                  ))}
                </div>
              )}
              {a.key === 'support' && access === 'support' && (
                <div className="mt-2.5 pl-7">
                  <Field label="Works under">
                    <select aria-label="Works under" value={value.staffLogin || ''} onChange={(e) => onChange({ staffLogin: e.target.value })} className="h-10 w-full">
                      <option value="">Pick a staff member</option>
                      {(staff || []).map((s) => (
                        <option key={s.login} value={s.login}>
                          {`${s.firstName || ''} ${s.lastName || ''}`.trim() || s.login}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}
            </div>
          ))}
        </div>
        {errors.authorities && <p className="mt-1.5 text-[12px] font-medium text-red-600">{errors.authorities}</p>}
      </section>
    </form>
  );
}
