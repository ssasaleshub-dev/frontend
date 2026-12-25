import React from 'react';
import { useAuth } from '../../context/AuthContext';
import type { Lead } from '../../types';
import { canGiveToSupport, supportChoices, type SupportPerson } from '../../utils/supportStaff';
import LeadOwnerField from './LeadOwnerField';
import PersonPicker from './PersonPicker';

/** Who helps the responsible person with this lead: a list for those who may change it, plain text for others. */
const LeadSupportField: React.FC<{
  lead: Lead;
  support: SupportPerson[];
  saving?: boolean;
  /** Look of the button; the lead page has its own */
  className?: string;
  onChange: (login: string) => void;
}> = ({ lead, support, saving = false, className = 'owner-pick', onChange }) => {
  const { user } = useAuth();
  const choices = supportChoices(support, lead);
  const current = lead.supportStaff || '';

  if (!canGiveToSupport(user, lead) || (!choices.length && !current)) {
    return <LeadOwnerField owner={current} myLogin={user?.login} canChange={false} saving={false} staff={support} onChange={onChange} />;
  }
  return <PersonPicker label="Support staff" staff={choices} value={current} disabled={saving} onPick={onChange} className={className} />;
};

export default LeadSupportField;
