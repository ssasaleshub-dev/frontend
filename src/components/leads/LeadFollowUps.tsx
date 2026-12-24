import React, { useState } from 'react';
import { formatIndianDate } from '../../utils/dateTimeUtils';
import { allFollowUps, type FollowUp } from '../../utils/followUps';

/** Follow-ups 1 to 6, each with a date and its own feedback box. */
const LeadFollowUps: React.FC<{
  id?: string;
  /** null while loading */
  items: FollowUp[] | null;
  failed: boolean;
  onRetry: () => void;
  onSave: (changed: FollowUp[]) => Promise<void>;
}> = ({ id, items, failed, onRetry, onSave }) => {
  // What was there when Edit was pressed, and what is typed now
  const [before, setBefore] = useState<FollowUp[]>([]);
  const [draft, setDraft] = useState<FollowUp[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const startEdit = () => {
    const now = allFollowUps(items || []);
    setBefore(now);
    setDraft(now);
    setError('');
  };

  const change = (step: number, part: Partial<FollowUp>) =>
    setDraft((prev) => prev && prev.map((f) => (f.step === step ? { ...f, ...part } : f)));

  const save = async () => {
    if (!draft) return;
    // Only the changed ones are sent, so another person's work on the others is not overwritten
    const changed = draft
      .map((f) => ({ ...f, date: f.date || null, feedback: (f.feedback || '').trim() || null }))
      .filter((f, i) => f.date !== before[i].date || f.feedback !== before[i].feedback);
    if (changed.length === 0) {
      setDraft(null);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(changed);
      setDraft(null);
    } catch (err: any) {
      setError(err?.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card sec follow-ups" id={id}>
      <h3>
        <span>Follow-up</span>
        {items && !draft && (
          <button type="button" onClick={startEdit}>
            Edit
          </button>
        )}
      </h3>

      {!items ? (
        <p className="fu-info">
          {failed ? (
            <>
              Could not load the follow-ups.{' '}
              <button type="button" onClick={onRetry}>
                Try again
              </button>
            </>
          ) : (
            'Loading…'
          )}
        </p>
      ) : draft ? (
        <>
          {draft.map((f) => (
            <div className="fu-row" key={f.step}>
              <label>
                Follow-up {f.step}
                <input type="date" value={f.date || ''} disabled={saving} onChange={(e) => change(f.step, { date: e.target.value })} />
              </label>
              <label>
                Follow-up {f.step} feedback
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={f.feedback || ''}
                  disabled={saving}
                  onChange={(e) => change(f.step, { feedback: e.target.value })}
                />
              </label>
            </div>
          ))}
          {error && (
            <p className="fu-error" role="alert">
              {error}
            </p>
          )}
          <div className="fu-buttons">
            <button type="button" className="btn" disabled={saving} onClick={() => setDraft(null)}>
              Cancel
            </button>
            <button type="button" className="btn p" disabled={saving} onClick={save}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </>
      ) : (
        allFollowUps(items).map((f) => (
          <div className="fu-row" key={f.step}>
            <div>
              <small>Follow-up {f.step}</small>
              <span className={f.date ? '' : 'none'}>{f.date ? formatIndianDate(f.date) : '—'}</span>
            </div>
            <div>
              <small>Follow-up {f.step} feedback</small>
              <span className={f.feedback ? '' : 'none'}>{f.feedback || '—'}</span>
            </div>
          </div>
        ))
      )}
    </section>
  );
};

export default LeadFollowUps;
