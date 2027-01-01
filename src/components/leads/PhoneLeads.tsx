import React, { useEffect, useRef } from 'react';
import { Download } from 'lucide-react';
import { CANONICAL_LEAD_STATUSES, visaTypeLabel } from '../../config/constants';
import { shownCallResult } from '../../utils/callResult';
import { timeAgo } from '../../utils/dateTimeUtils';
import { leadNo } from '../../utils/leadNumber';
import { STAGE_STEPS, activityTitle, activityWhen, isOverdue, plainComment, stageLabel, stageStep, type NextActivity } from '../../utils/leadOverview';
import { QUALITY_TEXT, qualityOf } from '../../utils/leadQuality';
import { findStaff, type StaffPerson } from '../../utils/staffList';
import type { Lead } from '../../types';
import UserAvatar from '../UserAvatar';
import { SkeletonBlock } from '../common/SkeletonLoader';
import CreateLead from './CreateLead';

interface Props {
  leads: Lead[];
  /** How many leads fit the filters, and how many there are in each stage */
  found: number;
  total: number;
  stageCounts: Record<string, number>;
  stage: string;
  onStage: (stage: string) => void;
  /** How much each person has; pressing one shows only their leads */
  workload: { login: string; total: number; fresh: number }[];
  owner: string;
  onOwner: (login: string) => void;
  staff: StaffPerson[];
  activityOf: (lead: Lead) => NextActivity | undefined;
  /** The search box with its filters */
  search: React.ReactNode;
  loading: boolean;
  error: string;
  onRetry: () => void;
  onReset: () => void;
  onOpen: (lead: Lead) => void;
  onExport: () => void;
  onCreated: () => unknown;
  /** Stands at the end of the list while there are more leads to show */
  more: React.ReactNode;
}

const cameIn = (l: Lead) => l.createdTime || l.createdAt || '';

