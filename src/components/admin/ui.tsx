import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';

/* Building blocks shared by the tabs of the user management page */

export const PANEL = 'overflow-hidden rounded-xl border border-slate-200 bg-white';
export const HEAD_ROW = 'border-b border-slate-200 bg-slate-50 text-left text-[12px] font-semibold text-slate-600';
export const BTN =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';
export const BTN_MAIN =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#007aff] px-3.5 text-[13px] font-semibold text-white hover:bg-[#0071e3] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';
export const CONTROL = 'h-9 !py-0 !text-[13px]';

/** The heading of a tab: what it is, and its main button */
export function SectionHead({ title, note, children }: { title: string; note?: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[18px] font-semibold leading-6 text-slate-900">{title}</h2>
        {note && <p className="mt-0.5 text-[13px] text-slate-500">{note}</p>}
      </div>
      {children}
    </div>
  );
}

/** Filters with their counts, along the top of a panel */
export function FilterTabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="flex overflow-x-auto border-b border-slate-200 px-2" style={{ scrollbarWidth: 'none' }}>
      {items.map((t) => (
        <button
          key={t.value}
          type="button"
          aria-pressed={value === t.value}
          onClick={() => onChange(t.value)}
          className={`h-11 shrink-0 border-b-2 px-3 text-[13px] cursor-pointer ${
            value === t.value ? 'border-[#007aff] font-semibold text-slate-900' : 'border-transparent font-medium text-slate-600 hover:text-slate-900'
          }`}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 font-normal tabular-nums text-slate-500">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Placeholders are switched off in this app, so what can be searched is said in the title */
export function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="relative block min-w-[180px] flex-1 md:max-w-xs">
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        title={label}
        className={`${CONTROL} w-full rounded-md border border-slate-300 bg-white pl-9 pr-8 text-slate-900 outline-none`}
      />
      {value && (
        <button type="button" aria-label="Clear search" onClick={() => onChange('')} className="absolute inset-y-0 right-0 grid w-8 place-items-center text-slate-500 cursor-pointer">
          <X size={14} />
        </button>
      )}
    </label>
  );
}

const TONES = { green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-red-500', blue: 'bg-[#007aff]', grey: 'bg-slate-400' };

export function Status({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-slate-800">
      <span className={`h-2 w-2 shrink-0 rounded-full ${TONES[tone]}`} />
      {children}
    </span>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  if (!total) return null;
  const last = Math.max(0, Math.ceil(total / pageSize) - 1);
  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-2.5 text-[13px] text-slate-600">
      <span className="tabular-nums">
        {page * pageSize + 1}–{Math.min(total, (page + 1) * pageSize)} of {total.toLocaleString('en-IN')}
      </span>
      {last > 0 && (
        <div className="flex gap-2">
          <button type="button" disabled={page === 0} onClick={() => onPage(page - 1)} className={BTN}>
            Previous
          </button>
          <button type="button" disabled={page >= last} onClick={() => onPage(page + 1)} className={BTN}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}

/** A panel on the right side of the screen; the whole screen on phones. */
export function SidePanel({
  title,
  onClose,
  closeOutside = false,
  footer,
  children,
}: {
  title: string;
  onClose: () => void;
  /** Off for forms, so a press beside the panel does not throw away what was typed */
  closeOutside?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => before?.focus?.();
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/40" onClick={(e) => closeOutside && e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={(e) => e.key === 'Escape' && closeOutside && onClose()}
        className="flex h-full w-full flex-col bg-white outline-none sm:w-[480px]"
        style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-5">
          <h2 className="truncate text-[16px] font-semibold text-slate-900">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer">
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
        {footer && <div className="flex shrink-0 items-center gap-2 border-t border-slate-200 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function Toast({ text }: { text: string }) {
  if (!text) return null;
  return createPortal(
    <div role="status" className="fixed bottom-24 left-1/2 z-[90] max-w-[90vw] -translate-x-1/2 rounded-lg bg-slate-900 px-4 py-2.5 text-[13px] font-medium text-white shadow-lg md:bottom-8">
      {text}
    </div>,
    document.body
  );
}
