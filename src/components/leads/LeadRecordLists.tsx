import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { useLeadRecords, type LeadEmail } from '../../hooks/useLeadRecords';
import { formatIndianDateTime } from '../../utils/dateTimeUtils';

/** The box around a list that is only to look at, with what to say while there is nothing in it. */
function List({ state, count, empty, onRetry, children }: { state: 'loading' | 'ready' | 'failed'; count: number; empty: string; onRetry: () => void; children: ReactNode }) {
  return (
    <div className="card">
      {state === 'failed' && (
        <p role="alert" className="px-5 py-3 text-[13px] text-red-700">
          Could not load the list.{' '}
          <button type="button" onClick={onRetry} className="font-semibold underline cursor-pointer">
            Try again
          </button>
        </p>
      )}
      {count === 0 && state !== 'failed' && <p className="px-5 py-8 text-center text-[13px] text-slate-500">{state === 'loading' ? 'Loading…' : empty}</p>}
      {count > 0 && <ul className="divide-y divide-slate-100">{children}</ul>}
    </div>
  );
}

/** The documents of a lead, to open. Staff and admins add them on their own page. */
export function LeadDocumentList({ leadId }: { leadId: string }) {
  const { list, state, reload } = useLeadRecords('documents', leadId);
  return (
    <List state={state} count={list.length} empty="No documents yet" onRetry={reload}>
      {list.map((d) => (
        <li key={d.id}>
          <a href={d.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
            <span className="min-w-0 flex-1">
              <span className="block break-words text-[13px] font-semibold text-[var(--text)]">{d.name}</span>
              <span className="mt-0.5 block text-[12px] text-slate-500">
                {d.docType} · {formatIndianDateTime(d.uploadedAt)}
              </span>
            </span>
            <ExternalLink size={16} className="shrink-0 text-slate-500" />
          </a>
        </li>
      ))}
    </List>
  );
}

/** The emails sent to a lead from the CRM, to read. */
export function LeadEmailList({ list, state, reload }: { list: LeadEmail[]; state: 'loading' | 'ready' | 'failed'; reload: () => void }) {
  return (
    <List state={state} count={list.length} empty="No emails yet" onRetry={reload}>
      {list.map((m) => (
        <li key={m.id} className="px-5 py-3">
          <p className="break-words text-[13px] font-semibold text-[var(--text)]">{m.subject}</p>
          <p className="mt-0.5 break-words text-[12px] text-slate-500">
            To {m.to} · {formatIndianDateTime(m.sentAt)}
          </p>
          <p className="mt-2 whitespace-pre-line break-words text-[13px] text-[var(--text)]">{m.body}</p>
        </li>
      ))}
    </List>
  );
}
