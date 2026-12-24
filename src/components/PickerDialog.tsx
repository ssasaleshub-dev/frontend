import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface PickerDialogProps {
  title: string;
  subtitle?: string;
  /** Without it there is no button at the bottom */
  doneLabel?: string;
  /** A popup with a form; the calendar and clock open above it */
  form?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * The frame shared by the clock, the calendar and the reminder popups.
 * On the body, so the styles of the page around the field do not change it.
 */
const PickerDialog: React.FC<PickerDialogProps> = ({ title, subtitle, doneLabel, form = false, onClose, children }) => {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // A field with autoFocus keeps the focus
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true });
  }, []);

  return createPortal(
    <div
      className={`picker-dialog fixed inset-0 ${form ? 'z-50' : 'z-[10000]'} flex items-center justify-center p-4 bg-black/40 animate-in fade-in duration-150`}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`bg-white rounded-[24px] shadow-2xl border border-black/[0.08] p-4 sm:p-5 w-full ${form ? 'max-w-[400px] max-h-[88vh] overflow-y-auto' : 'max-w-[290px]'} flex flex-col items-center outline-none animate-in zoom-in-95 duration-150`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
        }}
      >
        <div className="flex items-center justify-between w-full mb-2.5">
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#8e8e93]">{title}</span>
            {subtitle && <p className="text-[13px] font-semibold text-[#1d1d1f] truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 shrink-0 rounded-full bg-black/[0.05] hover:bg-black/[0.1] flex items-center justify-center text-[#8e8e93] hover:text-[#1d1d1f] transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X size={13} strokeWidth={2.4} />
          </button>
        </div>

        {children}

        {doneLabel && (
          <button
            type="button"
            onClick={onClose}
            className="w-full mt-3 py-2 rounded-full bg-[#0071e3] hover:bg-[#0077ED] text-white text-[12px] font-semibold shadow-xs transition-all active:scale-98 cursor-pointer"
          >
            {doneLabel}
          </button>
        )}
      </div>
    </div>,
    document.body
  );
};

export default PickerDialog;