/** The marketing team's Leads page on a phone, in the same frame as the staff's phone list (.crm-k). */
export default function PhoneLeads(p: Props) {
  const tabs = useRef<HTMLDivElement | null>(null);
  const nameOf = (login: string) => findStaff(p.staff, login)?.name || login;

  // The chosen stage is always in view, also when it was chosen on the home page
  useEffect(() => {
    const box = tabs.current;
    const on = box?.querySelector<HTMLElement>('.on');
    if (box && on) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [p.stage, p.loading]);

  const pick = (change: () => void) => {
    change();
    window.scrollTo(0, 0);
  };

  const row = (l: Lead) => {
    const phone = String(l.phoneNumber || '').replace(/\D/g, '');
    const full = phone.length === 10 ? '91' + phone : phone;
    const step = stageStep(l.status);
    const call = shownCallResult(l);
    const quality = qualityOf(l);
    const next = p.activityOf(l);
    const late = next && isOverdue(next);
    // The newest comment stands last; a call result is already shown beside the stage
    const comment = plainComment(l.notes).split(' · ').pop()?.trim() || '';
    const repeats = !!call && comment.toLowerCase().startsWith(call.label.toLowerCase());
    const said = repeats ? comment.slice(call.label.length).replace(/^[:\s]+/, '') : comment;
    return (
      <div key={String(l.id)} onClick={() => p.onOpen(l)} className="lead flex cursor-pointer items-center gap-1 border-b border-[var(--line)] py-3 pl-5 pr-2 active:bg-[var(--soft)]">
        <div className="min-w-0 flex-1 space-y-[3px]">
          <p className="flex items-baseline gap-1.5 leading-[21px]">
            <span className="truncate text-[16px] font-semibold">{l.customerName || 'No name'}</span>
            <span className="shrink-0 text-[12.5px] text-[var(--muted)]">{visaTypeLabel(l.visaType)}</span>
          </p>
          <p className="truncate text-[13px] text-[var(--muted)]">{[leadNo(l), l.phoneNumber, l.city].filter(Boolean).join(' · ')}</p>
          <p className="flex items-center gap-2 truncate text-[13px]">
            <span className={`font-semibold ${step ? '' : 'text-red-600'}`}>{stageLabel(l.status)}</span>
            {step > 0 && (
              <span aria-hidden="true" className="flex shrink-0 gap-[2px]">
                {Array.from({ length: STAGE_STEPS }, (_, i) => (
                  <i key={i} className={`h-[5px] w-[6px] rounded-[1px] ${i >= step ? 'bg-[var(--line)]' : step === STAGE_STEPS ? 'bg-emerald-500' : 'bg-[var(--blue)]'}`} />
                ))}
              </span>
            )}
            {call && <span className={`truncate font-medium ${call.color}`}>{call.label}</span>}
            {quality && <span className={`font-semibold ${QUALITY_TEXT[quality]}`}>{quality}</span>}
          </p>
          {said && <p className="truncate text-[13px] text-[var(--muted)]">{said}</p>}
          {next && (
            <p className={`truncate text-[13px] font-medium ${late ? 'text-red-600' : ''}`}>
              {late ? 'Overdue' : 'Next'}: {activityWhen(next)}, {activityTitle(next)}
            </p>
          )}
          <p className="flex items-center gap-1.5 truncate pt-0.5 text-[12.5px] text-[var(--muted)]">
            {l.assignedTo ? (
              <>
                <UserAvatar person={findStaff(p.staff, l.assignedTo)} name={nameOf(l.assignedTo)} size={18} />
                <span className="truncate">{nameOf(l.assignedTo)}</span>
              </>
            ) : (
              <span className="font-semibold text-red-600">Unassigned</span>
            )}
            <span className="shrink-0">· {timeAgo(cameIn(l))}</span>
          </p>
        </div>
        {phone && (
          <div className="ac" onClick={(e) => e.stopPropagation()}>
            <a href={`https://wa.me/${full}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${l.customerName || ''}`}>
              <img src="/icons/whatsapp.png" alt="" className="h-[22px] w-[22px] object-contain" />
            </a>
            <a href={`tel:+${full}`} aria-label={`Call ${l.customerName || ''}`}>
              <img src="/icons/phone.png" alt="" className="h-[22px] w-[22px] object-contain" />
            </a>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="crm-k">
      <div className="top">
        <div className="hd">
          <h1>
            Leads<span>{p.loading ? '' : p.found}</span>
          </h1>
          <i></i>
          <button type="button" className="ib" aria-label="Export" onClick={p.onExport}>
            <Download />
          </button>
        </div>
        {p.search}
        <div className="tabs" ref={tabs} role="group" aria-label="Stage">
          {[{ value: 'ALL', label: 'All', count: p.total }, ...CANONICAL_LEAD_STATUSES.map((s) => ({ value: s.value as string, label: s.label as string, count: p.stageCounts[s.value] || 0 }))]
            .filter((t) => t.value === 'ALL' || t.count > 0 || t.value === p.stage)
            .map((t) => (
              <button key={t.value} type="button" aria-pressed={t.value === p.stage} className={`tab ${t.value === p.stage ? 'on' : ''}`} onClick={() => pick(() => p.onStage(t.value))}>
                {t.label}
                <i>{p.loading ? '' : t.count}</i>
              </button>
            ))}
        </div>
      </div>

      {p.error && (
        <div role="alert" className="mx-5 mt-3 flex items-center justify-between gap-3 rounded-xl bg-red-50 px-3 py-2 text-[13px] text-red-700">
          <span>{p.error}</span>
          <button type="button" onClick={p.onRetry} className="shrink-0 font-semibold underline">
            Retry
          </button>
        </div>
      )}

      {p.workload.length > 0 && (
        <div className="flex gap-2 overflow-x-auto px-5 pb-1 pt-3" style={{ scrollbarWidth: 'none' }}>
          {p.workload.map((w) => {
            const on = p.owner.toLowerCase() === w.login.toLowerCase();
            return (
              <button
                key={w.login}
                type="button"
                aria-pressed={on}
                aria-label={`Leads of ${nameOf(w.login)}`}
                onClick={() => pick(() => p.onOwner(on ? 'ALL' : w.login))}
                className={`flex min-w-[46%] flex-1 items-center gap-2.5 rounded-xl bg-[var(--soft)] px-3 py-2 text-left ${on ? 'ring-[1.5px] ring-inset ring-[var(--text)]' : ''}`}
              >
                <UserAvatar person={findStaff(p.staff, w.login)} name={nameOf(w.login)} size={30} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2 text-[14px] font-semibold">
                    <span className="truncate">{nameOf(w.login)}</span>
                    {w.total}
                  </span>
                  <span className="block truncate text-[12px] text-[var(--muted)]">{w.fresh ? `${w.fresh} not worked` : 'All worked'}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div aria-busy={p.loading}>
        {p.loading &&
          [62, 48, 70, 55, 66, 50, 60].map((w) => (
            <div key={w} className="space-y-2 border-b border-[var(--line)] px-5 py-3.5">
              <SkeletonBlock dark className="h-4" width={`${w - 15}%`} />
              <SkeletonBlock dark className="h-3" width={`${w}%`} />
              <SkeletonBlock dark className="h-3" width={`${w - 8}%`} />
            </div>
          ))}
        {p.leads.map(row)}
      </div>
      {!p.loading && !p.error && p.found === 0 && (
        <div className="em">
          <b>No leads match</b>
          <button type="button" onClick={p.onReset} className="h-11 px-4 font-semibold">
            <span className="text-[#007aff]">Clear all filters</span>
          </button>
        </div>
      )}
      {p.more}

      <CreateLead round onSaved={p.onCreated} />
    </div>
  );
}
