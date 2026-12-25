import { useEffect, useState } from 'react';
import crmService from '../services/api/crmService';
import type { Lead, User } from '../types';
import { isAdmin } from './rbac';
import { toStaffPerson, type StaffPerson } from './staffList';

/** Someone who works on leads that one staff member gives them. */
export interface SupportPerson extends StaffPerson {
  /** The staff member they work under */
  staffLogin: string;
}

const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** Admins get everyone, staff get their own support staff, and support staff get themselves. */
export const useSupportStaff = (): SupportPerson[] => {
  const [people, setPeople] = useState<SupportPerson[]>([]);
  useEffect(() => {
    let alive = true;
    crmService
      .getSupportStaff()
      .then((list) => alive && setPeople(Array.isArray(list) ? list.map((u) => ({ ...toStaffPerson(u), staffLogin: u.staffLogin || '' })) : []))
      .catch(() => {}); // Without the list, pages look as they do when there is no support staff
    return () => {
      alive = false;
    };
  }, []);
  return people;
};

/** A lead can only go to the support staff of its responsible person. */
export const supportChoices = (people: SupportPerson[], lead: Lead): SupportPerson[] =>
  people.filter((p) => same(p.staffLogin, lead.assignedTo));

/** Admins, and the staff member who is responsible for the lead. */
export const canGiveToSupport = (user: User | null | undefined, lead: Lead): boolean =>
  !!lead.assignedTo && (isAdmin(user) || same(user?.login, lead.assignedTo));

/** Gives leads to a support person ('' takes them back). Returns how many changed; the server skips leads that are not allowed. */
export const giveToSupport = async (leads: Lead[], login: string): Promise<number> => {
  let updated = 0;
  for (let i = 0; i < leads.length; i += 500) {
    const res = await crmService.assignSupport(leads.slice(i, i + 500).map((l) => String(l.id)), login);
    updated += res?.updated || 0;
  }
  return updated;
};

/** One line that says what happened after giving many leads at once. */
export const supportResult = (updated: number, asked: number, name: string): string => {
  const done = name ? `${updated} of ${asked} leads given to ${name}` : `${updated} of ${asked} leads taken back`;
  return updated < asked && name ? `${done}. The others were not changed` : done;
};
