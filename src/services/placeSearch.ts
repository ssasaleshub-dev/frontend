import { districtOf, OUTSIDE_TN, plainName } from '../utils/tamilNadu';

/**
 * Finds places by name or by a point on the map, with the free OpenStreetMap search (photon.komoot.io).
 * Only the typed address or the picked point is sent, never the person's name or phone.
 */
const HOST = 'https://photon.komoot.io';
/** Tamil Nadu and a little around it */
const AREA = '76.2,8.0,80.4,13.6';

export interface Place {
  address: string;
  /** Town or city */
  city: string;
  /** Empty when the map does not make it certain */
  district: string;
  lat: number;
  lon: number;
}

function toPlace(feature: any): Place {
  const p = feature.properties || {};
  const [lon, lat] = feature.geometry.coordinates;
  const tidy = (v?: string) => (v || '').replace(/\s+(taluk|district)$/i, '').trim();
  const ward = (v?: string) => /^(ward|zone)\b/i.test(v || '');
  const parts = [
    p.name === p.postcode ? '' : p.name,
    [p.housenumber, p.street].filter(Boolean).join(' '),
    ward(p.locality) ? '' : p.locality,
    ward(p.district) ? '' : p.district,
    p.city,
    tidy(p.county),
  ].filter(Boolean) as string[];
  const inTamilNadu = p.state === 'Tamil Nadu';
  const district = !p.state ? '' : inTamilNadu ? districtOf([p.type === 'county' ? p.name : p.county, p.city, p.name], lat) : OUTSIDE_TN;
  // The last name is spelled as in the district list; other spellings of the same name are left out
  const last = inTamilNadu ? district : p.state;
  const names = [last, ...parts].filter(Boolean) as string[];
  const lines = names.filter((v, i) => names.findIndex((o) => plainName(o) === plainName(v)) === i);
  if (last) lines.push(lines.shift()!);
  return {
    address: `${lines.join(', ')}${p.postcode ? ` - ${p.postcode}` : ''}`,
    city: p.city || (p.type === 'city' ? p.name : '') || (inTamilNadu && district) || tidy(p.county),
    district,
    lat,
    lon,
  };
}

async function ask(path: string, signal?: AbortSignal): Promise<Place[]> {
  const res = await fetch(HOST + path, { signal, credentials: 'omit' });
  if (!res.ok) throw new Error('The map search did not answer');
  const places = ((await res.json()).features || []).map(toPlace) as Place[];
  return places.filter((p, i) => places.findIndex((o) => o.address === p.address) === i);
}

export const findPlaces = (text: string, signal?: AbortSignal): Promise<Place[]> =>
  ask(`/api/?q=${encodeURIComponent(text)}&limit=6&lang=en&bbox=${AREA}`, signal);

export const placeAt = async (lat: number, lon: number, signal?: AbortSignal): Promise<Place | null> =>
  (await ask(`/reverse?lat=${lat}&lon=${lon}&lang=en`, signal))[0] || null;
