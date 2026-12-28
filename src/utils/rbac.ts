import { LEAD_CATEGORIES, USER_ROLES, categoryOf, type LeadCategory } from '../config/constants';
import type { User } from '../types';

/**
 * RBAC Helper Utilities for SSA Sales Hub CRM
 */

export const isAdmin = (user: User | null | undefined): boolean => {
  if (!user) {
    try {
      const stored = localStorage.getItem('ssa_user') || localStorage.getItem('user');
      if (stored) {
        const parsed = JSON.parse(stored);
        const l = (parsed.login || '').toLowerCase().trim();
        if (
          l === 'admin' ||
          l === 'administrator' ||
          parsed.authorities?.includes(USER_ROLES.ADMIN) ||
          parsed.roles?.includes(USER_ROLES.ADMIN)
        ) {
          return true;
        }
      }
    } catch {}
    return false;
  }
  const login = (user.login || '').toLowerCase().trim();
  if (login === 'admin' || login === 'administrator') return true;
  if ((user as any).role === 'admin' || (user as any).role === 'ADMIN') return true;
  if (user.authorities?.includes(USER_ROLES.ADMIN)) return true;
  if ((user as any).roles?.includes(USER_ROLES.ADMIN)) return true;
  return false;
};

/** Only the real role counts here: no shortcut by login name. */
export const isSuperAdmin = (user: User | null | undefined): boolean => {
  return Boolean(user?.authorities?.includes(USER_ROLES.SUPER_ADMIN));
};

/** Works under one staff member and sees only the leads given to them. */
export const isSupportStaff = (user: User | null | undefined): boolean =>
  Boolean(user?.authorities?.includes(USER_ROLES.SUPPORT_STAFF)) && !isAdmin(user);

/** The digital marketing team: their own pages, where they look at all leads but change none. */
export const isMarketing = (user: User | null | undefined): boolean =>
  Boolean(user?.authorities?.includes(USER_ROLES.MARKETING)) && !isAdmin(user);

/** The same, right after signing in: the token is there before the account is. */
export const isMarketingToken = (token: string | null): boolean => {
  try {
    return atob((token || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/')).includes(USER_ROLES.MARKETING);
  } catch {
    return false;
  }
};

/** Lead categories held by a list of roles, in the order shown everywhere. */
export const categoriesOfRoles = (roles: readonly string[] | undefined): LeadCategory[] =>
  LEAD_CATEGORIES.filter((c) => roles?.includes(c.role));

/** Categories this user may see: all for admins, only the assigned ones for staff. */
export const getUserCategories = (user: User | null | undefined): LeadCategory[] =>
  isAdmin(user) ? [...LEAD_CATEGORIES] : categoriesOfRoles(user?.authorities);

/** Keeps the leads this user may see: assigned categories, plus leads given to them personally. */
export function filterLeadsByUserRole(leads: any[] = [], user: User | null | undefined = null): any[] {
  if (!Array.isArray(leads)) return [];
  // The server sends support staff only the leads given to them, of any category
  if (isAdmin(user) || isSupportStaff(user) || isMarketing(user)) return leads;
  const allowed = new Set(categoriesOfRoles(user?.authorities).map((c) => c.type));
  const login = (user?.login || '').trim().toLowerCase();
  return leads.filter((lead) => {
    const assignee = String(lead?.assignedTo || '').trim().toLowerCase();
    if (login && assignee === login) return true;
    // Short records carry no category at all; the server has already checked those
    if (lead?.visaType === undefined) return true;
    const category = categoryOf(lead.visaType);
    return Boolean(category && allowed.has(category.type));
  });
}

export interface RoleBadgeInfo {
  label: string;
  emoji: string;
  displayText: string;
  badgeClass: string;
  deskTitle: string;
}

/** Short name of what the user does: "Admin", "Work Visa Staff", or the categories they handle. */
export const getRoleBadgeInfo = (user: User | null | undefined): RoleBadgeInfo => {
  if (isAdmin(user)) {
    return {
      label: 'Admin',
      emoji: '',
      displayText: 'Admin',
      badgeClass: 'text-[#1c1c1e] font-medium',
      deskTitle: 'Super Administrator',
    };
  }
  if (isSupportStaff(user)) {
    return {
      label: 'Support Staff',
      emoji: '',
      displayText: 'Support Staff',
      badgeClass: 'text-[#1c1c1e] font-medium',
      deskTitle: 'Support Staff',
    };
  }
  if (isMarketing(user)) {
    return {
      label: 'Marketing team',
      emoji: '',
      displayText: 'Marketing team',
      badgeClass: 'text-[#1c1c1e] font-medium',
      deskTitle: 'Marketing team',
    };
  }
  const labels = categoriesOfRoles(user?.authorities).map((c) => c.label);
  if (labels.length > 0) {
    const all = labels.join(', ');
    return {
      label: all,
      emoji: '',
      displayText:
        labels.length === 1 ? `${all} Staff` : labels.length === 2 ? all : `${labels[0]}, ${labels[1]} +${labels.length - 2}`,
      badgeClass: 'text-[#1c1c1e] font-medium',
      deskTitle: all,
    };
  }
  return {
    label: 'Counselor',
    emoji: '',
    displayText: 'Counselor',
    badgeClass: 'text-[#1c1c1e] font-medium',
    deskTitle: 'Counselor',
  };
};

export const getDisplayName = (user: User | null | undefined): string => {
  if (!user) return 'Staff';
  if (user.firstName || user.lastName) {
    const fn = (user.firstName || '').trim();
    const ln = (user.lastName || '').trim();
    if (fn && ln && fn.toLowerCase() === ln.toLowerCase()) {
      return fn;
    }
    if (fn && !ln) return fn;
    if (!fn && ln) return ln;
    return `${fn} ${ln}`.trim();
  }
  return user.login || 'Staff';
};
