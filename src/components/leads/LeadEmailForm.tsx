import { useState, type FormEvent, type ReactNode } from 'react';
import { useAlert } from '../../context/AlertContext';
import type { LeadEmail } from '../../hooks/useLeadRecords';
import integrationsService from '../../services/api/integrationsService';
import type { Lead } from '../../types';

interface LeadEmailFormProps {
  lead: Lead;
  /** The Gmail account of the user */
  from: string;
  onSent: (email: LeadEmail) => Promise<unknown>;
  onClose: () => void;
}

const LABEL = 'w-16 shrink-0 text-[13px] text-slate-400 font-medium';

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex items-center gap-4 px-5 py-2.5">
      <span className={LABEL}>{label}</span>
      {children}
    </label>
  );
}

/** Writes an email to a lead and sends it from the user's own Gmail, like the form on the staff's lead page. */
export default function LeadEmailForm({ lead, from, onSent, onClose }: LeadEmailFormProps) {
  const { showAlert } = useAlert();
  const [to, setTo] = useState(lead.email || '');
  const [subject, setSubject] = useState('Regarding your inquiry - SSA SalesHub');
  const [body, setBody] = useState(`Hi ${lead.customerName || 'Candidate'},\n\n`);
  const [sending, setSending] = useState(false);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const email = { to: to.trim(), subject: subject.trim(), body };
    setSending(true);
    try {
      await integrationsService.sendTestEmail(email);
      await onSent({ id: `${Date.now()}`, from, ...email, sentAt: new Date().toISOString() });
      onClose();
      showAlert({ title: 'Email Sent', message: `Email sent to ${email.to}.` });
    } catch (err: any) {
      showAlert({ title: 'Email Failed', message: err?.response?.data?.error || err?.message || 'Failed to send email.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="card sec mb-4">
      <form onSubmit={send} className="divide-y divide-slate-200">
        <div className="flex items-center gap-4 px-5 py-3">
          <span className={LABEL}>From</span>
          <span className="truncate text-[13px] font-semibold text-slate-900">{from}</span>
        </div>
        <Line label="To">
          <input type="email" required value={to} onChange={(e) => setTo(e.target.value)} className="h-9 min-w-0 flex-1" />
        </Line>
        <Line label="Subject">
          <input type="text" required value={subject} onChange={(e) => setSubject(e.target.value)} className="h-9 min-w-0 flex-1" />
        </Line>
        <div className="p-5">
          <textarea required aria-label="Message" rows={8} value={body} onChange={(e) => setBody(e.target.value)} className="w-full resize-y leading-relaxed" />
        </div>
        <div className="flex items-center justify-between px-5 py-3.5">
          <button type="submit" disabled={sending} className="btn p">
            {sending ? 'Sending…' : 'Send Email'}
          </button>
          <button type="button" disabled={sending} onClick={onClose} className="btn">
            Discard
          </button>
        </div>
      </form>
    </section>
  );
}
