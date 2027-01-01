import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, Plus, X } from 'lucide-react';
import { LEAD_CATEGORIES } from '../../config/constants';
import { useNewLead } from '../../hooks/useNewLead';
import crmService from '../../services/api/crmService';
import type { Lead } from '../../types';
import { encryptLeadId } from '../../utils/leadIdCrypto';
import NewLeadForm from './NewLeadForm';

const GREEN = 'inline-flex h-10 items-center bg-[#1b8a3c] text-[14px] font-semibold text-white hover:brightness-110 cursor-pointer';

/** The Create button of the marketing team's lead pages. Its arrow opens the form with a program already chosen. On phones it is the round button of the lists (`round`, inside .crm-k). */
export default function CreateLead({ onSaved, round }: { onSaved?: () => unknown; round?: boolean }) {
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [leads, setLeads] = useState<Lead[]>([]); // for the warning about a lead that is already there
  const form = useNewLead(leads, LEAD_CATEGORIES[0].type, () => {
    setOpen(false);
    setSaved(true);
    return onSaved?.();
  });

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 3500);
    return () => clearTimeout(t);
  }, [saved]);

  const show = (program?: string) => {
    if (program) form.setNewLeadForm((now) => ({ ...now, visaType: program }));
    setMenu(false);
    setOpen(true);
    crmService
      .getDetailedLeads()
      .then((list) => Array.isArray(list) && setLeads(list))
      .catch(() => {});
  };

  return (
    <div className={round ? '' : 'relative'}>
      {round ? (
        <button type="button" aria-label="New lead" onClick={() => show()} className="fab" style={{ padding: 0, overflow: 'hidden', background: 'none' }}>
          <img src="/icons/plus-fab.png" alt="" className="h-full w-full object-cover" />
        </button>
      ) : (
      <div className="inline-flex">
        <button type="button" onClick={() => show()} className={`${GREEN} gap-1.5 rounded-l-xl pl-3.5 pr-4`}>
          <Plus size={17} strokeWidth={2.6} /> Create
        </button>
        <button type="button" aria-label="Create for a program" aria-expanded={menu} onClick={() => setMenu(!menu)} className={`${GREEN} rounded-r-xl border-l border-white/35 px-2.5`}>
          <ChevronDown size={16} />
        </button>
      </div>
      )}

      {menu && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setMenu(false)} />
          <div className="absolute left-0 z-40 mt-1 w-48 rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
            {LEAD_CATEGORIES.map((c) => (
              <button key={c.type} type="button" onClick={() => show(c.type)} className="block w-full cursor-pointer px-3.5 py-2 text-left text-[13px] text-slate-800 hover:bg-slate-50">
                {c.label}
              </button>
            ))}
          </div>
        </>
      )}

      {open &&
        createPortal(
          <div className="ios-modal-backdrop" role="dialog" aria-modal="true" aria-label="New lead" onClick={() => setOpen(false)}>
            <div onClick={(e) => e.stopPropagation()} className="ios-material-thick my-auto flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-black/[0.08] shadow-2xl">
              <div className="flex shrink-0 items-center justify-between px-6 py-4">
                <h3 className="text-base font-semibold text-[#1c1c1e]">New lead</h3>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setOpen(false)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#f2f2f7] text-[#8e8e93] hover:bg-[#e5e5ea] hover:text-[#1c1c1e]"
                >
                  <X size={15} />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 pt-2">
                <NewLeadForm form={form} programs={LEAD_CATEGORIES} staff={null} onOpenExisting={(lead) => navigate(`/leads/${encryptLeadId(lead.id)}`)} />
              </div>
            </div>
          </div>,
          document.body
        )}

      {saved &&
        createPortal(
          <div className="fixed bottom-24 left-1/2 z-[90] -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2 text-[13px] text-white shadow-lg">Lead created</div>,
          document.body
        )}
    </div>
  );
}
