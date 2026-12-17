import React, { useMemo } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { CANONICAL_LEAD_STATUSES, LEAD_STATUSES, visaTypeLabel } from '../../config/constants';
import callTrackingService from '../../services/callTrackingService';
import { useOwnCallStatuses } from '../../services/ownCallStatuses';
import type { Lead } from '../../types';
import { CALL_RESULTS, lastCallResult, ownStatusValue } from '../../utils/callResult';
import { formatIndianDate } from '../../utils/dateTimeUtils';
import { encryptLeadId } from '../../utils/leadIdCrypto';

const MAX_SHOWN = 40;
// New leads already have their own list on the dashboard, and nothing is left to do for lost ones
const NOT_LISTED = ['CREATED', 'LOST'];

const receivedAt = (l: Lead) => l.createdTime || l.createdAt || '';
const linkCls = 'text-[13px] font-medium hover:underline cursor-pointer';

/** The person's leads, one list for each lead status and call status. A status without leads is not shown. */
const StatusLists: React.FC<{ leads: Lead[]; login: string; navigate: NavigateFunction }> = ({ leads, login, navigate }) => {
  const own = useOwnCallStatuses(login);

  const lists = useMemo(() => {
    const newestFirst = [...leads].sort((a, b) => (new Date(receivedAt(b)).getTime() || 0) - (new Date(receivedAt(a)).getTime() || 0));
    const withCall = newestFirst.map((lead) => ({ lead, call: lastCallResult(lead)?.value }));
    return [
      ...CANONICAL_LEAD_STATUSES.filter((s) => !NOT_LISTED.includes(s.value)).map((s) => ({
        key: `status=${s.value}`,
        title: s.label,
        kind: 'Lead status',
        items: newestFirst.filter((l) => l.status === s.value),
      })),
      ...[...CALL_RESULTS, ...own.map((label) => ({ value: ownStatusValue(label), label }))].map((s) => ({
        key: `call=${encodeURIComponent(s.value)}`,
        title: s.label,
        kind: 'Call status',
        items: withCall.filter((x) => x.call === s.value).map((x) => x.lead),
      })),
    ].filter((list) => list.items.length > 0);
  }, [leads, own]);

  if (lists.length === 0) return null;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      {lists.map((list) => (
        <section key={list.key} aria-label={list.title} className="flex max-h-[420px] flex-col rounded-2xl border border-slate-200 bg-white">
          <header className="flex shrink-0 items-end justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">
                {list.title} <span className="font-medium tabular-nums text-slate-500">{list.items.length}</span>
              </h2>
              <p className="text-xs text-slate-500">{list.kind}</p>
            </div>
            {list.items.length > MAX_SHOWN && (
              <button type="button" onClick={() => navigate(`/leads?${list.key}`)} className={`${linkCls} text-blue-600`}>
                See all {list.items.length}
              </button>
            )}
          </header>
          <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto">
            {list.items.slice(0, MAX_SHOWN).map((l) => {
              const digits = (l.phoneNumber || '').replace(/\D/g, '');
              // A lead status list names the call status and the other way round
              const other = list.kind === 'Lead status' ? lastCallResult(l)?.label : LEAD_STATUSES[l.status || 'CREATED']?.label;
              return (
                <li key={l.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <button type="button" onClick={() => navigate(`/leads/${encryptLeadId(l.id)}`)} className="min-w-0 cursor-pointer text-left">
                      <div className="truncate text-[14px] font-semibold text-slate-900">{l.customerName || 'Candidate'}</div>
                      <div className="truncate text-xs text-slate-500">
                        {[l.phoneNumber, l.visaType && visaTypeLabel(l.visaType), l.city, other].filter(Boolean).join(' · ')}
                      </div>
                    </button>
                    <span className="shrink-0 text-xs text-slate-600">{receivedAt(l) ? formatIndianDate(receivedAt(l)) : ''}</span>
                  </div>
                  {digits && (
                    <div className="mt-2 flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => callTrackingService.startTrackedCall(l.phoneNumber!, l.id, l.customerName ?? null)}
                        className={`${linkCls} text-blue-600`}
                      >
                        Call
                      </button>
                      <a
                        href={`https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`}
                        target="_blank"
                        rel="noreferrer"
                        className={`${linkCls} text-green-700`}
                      >
                        WhatsApp
                      </a>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
};

export default StatusLists;
