import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Columns3, Download, List, MoreHorizontal, Search, Settings2, SlidersHorizontal, X } from 'lucide-react';

interface Props {
  /** How many leads are shown; empty while they are read */
  count: number | '';
  search: string;
  onSearch: (text: string) => void;
  filterCount: number;
  onFilters: () => void;
  onClearFilters: () => void;
  tabs: { key: string; label: string; count: number }[];
  tab: string;
  onTab: (key: string) => void;
  view: 'board' | 'table';
  onView: (view: 'board' | 'table') => void;
  onCustomize: () => void;
  onExport: () => void;
  /** Small text at the foot of the menu */
  note: string;
  children?: ReactNode;
}

/** The top of the marketing team's Board page on a phone, in the same look as their Leads page (.crm-k). */
export default function PhoneBoardTop(p: Props) {
  const [menu, setMenu] = useState(false);
  const tabs = useRef<HTMLDivElement | null>(null);

  // The chosen tab is always in view
  useEffect(() => {
    const box = tabs.current;
    const on = box?.querySelector<HTMLElement>('.on');
    if (box && on) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [p.tab]);

  const choices = [
    p.view === 'board'
      ? { label: 'Show as list', icon: List, act: () => p.onView('table') }
      : { label: 'Show as board', icon: Columns3, act: () => p.onView('board') },
    { label: 'Customize', icon: Settings2, act: p.onCustomize },
    { label: `Export ${p.count} leads`, icon: Download, act: p.onExport },
  ];

  return (
    <div className="crm-k !sticky top-0 z-[5] shrink-0" style={{ minHeight: 0, paddingBottom: 0 }}>
      <div className="hd">
        <h1>
          Board<span>{p.count}</span>
        </h1>
        <i></i>
        <button type="button" className="ib" aria-label="More" aria-expanded={menu} onClick={() => setMenu(true)}>
          <MoreHorizontal />
        </button>
      </div>

      <div className="flex items-center gap-1 pb-1.5 pl-5 pr-3">
        <label className="sb min-w-0 flex-1">
          <Search />
          <input
            type="text"
            enterKeyHint="search"
            aria-label="Search leads"
            placeholder="Name, phone, city or campaign"
            value={p.search}
            autoComplete="off"
            onChange={(e) => p.onSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className="show-hint"
          />
          {p.search && (
            <button type="button" aria-label="Clear search" onClick={() => p.onSearch('')} className="-mr-2 grid h-9 w-9 shrink-0 place-items-center">
              <X />
            </button>
          )}
        </label>
        <button type="button" aria-label={p.filterCount ? `Filters, ${p.filterCount} on` : 'Filters'} className={`ib shrink-0 ${p.filterCount ? 'f' : ''}`} onClick={p.onFilters}>
          <SlidersHorizontal />
          <b></b>
        </button>
      </div>

      {p.filterCount > 0 && (
        <div className="flex items-center justify-between pl-5 pr-3 text-[13px] text-[var(--muted)]">
          {p.filterCount === 1 ? '1 filter on' : `${p.filterCount} filters on`}
          <button type="button" onClick={p.onClearFilters} className="h-9 px-2 font-semibold">
            <span className="text-[#007aff]">Clear</span>
          </button>
        </div>
      )}

      <div className="tabs" ref={tabs} role="group" aria-label="Show">
        {p.tabs.map((t) => (
          <button key={t.key} type="button" aria-pressed={t.key === p.tab} className={`tab ${t.key === p.tab ? 'on' : ''}`} onClick={() => p.onTab(t.key)}>
            {t.label}
            <i>{p.count === '' ? '' : t.count}</i>
          </button>
        ))}
      </div>
      {p.children}

      {menu &&
        createPortal(
          <div className="fixed inset-0 z-[80] flex items-end bg-black/40" onClick={() => setMenu(false)}>
            <div role="dialog" aria-modal="true" aria-label="More" className="sheet-up w-full rounded-t-3xl bg-white px-5 pt-3" style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}>
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-300" />
              {choices.map(({ label, icon: Icon, act }) => (
                <button key={label} type="button" onClick={act} className="flex h-[52px] w-full cursor-pointer items-center gap-3.5 border-b border-slate-100 text-left text-[16px] text-slate-900">
                  <Icon size={20} className="text-slate-500" /> {label}
                </button>
              ))}
              <p className="pt-3 text-[13px] text-slate-500">{p.note}</p>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
