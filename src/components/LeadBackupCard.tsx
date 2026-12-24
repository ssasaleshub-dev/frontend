import React, { useEffect, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import axiosClient from '../services/api/axiosClient';
import { useAlert } from '../context/AlertContext';
import { formatIndianDateTime } from '../utils/dateTimeUtils';

interface BackupEntry {
  date: string;
  manual: boolean;
  status: 'SENT' | 'FAILED' | 'SENDING';
  totalLeads?: number | null;
  newLeads?: number | null;
  recipients?: string | null;
  error?: string | null;
  time?: string | null;
}

interface BackupSettings {
  enabled: boolean;
  emails: string[];
  history: BackupEntry[];
}

const URL = '/api/app-settings/lead-backup';
const TITLE = 'Daily lead backup';
const STATUS = {
  SENT: { label: 'Sent', color: 'var(--green, #1b8a3c)' },
  FAILED: { label: 'Not sent', color: 'var(--red, #d93025)' },
  SENDING: { label: 'Sending', color: 'var(--muted)' },
};

const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Super admin only: every night all leads are emailed as an Excel file to these addresses. */
export default function LeadBackupCard({ alwaysOpen = false }: { alwaysOpen?: boolean }) {
  const { showAlert } = useAlert();
  const [expanded, setExpanded] = useState(false);
  const open = alwaysOpen || expanded;
  const [data, setData] = useState<BackupSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState<'' | 'save' | 'send'>('');

  const load = () =>
    axiosClient
      .get(URL)
      .then((res: any) => {
        setData(res);
        setFailed(false);
      })
      .catch(() => setFailed(true));

  useEffect(() => {
    if (open) load();
  }, [open]);

  const save = async (enabled: boolean, emails: string[]) => {
    setBusy('save');
    try {
      setData((await axiosClient.put(URL, { enabled, emails })) as any);
      return true;
    } catch (e: any) {
      showAlert({ title: TITLE, message: e?.message || 'Could not save.' });
      return false;
    } finally {
      setBusy('');
    }
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !email.trim()) return;
    if (await save(data.enabled, [...data.emails, email.trim()])) setEmail('');
  };

  const sendNow = async () => {
    setBusy('send');
    try {
      const sent = (await axiosClient.post(`${URL}/send-now`, {}, { timeout: 180000 })) as any as BackupEntry;
      if (sent.status === 'SENT') {
        showAlert({ title: TITLE, message: `Sent ${sent.totalLeads} leads to ${sent.recipients}.`, icon: 'success', buttonText: 'Done' });
      } else {
        showAlert({ title: TITLE, message: `Could not send the email. ${sent.error || ''}`.trim() });
      }
    } catch (e: any) {
      showAlert({ title: TITLE, message: e?.message || 'Could not send the email.' });
    } finally {
      setBusy('');
      load();
    }
  };

  return (
    <section className="card sec">
      <div className="hd" style={{ cursor: alwaysOpen ? 'default' : 'pointer', borderBottom: open ? undefined : 'none' }} onClick={() => setExpanded((o) => !o)}>
        <h3>{TITLE}</h3>
        {!alwaysOpen && (
          <button type="button" className="lk" aria-expanded={open} aria-label="Show daily lead backup">
            <ChevronDown size={18} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
          </button>
        )}
      </div>
      {open && !data && (
        <div className="bd">
          <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>{failed ? 'Could not load the backup settings.' : 'Loading…'}</p>
          {failed && (
            <button type="button" className="b" style={{ justifySelf: 'start' }} onClick={load}>
              Try again
            </button>
          )}
        </div>
      )}
      {open && data && (
        <div className="bd">
          <p style={{ margin: 0, fontSize: 13 }}>
            Every night after 12 AM, all leads are sent as an Excel file, with the new leads of that day in a second sheet.
          </p>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{data.enabled ? 'Backup is on' : 'Backup is off'}</span>
            <button type="button" className="b" disabled={!!busy} onClick={() => save(!data.enabled, data.emails)}>
              {data.enabled ? 'Turn off' : 'Turn on'}
            </button>
            <button type="button" className="b p" disabled={!!busy || !data.emails.length} onClick={sendNow}>
              {busy === 'send' ? 'Sending…' : 'Send now'}
            </button>
          </div>

          <div>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--muted)', marginBottom: 4 }}>Send to</div>
            {data.emails.map((address) => (
              <div key={address} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                <span style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{address}</span>
                <button
                  type="button"
                  className="lk"
                  aria-label={`Remove ${address}`}
                  title={data.enabled && data.emails.length === 1 ? 'Turn the backup off, or add another email first' : 'Remove'}
                  disabled={!!busy || (data.enabled && data.emails.length === 1)}
                  style={{ opacity: data.enabled && data.emails.length === 1 ? 0.35 : 1 }}
                  onClick={() => save(data.enabled, data.emails.filter((x) => x !== address))}
                >
                  <X size={16} />
                </button>
              </div>
            ))}
            {data.emails.length < 5 && (
              <form onSubmit={add} style={{ display: 'flex', gap: 10, marginTop: 10, maxWidth: 420 }}>
                <input type="email" aria-label="Email to add" value={email} onChange={(e) => setEmail(e.target.value)} style={{ minWidth: 0, flex: 1 }} />
                <button type="submit" className="b" disabled={!!busy || !email.trim()}>
                  Add
                </button>
              </form>
            )}
          </div>

          {data.history.length > 0 && (
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--muted)', marginBottom: 4 }}>Last backups</div>
              {data.history.map((h, i) => (
                <div key={`${h.date}-${h.time}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--line)', fontSize: 13 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>
                      {dayLabel(h.date)}
                      {h.manual ? ' · sent by hand' : ''}
                    </div>
                    <div style={{ color: 'var(--muted)', overflowWrap: 'anywhere' }}>
                      {h.status === 'FAILED' ? h.error : h.status === 'SENT' ? `${h.totalLeads} leads, ${h.newLeads} new` : ''}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flex: 'none' }}>
                    <div style={{ fontWeight: 600, color: STATUS[h.status]?.color }}>{STATUS[h.status]?.label || h.status}</div>
                    <div style={{ color: 'var(--muted)' }}>{h.time ? formatIndianDateTime(h.time, { fallback: '' }) : ''}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
