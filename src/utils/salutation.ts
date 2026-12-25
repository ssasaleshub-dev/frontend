import type { Lead } from '../types';

/** How a candidate is addressed. The server knows the same names. */
export const SALUTATIONS = ['Mr', 'Mrs', 'Ms', 'Dr'] as const;

/** "Mr. Arun" when a salutation is saved, otherwise just the name. */
export const nameWithSalutation = (lead: Pick<Lead, 'salutation'>, name: string): string =>
  lead.salutation ? `${lead.salutation}. ${name}` : name;
