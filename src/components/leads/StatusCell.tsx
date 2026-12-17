import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { LEAD_STATUS_LIST } from '../../config/constants';
import { CALL_RESULTS, shownCallResult } from '../../utils/callResult';
import type { Lead } from '../../types';

const MENU_WIDTH = 170;
const MENU_HEIGHT = 110;

/** Shows a lead's status in the table; pressing it opens a list to change it on the spot. */
const StatusCell: React.FC<{
  lead: Lead;
  saving: boolean;
  onPick: (result: string) => void;
}> = ({ lead, saving, onPick }) => {
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const open = place !== null;

  const result = shownCallResult(lead);
  const stageValue = LEAD_STATUS_LIST.some((s) => s.value === lead.status) ? lead.status : 'CREATED';
  const stage = LEAD_STATUS_LIST.find((s) => s.value === stageValue)?.label || 'New Lead';

  const toggle = () => {
    if (open) return setPlace(null);
    const r = buttonRef.current!.getBoundingClientRect();
    const up = window.innerHeight - r.bottom < MENU_HEIGHT + 12;
    setPlace({
      left: Math.max(8, Math.min(r.left, window.innerWidth - MENU_WIDTH - 8)),
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    });
  };

  useLayoutEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setPlace(null);
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !buttonRef.current?.contains(t)) close();
    };
    const onScroll = (e: Event) => {
      if (!menuRef.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <button
        ref={buttonRef}
        type="button"
        disabled={saving}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Change status of ${lead.customerName || 'candidate'}`}
        onClick={toggle}
        className={`flex w-full items-center justify-between gap-1 rounded-lg border px-2 py-1 text-left transition-colors cursor-pointer disabled:cursor-default disabled:opacity-60 ${
          open ? 'border-slate-400 bg-white' : 'border-slate-200 bg-white hover:border-slate-400'
        }`}
      >
        <span className="min-w-0">
          <span className={`block truncate text-xs font-medium ${saving ? 'text-slate-500' : result?.color || 'text-[#1c1c1e]'}`}>
            {saving ? 'Saving…' : result?.label || stage}
          </span>
          {result && !saving && <span className="block truncate text-[11px] text-[#8e8e93]">{stage}</span>}
        </span>
        <ChevronDown size={13} className="shrink-0 text-slate-400" />
      </button>

      {place &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Change status"
            onClick={(e) => e.stopPropagation()}
            style={{ ...place, width: MENU_WIDTH }}
            className="fixed z-[60] overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
          >
            {CALL_RESULTS.filter((r) => r.main).map((r) => (
              <button
                key={r.value}
                type="button"
                role="menuitem"
                onClick={() => {
                  setPlace(null);
                  onPick(r.value);
                }}
                className={`flex w-full items-center justify-between gap-2 px-3 h-8 text-left text-[13px] font-medium hover:bg-slate-100 focus-visible:bg-slate-100 cursor-pointer ${r.color}`}
              >
                {r.label}
                {result?.value === r.value && <Check size={14} className="shrink-0 text-slate-900" />}
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
};

export default StatusCell;
