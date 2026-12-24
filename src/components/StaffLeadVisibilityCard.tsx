import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import axiosClient from '../services/api/axiosClient';
import { useAlert } from '../context/AlertContext';
import DateField from './DateField';

/** Admin only: the date from which staff see leads. Older leads are hidden from staff, never deleted. */
export default function StaffLeadVisibilityCard({ alwaysOpen = false }: { alwaysOpen?: boolean }) {
  const { showAlert } = useAlert();
  const [expanded, setExpanded] = useState(false);
  const open = alwaysOpen || expanded;
  const [date, setDate] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    axiosClient
      .get('/api/app-settings/staff-lead-cutoff')
      .then((res: any) => {
        setDate(res?.date || '');
        setSaved(res?.date || '');
      })
      .catch(() => {});
  }, []);

  const save = async (value: string) => {
    setSaving(true);
    try {
      const res: any = await axiosClient.put('/api/app-settings/staff-lead-cutoff', { date: value });
      setDate(res?.date || '');
      setSaved(res?.date || '');
      showAlert({
        title: 'Staff lead visibility',
        message: res?.date ? `Staff now see leads created from ${res.date}.` : 'Staff now see all leads.',
        icon: 'success',
        buttonText: 'Done',
        autoCloseMs: 2500,
      });
      window.dispatchEvent(new Event('crm-data-updated'));
    } catch (e: any) {
      showAlert({ title: 'Staff lead visibility', message: e?.message || 'Could not save.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card sec">
      <div className="hd" style={{ cursor: alwaysOpen ? 'default' : 'pointer', borderBottom: open ? undefined : 'none' }} onClick={() => setExpanded((o) => !o)}>
        <h3>Staff lead visibility</h3>
        {!alwaysOpen && (
          <button type="button" className="lk" aria-expanded={open} aria-label="Show staff lead visibility">
            <ChevronDown size={18} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
          </button>
        )}
      </div>
      {open && (
        <div className="bd">
          <p style={{ margin: '0 0 12px', fontSize: 13 }}>
            Staff only see leads created on or after this date. Older leads are hidden from staff, not deleted. Admins always see every lead.
          </p>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <DateField
              aria-label="Show staff leads from this date"
              value={date}
              onChange={setDate}
              style={{ height: 36, padding: '0 10px', borderRadius: 8, border: '1px solid var(--line, #e3e6ea)', background: 'var(--card, #fff)', color: 'var(--text, #172B4D)' }}
            />
            <button type="button" className="b" disabled={saving || date === saved} onClick={() => save(date)}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            {saved && (
              <button type="button" className="lk" disabled={saving} onClick={() => save('')}>
                Show staff all leads
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
