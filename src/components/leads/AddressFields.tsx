import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { findPlaces, type Place } from '../../services/placeSearch';
import { districtsLike } from '../../utils/tamilNadu';
import DistrictField from './DistrictField';

// The map is only downloaded when someone opens it
const MapPicker = lazy(() => import('./MapPicker'));

export interface AddressValue {
  address: string;
  district: string;
  city: string;
}

const BOX =
  'w-full px-3 py-2 bg-white border border-slate-300 hover:border-slate-400 focus:border-blue-500 rounded-md text-xs text-slate-800 shadow-2xs transition-all';
const LABEL = 'block text-xs font-bold text-[#1c1c1e]';

/** Address with suggestions while typing and a map, the city, and the district. */
const AddressFields: React.FC<{ value: AddressValue; onChange: (changed: Partial<AddressValue>) => void }> = ({ value, onChange }) => {
  const [typed, setTyped] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [mapOpen, setMapOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);

  // Ask only after a short pause in typing, and drop answers to older text
  useEffect(() => {
    setPlaces([]);
    if (typed.trim().length < 3) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      findPlaces(typed.trim(), stop.signal)
        .then(setPlaces)
        .catch(() => {}); // The address can always be typed by hand
    }, 400);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [typed]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const done = () => {
    setOpen(false);
    setTyped('');
    setActive(-1);
  };
  const fillFrom = (p: Place) => {
    onChange({ address: p.address, district: p.district, ...(p.city ? { city: p.city } : {}) });
    done();
  };
  const choices = [
    ...districtsLike(typed)
      .slice(0, 3)
      .map((d) => ({ key: `d-${d}`, main: d, side: 'District', pick: () => { onChange({ address: d, district: d }); done(); } })),
    ...places.map((p) => ({ key: `${p.lat},${p.lon}`, main: p.address, side: '', pick: () => fillFrom(p) })),
  ];
  const showList = open && choices.length > 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div ref={wrap} className="relative space-y-1.5 min-w-0 sm:col-span-2">
        <div className="flex items-center justify-between">
          <span className={LABEL}>Address</span>
          <button type="button" onClick={() => setMapOpen(true)} className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#007aff]">
            <MapPin size={13} />
            Pick on map
          </button>
        </div>
        <input
          type="text"
          role="combobox"
          aria-label="Address"
          aria-expanded={showList}
          aria-controls="address-choices"
          autoComplete="off"
          maxLength={500}
          value={value.address}
          onChange={(e) => {
            onChange({ address: e.target.value });
            setTyped(e.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!showList) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => (e.key === 'ArrowDown' ? Math.min(i + 1, choices.length - 1) : Math.max(i - 1, 0)));
            } else if (e.key === 'Enter' && choices[active]) {
              e.preventDefault();
              choices[active].pick();
            } else if (e.key === 'Escape') {
              e.stopPropagation();
              setOpen(false);
            } else if (e.key === 'Tab') setOpen(false);
          }}
          className={BOX}
        />
        {showList && (
          <div id="address-choices" role="listbox" className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
            {choices.map((c, i) => (
              <button
                key={c.key}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={i === active}
                onClick={c.pick}
                className={`flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-xs text-slate-800 hover:bg-slate-100 ${i === active ? 'bg-slate-100' : ''}`}
              >
                <span className="min-w-0 flex-1">{c.main}</span>
                {c.side && <span className="shrink-0 text-slate-500">{c.side}</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-1.5 min-w-0">
        <span className={LABEL}>City / Location</span>
        <input type="text" aria-label="City / Location" value={value.city} onChange={(e) => onChange({ city: e.target.value })} className={BOX} />
      </div>
      <div className="space-y-1.5 min-w-0">
        <span className={LABEL}>District</span>
        <DistrictField value={value.district} onChange={(district) => onChange({ district })} className={BOX} />
      </div>

      {mapOpen && (
        <Suspense fallback={null}>
          <MapPicker
            start={value.address || value.city || value.district}
            onClose={() => setMapOpen(false)}
            onPick={(p) => {
              fillFrom(p);
              setMapOpen(false);
            }}
          />
        </Suspense>
      )}
    </div>
  );
};

export default AddressFields;
