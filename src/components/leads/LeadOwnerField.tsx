import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { findStaff, toStaffPerson, type StaffPerson } from '../../utils/staffList';
import UserAvatar from '../UserAvatar';
import PersonPicker from './PersonPicker';

/** Admin picks the owner from a list; staff only read it, so they get plain text. */
const LeadOwnerField: React.FC<{
  owner?: string | null;
  myLogin?: string;
  canChange: boolean;
  saving: boolean;
  staff: StaffPerson[];
  onChange: (login: string) => void;
}> = ({ owner, myLogin, canChange, saving, staff, onChange }) => {
  const { user } = useAuth();
  const current = owner || '';

  if (!canChange) {
    if (!current) return <span className="text-slate-500">Not assigned</span>;
    const mine = current.toLowerCase() === (myLogin || '').toLowerCase();
    const person = mine && user ? toStaffPerson(user) : findStaff(staff, current);
    const name = person?.name || current;
    return (
      <span className="inline-flex items-center gap-2">
        <UserAvatar person={person} name={name} size={24} />
        {mine ? 'You' : name}
      </span>
    );
  }

  return <PersonPicker label="Responsible person" staff={staff} value={current} disabled={saving} onPick={onChange} className="owner-pick" />;
};

export default LeadOwnerField;
