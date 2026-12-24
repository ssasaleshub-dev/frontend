import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { saveUserSetting } from '../../services/userSettings';
import { CustomizeGuide, useCustomizeGuide } from './CustomizeGuide';

/**
 * What each person chose to see on the Candidates page. Kept on their account (so it follows them
 * to any device) with a copy on this device so the page opens right straight away.
 */
export interface LeadsView {
  hiddenFilters: string[];
  hiddenColumns: string[];
  columnFilterRow: boolean;
  /** Which defaults the person started from (see clean) */
  version?: number;
}

const VERSION = 2;
const DEFAULT_VIEW: LeadsView = { hiddenFilters: [], hiddenColumns: ['campaignName'], columnFilterRow: true, version: VERSION };
const SETTING_KEY = 'leads_view';
const storageKey = (login: string) => `ssa_leads_view_v1:${login}`;

function clean(raw: any): LeadsView {
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const hiddenColumns = list(raw?.hiddenColumns);
  // Campaign Name is hidden since version 2; a choice made after that is kept
  if (!(raw?.version >= 2) && !hiddenColumns.includes('campaignName')) hiddenColumns.push('campaignName');
  return {
    hiddenFilters: list(raw?.hiddenFilters),
    hiddenColumns,
    columnFilterRow: raw?.columnFilterRow !== false,
    version: VERSION,
  };
}

function read(login: string): LeadsView {
  try {
    return clean(JSON.parse(localStorage.getItem(storageKey(login)) || 'null'));
  } catch {
    return DEFAULT_VIEW;
  }
}

/** Keeps the copy stored on the account as this device's copy. */
export function importLeadsView(login: string, saved: unknown): void {
  try {
    localStorage.setItem(storageKey(login), JSON.stringify(clean(saved)));
  } catch {
    // Storage blocked: the page shows the default view
  }
}

export function useLeadsView(login: string): [LeadsView, (next: LeadsView) => void] {
  const [view, setView] = useState<LeadsView>(() => read(login));

  useEffect(() => {
    const reload = () => setView(read(login));
    reload();
    window.addEventListener('ssa-settings-loaded', reload);
    return () => window.removeEventListener('ssa-settings-loaded', reload);
  }, [login]);

  const update = useCallback(
    (choice: LeadsView) => {
      const next = { ...choice, version: VERSION };
      setView(next);
      importLeadsView(login, next);
      saveUserSetting(SETTING_KEY, next);
    },
    [login]
  );

  return [view, update];
}

export interface ViewChoice {
  key: string;
  label: string;
  on: boolean;
  onToggle: () => void;
}

const ChoiceList: React.FC<{ title: string; choices: ViewChoice[] }> = ({ title, choices }) => (
  <div className="py-1.5">
    <div className="px-3 pt-1 pb-1 text-[11px] font-medium text-slate-500">{title}</div>
    {choices.map((c) => (
      <label
        key={c.key}
        className="flex items-center gap-2.5 px-3 h-8 text-[13px] text-slate-800 hover:bg-slate-50 cursor-pointer select-none"
      >
        <input
          type="checkbox"
          checked={c.on}
          onChange={c.onToggle}
          className="w-4 h-4 shrink-0 accent-slate-900 cursor-pointer"
        />
        <span className="truncate">{c.label}</span>
      </label>
    ))}
  </div>
);

/** "Customize" button with a small list where the user ticks what should be on the page. */
export const CustomizeView: React.FC<{
  login: string;
  filters: ViewChoice[];
  columns: ViewChoice[];
  onShowAll: () => void;
}> = ({ login, filters, columns, onShowAll }) => {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const { show: guideOn, finish: finishGuide, later: guideLater } = useCustomizeGuide(login);
  const hidden = [...filters, ...columns].filter((c) => !c.on).length;

  useEffect(() => {
    if (!open || guideOn) return; // the guide opens and closes the list itself
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, guideOn]);

  return (
    <div ref={boxRef} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title="Choose what to show on this page"
        className={`h-[36px] px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
          open ? 'bg-slate-100 border-slate-300 text-slate-900' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
        }`}
      >
        <SlidersHorizontal size={13} />
        <span className="hidden sm:inline">Customize</span>
      </button>

      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Choose what to show"
          className="absolute right-0 top-[42px] z-50 w-[250px] bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
        >
          <div className="max-h-[min(60vh,460px)] overflow-y-auto overscroll-contain divide-y divide-slate-100">
            <ChoiceList title="Filters" choices={filters} />
            {columns.length > 0 && <ChoiceList title="Table columns" choices={columns} />}
          </div>
          <div className="flex items-center justify-between px-3 h-10 border-t border-slate-200 text-[12px]">
            <span className="text-slate-500">{hidden > 0 ? `${hidden} hidden` : 'Everything is shown'}</span>
            {hidden > 0 && (
              <button type="button" onClick={onShowAll} className="font-medium text-blue-600 hover:underline cursor-pointer">
                Show all
              </button>
            )}
          </div>
        </div>
      )}

      {guideOn && (
        <CustomizeGuide
          step={open ? 2 : 1}
          targetRef={open ? panelRef : boxRef}
          onNext={() => setOpen(true)}
          onBack={() => setOpen(false)}
          onLater={guideLater}
          onDone={() => {
            setOpen(false);
            finishGuide();
          }}
        />
      )}
    </div>
  );
};
