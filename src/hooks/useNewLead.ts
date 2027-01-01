import { useMemo, useState, type FormEvent } from 'react';
import { EMPTY_EXTRA, type NewLeadExtra } from '../components/leads/NewLeadExtraFields';
import { useAlert } from '../context/AlertContext';
import { useAuth } from '../context/AuthContext';
import crmService from '../services/api/crmService';
import type { Lead } from '../types';
import { isAdmin, isMarketing } from '../utils/rbac';
import { buildRemarkEntry, sanitizeRemarkText } from '../utils/remarks';

/**
 * What is typed in the form of a new lead, and how it is saved. The form itself is NewLeadForm.
 * `leads` are searched for somebody with the same phone number or email.
 */
export function useNewLead(leads: Lead[], defaultVisaType: string, onSaved: (lead: Lead) => unknown) {
  const { user: currentUser } = useAuth();
  const { showAlert } = useAlert();
  const [newLeadExtra, setNewLeadExtra] = useState<NewLeadExtra>(EMPTY_EXTRA);
  const [newLeadForm, setNewLeadForm] = useState<{
    salutation: string;
    customerName: string;
    phoneNumber: string;
    email: string;
    visaType: string;
    source: string;
  }>({
    salutation: '',
    customerName: '',
    phoneNumber: '',
    email: '',
    source: '',
    visaType: defaultVisaType,
  });

  // Real-time Duplicate Lead Detection for Candidate Intake
  const duplicateCandidate = useMemo(() => {
    const rawPhone = (newLeadForm.phoneNumber || '').replace(/\D/g, '');
    const rawEmail = (newLeadForm.email || '').trim().toLowerCase();
    if (rawPhone.length < 7 && !rawEmail) return null;

    return leads.find((l) => {
      const lPhone = (l.phoneNumber || l.phone || (l as any).mobile || '').replace(/\D/g, '');
      const lEmail = (l.email || '').trim().toLowerCase();
      const phoneMatch =
        rawPhone.length >= 7 &&
        lPhone.length >= 7 &&
        (lPhone.endsWith(rawPhone.slice(-10)) || rawPhone.endsWith(lPhone.slice(-10)));
      const emailMatch = Boolean(rawEmail && lEmail && lEmail === rawEmail);
      return phoneMatch || emailMatch;
    });
  }, [newLeadForm.phoneNumber, newLeadForm.email, leads]);

  const [submitting, setSubmitting] = useState<boolean>(false);

  const handleCreateLead = async (e: FormEvent) => {
    e.preventDefault();
    if (duplicateCandidate) {
      const cName = duplicateCandidate.customerName || duplicateCandidate.fullName || 'Candidate';
      const cContact = duplicateCandidate.phoneNumber || duplicateCandidate.email || '';
      const proceed = window.confirm(
        `Duplicate Warning:\n\nA candidate named "${cName}" (${cContact}) is already registered in the CRM.\n\nClick OK to create a separate duplicate record, or Cancel to go back.`
      );
      if (!proceed) return;
    }
    setSubmitting(true);
    const extra = newLeadExtra;
    const score = sanitizeRemarkText(extra.score);
    const notes = [
      score && `CGPA: ${score}`,
      extra.notes.trim() && buildRemarkEntry(extra.notes, currentUser?.firstName || currentUser?.login || 'Counselor'),
    ]
      .filter(Boolean)
      .join(' | ');
    // A lead that a staff member adds stays with that person; an admin may pick someone. For the marketing team the server picks
    const responsible = (isAdmin(currentUser) ? extra.assignedTo : isMarketing(currentUser) ? '' : currentUser?.login) || undefined;
    try {
      const newCustomer = await crmService.createCustomer({
        fullName: newLeadForm.customerName,
        phoneNumber: newLeadForm.phoneNumber,
        email: newLeadForm.email || undefined,
        location: extra.city.trim() || undefined,
      });

      let newLead: Lead;
      try {
        newLead = await crmService.createLead({
          externalId: 'lead_' + Date.now(),
          createdTime: new Date().toISOString(),
          platform: 'OTHER',
          status: 'CREATED',
          isOrganic: true,
          visaType: newLeadForm.visaType,
          assignedTo: responsible,
          notes: notes || undefined,
          customer: { id: newCustomer.id },
        });
      } catch (leadErr) {
        // Roll back the customer we just created so a failed save doesn't leave an orphan contact
        if (newCustomer?.id) {
          await crmService.deleteCustomer(newCustomer.id).catch(() => { });
        }
        throw leadErr;
      }

      // The lead itself is saved; a part that fails here is named, so it can be filled in on the lead page
      const notSaved: string[] = [];
      const savePart = async (label: string, save: () => Promise<any>) => {
        try {
          await save();
        } catch {
          notSaved.push(label);
        }
      };
      await savePart('visa program, responsible person, education, age, budget, closing date and payment', () =>
        crmService.upsertLeadPreference({ id: newLead.id } as Lead, {
          visaType: newLeadForm.visaType,
          assignedTo: responsible,
          educationalQualification: extra.educationalQualification || undefined,
          age: extra.age || undefined,
          budgetRange: extra.budgetRange.trim() || undefined,
          closingDate: extra.closingDate || undefined,
          paymentStatus: extra.paymentStatus || undefined,
          paymentDetails: extra.paymentDetails.trim() || undefined,
        })
      );
      await savePart('source', () => crmService.updateLeadSource(newLead.id, newLeadForm.source));
      if (newLeadForm.salutation || extra.address.trim() || extra.district) {
        await savePart('salutation, address and district', () =>
          crmService.updateLeadPersonal(newLead.id, { salutation: newLeadForm.salutation, address: extra.address.trim(), district: extra.district })
        );
      }
      if (extra.leadQuality) await savePart('lead quality', () => crmService.updateLeadQuality(newLead.id, extra.leadQuality));
      if (notSaved.length > 0) {
        showAlert({
          title: 'Some details not saved',
          message: `The lead was added, but these could not be saved: ${notSaved.join('; ')}. Open the lead and fill them in again.`,
        });
      }

      setNewLeadExtra(EMPTY_EXTRA);
      setNewLeadForm({
        salutation: '',
        customerName: '',
        phoneNumber: '',
        email: '',
        source: '',
        visaType: defaultVisaType,
      });
      await onSaved(newLead);
    } catch (err: any) {
      showAlert({ title: 'App', message: `Failed to save candidate: ${err?.message || 'Server error'}` });
    } finally {
      setSubmitting(false);
    }
  };

  return { newLeadForm, setNewLeadForm, newLeadExtra, setNewLeadExtra, duplicateCandidate, submitting, handleCreateLead };
}
