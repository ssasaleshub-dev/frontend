import { USER_ROLES } from '../config/constants';
import type { User } from '../types';

export interface StaffPerson {
  login: string;
  name: string;
  imageUrl?: string;
  admin: boolean;
}

export const toStaffPerson = (u: User): StaffPerson => ({
  login: u.login,
  name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.login,
  imageUrl: u.imageUrl || undefined,
  admin: !!u.authorities?.some((a) => a === USER_ROLES.ADMIN || a === USER_ROLES.SUPER_ADMIN),
});

/** The answer of the users API, as a plain list or as a page. Support staff and the marketing team are left out: they are never responsible for a lead. */
export const toStaffList = (users: any): StaffPerson[] => {
  const list = Array.isArray(users) ? users : users?.content;
  return Array.isArray(list) ? list.filter((u: User) => !u.authorities?.some((a) => a === USER_ROLES.SUPPORT_STAFF || a === USER_ROLES.MARKETING)).map(toStaffPerson) : [];
};

/** Names and photos of the people on the leads, for the marketing team, who may not read the user list. */
export const toLeadPeople = (people: any): StaffPerson[] =>
  Array.isArray(people) ? people.map((p) => ({ ...toStaffPerson(p), admin: !!p.admin })) : [];

export const findStaff = <T extends { login: string }>(staff: T[], login?: string | null): T | undefined =>
  login ? staff.find((s) => s.login.toLowerCase() === login.toLowerCase()) : undefined;
