import React, { useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { findStaff, type StaffPerson } from '../../utils/staffList';
import UserAvatar from '../UserAvatar';
import SheetPopup, { PickList, type PickOption } from './SheetPopup';

export const staffChoices = (staff: StaffPerson[], noneLabel: string | null): PickOption[] => [
  ...(noneLabel === null ? [] : [{ value: '', label: noneLabel }]),
  ...staff.map((s) => ({ value: s.login, label: s.name, icon: <UserAvatar person={s} name={s.name} size={26} /> })),
];

/** A list of people with their photos; a normal select box cannot show pictures. */
const PersonPicker: React.FC<{
  label: string;
  staff: StaffPerson[];
  /** Leave it out for a button that only starts an action, with `placeholder` as its text */
  value?: string;
  placeholder?: string;
  /** Text of the choice that removes the person; null leaves that choice out */
  noneLabel?: string | null;
  disabled?: boolean;
  className: string;
  onPick: (login: string) => void;
}> = ({ label, staff, value, placeholder, noneLabel = 'Not assigned', disabled, className, onPick }) => {
  const button = useRef<HTMLButtonElement | null>(null);
  const closedAt = useRef(0);
  const [open, setOpen] = useState(false);
  const person = findStaff(staff, value);
  const name = person?.name || value || '';

  const options = staffChoices(staff, noneLabel);
  if (value && !person) options.splice(1, 0, { value, label: value, icon: <UserAvatar name={value} size={26} /> });

  return (
    // The list is drawn on the body, but its clicks still come through here: they must not open the row behind
    <span className="contents" onClick={(e) => e.stopPropagation()}>
      <button
        ref={button}
        type="button"
        aria-label={value === undefined ? label : `${label}: ${name || noneLabel}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        // A press on the button while the list is open has just closed it
        onClick={() => Date.now() - closedAt.current > 400 && setOpen(true)}
        className={className}
      >
        {name && <UserAvatar person={person} name={name} />}
        <span className="min-w-0 flex-1 truncate text-left">{placeholder || name || noneLabel}</span>
        <ChevronDown size={14} className="shrink-0 opacity-60" />
      </button>
      {open && button.current && (
        <SheetPopup
          anchor={button.current}
          label={label}
          menu
          width={Math.max(230, button.current.offsetWidth)}
          onClose={(back) => {
            closedAt.current = back ? 0 : Date.now();
            setOpen(false);
            if (back) button.current?.focus();
          }}
        >
          <PickList
            options={options}
            current={value === undefined ? '\0' : person?.login || value}
            onPick={(login) => {
              setOpen(false);
              button.current?.focus();
              if (value === undefined || login !== (person?.login || value)) onPick(login);
            }}
          />
        </SheetPopup>
      )}
    </span>
  );
};

export default PersonPicker;
