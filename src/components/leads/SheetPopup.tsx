import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';

/** A small box that opens under a cell, or above it when there is no room below. */
const SheetPopup: React.FC<{
  anchor: HTMLElement;
  label: string;
  width: number;
  /** A plain list: phones do not lock the page behind it (that lock scrolls the page, which would close it) */
  menu?: boolean;
  /** backToCell is false when the user pressed somewhere else */
  onClose: (backToCell: boolean) => void;
  children: React.ReactNode;
}> = ({ anchor, label, width, menu = false, onClose, children }) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [place, setPlace] = useState<{ left: number; top: number; opacity?: number }>({ left: 0, top: 0, opacity: 0 });

  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const h = boxRef.current!.offsetHeight;
    const below = window.innerHeight - r.bottom >= h + 10;
    setPlace({
      left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
      top: below ? r.bottom + 2 : Math.max(8, r.top - h - 2),
    });
  }, [anchor, width]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) closeRef.current(false);
    };
    const onScroll = (e: Event) => {
      if (!boxRef.current?.contains(e.target as Node)) closeRef.current(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, []);

  return createPortal(
    <div
      ref={boxRef}
      role={menu ? undefined : 'dialog'}
      aria-label={label}
      style={{ ...place, width, maxWidth: 'calc(100vw - 16px)' }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || e.key === 'Tab') {
          if (e.key === 'Tab' && !(e.target as HTMLElement).matches('[role="option"]')) return;
          e.preventDefault();
          onClose(true);
        }
      }}
      className="fixed z-[60] max-h-[320px] overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-white shadow-lg"
    >
      {children}
    </div>,
    document.body
  );
};

export interface PickOption {
  value: string;
  label: string;
  color?: string;
  /** A person's photo in front of the name */
  icon?: React.ReactNode;
}

/** List of choices for a cell; arrow keys and Enter work like in Excel. */
export const PickList: React.FC<{ options: PickOption[]; current: string; onPick: (value: string) => void }> = ({
  options,
  current,
  onPick,
}) => {
  const listRef = useRef<HTMLDivElement | null>(null);
  const roomy = options.some((o) => o.icon);

  useEffect(() => {
    const list = listRef.current!;
    const now = list.querySelector<HTMLElement>('[aria-selected="true"]') || list.querySelector<HTMLElement>('button');
    // One frame later, when the box has its place
    const frame = requestAnimationFrame(() => now?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      ref={listRef}
      role="listbox"
      className="py-1"
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const next = e.key === 'ArrowDown' ? document.activeElement?.nextElementSibling : document.activeElement?.previousElementSibling;
        (next as HTMLElement | null)?.focus();
      }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="option"
          aria-selected={o.value === current}
          onClick={() => onPick(o.value)}
          className={`flex ${roomy ? 'h-10' : 'h-8'} w-full cursor-pointer items-center justify-between gap-2 px-3 text-left text-[13px] hover:bg-slate-100 focus:bg-slate-100 focus:outline-none ${o.color || 'text-slate-900'}`}
        >
          {o.icon}
          <span className="min-w-0 flex-1 truncate">{o.label}</span>
          {o.value === current && <Check size={14} className="shrink-0" />}
        </button>
      ))}
    </div>
  );
};

export default SheetPopup;
