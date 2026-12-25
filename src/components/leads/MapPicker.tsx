import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { findPlaces, placeAt, type Place } from '../../services/placeSearch';

const TAMIL_NADU: L.LatLngTuple = [10.9, 78.4];

/** A map to tap on; the address of that point is then used. */
const MapPicker: React.FC<{ start: string; onPick: (place: Place) => void; onClose: () => void }> = ({ start, onPick, onClose }) => {
  const box = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const pin = useRef<L.CircleMarker | null>(null);
  const asked = useRef(0);
  const [place, setPlace] = useState<Place | null>(null);
  const [note, setNote] = useState('Tap the place on the map');
  const [text, setText] = useState(start);

  const showPin = (lat: number, lon: number) => {
    if (!map.current) return;
    if (pin.current) pin.current.setLatLng([lat, lon]);
    else pin.current = L.circleMarker([lat, lon], { radius: 9, color: '#fff', weight: 3, fillColor: '#ff3b30', fillOpacity: 1 }).addTo(map.current);
  };

  const search = async (words: string) => {
    if (!words.trim()) return;
    const mine = ++asked.current;
    setNote('Searching...');
    setPlace(null);
    try {
      const [first] = await findPlaces(words.trim());
      if (mine !== asked.current || !map.current) return;
      if (!first) {
        setNote('Nothing found. Try the area or town name.');
        return;
      }
      map.current.setView([first.lat, first.lon], 15);
      showPin(first.lat, first.lon);
      setPlace(first);
    } catch {
      if (mine === asked.current) setNote('The map search did not answer. Please try again.');
    }
  };

  useEffect(() => {
    const m = L.map(box.current!, { center: TAMIL_NADU, zoom: 7 });
    map.current = m;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(m);
    m.on('click', async ({ latlng }: L.LeafletMouseEvent) => {
      const mine = ++asked.current;
      showPin(latlng.lat, latlng.lng);
      setPlace(null);
      setNote('Finding the address...');
      try {
        const found = await placeAt(latlng.lat, latlng.lng);
        if (mine !== asked.current) return;
        setPlace(found);
        if (!found) setNote('No address here. Tap a nearby road or building.');
      } catch {
        if (mine === asked.current) setNote('The address could not be found. Please tap again.');
      }
    });
    if (start.trim()) void search(start);
    return () => {
      asked.current++;
      m.remove();
      map.current = null;
      pin.current = null;
    };
    // The map is made once, when the box opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pick on map"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:h-[620px] sm:max-h-[90dvh] sm:rounded-2xl">
        <div className="flex items-center gap-2 p-3">
          <div className="relative min-w-0 flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label="Search the map"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                void search(text);
              }}
              style={{ paddingLeft: 34 }}
              className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-3 text-[14px] text-slate-900"
            />
          </div>
          <button type="button" onClick={() => void search(text)} className="h-10 shrink-0 cursor-pointer rounded-lg bg-slate-100 px-4 text-[14px] font-semibold text-slate-800 hover:bg-slate-200">
            Search
          </button>
          <button type="button" onClick={onClose} aria-label="Close map" className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>
        <div ref={box} className="relative z-0 min-h-0 flex-1" />
        <div className="flex items-center gap-3 border-t border-slate-200 p-3" style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
          <p className="min-w-0 flex-1 text-[13px] text-slate-700" role="status">
            {place ? place.address : note}
          </p>
          <button
            type="button"
            disabled={!place}
            onClick={() => place && onPick(place)}
            className="h-10 shrink-0 cursor-pointer rounded-lg bg-[#007aff] px-4 text-[14px] font-semibold text-white disabled:cursor-default disabled:opacity-40"
          >
            Use this place
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default MapPicker;
