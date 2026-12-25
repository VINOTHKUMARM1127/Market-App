import { MAP_API_KEY } from '../constants/mapConfig';

// Town centre (OSM) and an approximate village reference point (CGWB).
// These results are a starting point for positioning the delivery pin.
export const PULIAMPATTI = {
  label: 'Punjai Puliampatti, Erode, Tamil Nadu',
  latitude: 11.35,
  longitude: 77.168,
  approximate: true,
};
// Landmark only, not a village centroid. TNPCB Karapadi environmental report
// https://tnpcb.gov.in/PDF/Citizen_corner/ph/EIARptEngMeenakshi12924.pdf
const localPlaces = [
  {
    label: 'Karapadi, Sathyamangalam, Erode, Tamil Nadu',
    latitude: 11 + 21/60 + 41.86/3600,
    longitude: 77 + 12/60 + 23.63/3600,
    approximate: true,
    landmark: 'Quarry reference only. Move the pin to your address.',
    aliases: ['karapadi', 'karappadi', 'karapady', 'kaarapadi', 'karappady', 'காராப்பாடி'],
  },
  { ...PULIAMPATTI, aliases: ['punjai puliampatti', 'punjai puliyampatti', 'punjaipuliampatti', 'puliampatti', 'puliyampatti', 'புஞ்சை புளியம்பட்டி'] },
  {
    label: 'Kavilipalayam, Sathyamangalam, Erode',
    latitude: 11.3802,
    longitude: 77.2308,
    approximate: true,
    aliases: ['kavilipalayam', 'kavilipalaiyam', 'kavilippalayam', 'kavillipalayam', 'காவிலிபாளையம்'],
  },
];

function normalize(text) {
  return text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
}

function asPlace(feature) {
  const [longitude, latitude] = feature.geometry?.coordinates || [];
  if (!validPin(latitude, longitude)) return null;
  const p = feature.properties || {};
  const label = p.formatted || [...new Set([p.name, p.street, p.village, p.city, p.district, p.county, p.state, p.postcode].filter(Boolean))].join(', ');
  if (!label) return null;
  if (p.countrycode && p.countrycode.toLowerCase() !== 'in') return null;
  return { label, latitude, longitude, approximate: !p.housenumber };
}

export function validPin(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export function confirmedAddress(input, place) {
  const typed = input.trim();
  if (!typed || normalize(place.label).includes(normalize(typed))) return place.label;
  return typed;
}

async function request(url, signal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) throw Error('Cancelled');
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, 5500);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw Error('Search unavailable');
    const result = await response.json();
    if (!Array.isArray(result.features)) throw Error('Search unavailable');
    return result.features.map(asPlace).filter(Boolean);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export async function searchAddresses(query, { signal, autocomplete = false } = {}) {
  const key = normalize(query);
  if (key.length < 3) return [];
  const known = localPlaces.filter(place => place.aliases.some(alias => {
    const name = normalize(alias);
    return name.startsWith(key) || key.includes(name);
  }));


  const providers = [];
  if (MAP_API_KEY) {
    const method = autocomplete ? 'autocomplete' : 'search';
    providers.push(`https://api.geoapify.com/v1/geocode/${method}?text=${encodeURIComponent(query)}&filter=countrycode:in&bias=proximity:${PULIAMPATTI.longitude},${PULIAMPATTI.latitude}&limit=5&apiKey=${encodeURIComponent(MAP_API_KEY)}`);
  }
  const photon = term => 'https://photon.komoot.io/api/?q=' + encodeURIComponent(term) +
    '&lat=' + PULIAMPATTI.latitude + '&lon=' + PULIAMPATTI.longitude + '&limit=8';
  providers.push(photon(query));
  const results = await Promise.allSettled(providers.map(url => request(url, signal)));
  if (signal?.aborted) throw Error('Cancelled');
  const places = [...known, ...results.flatMap(result => result.value ?? [])];
  const pin = query.match(/\b[1-9]\d{5}\b/)?.[0];
  if (!places.length && pin && pin !== query) {
    places.push(...await request(photon(pin), signal));
  }
  if (!places.length && results.every(r => r.status === 'rejected'))
    throw Error('Address search is temporarily unavailable.');
  const unique = new Map();
  for (const place of places) {
    const key = place.latitude.toFixed(5) + ',' + place.longitude.toFixed(5);
    if (!unique.has(key)) unique.set(key, place);
  }
  return [...unique.values()].slice(0, 8);
}

export async function reverseAddress(latitude, longitude, signal) {
  if (!validPin(latitude, longitude)) return null;
  const coords = '?lat=' + latitude + '&lon=' + longitude;
  if (MAP_API_KEY) {
    try {
      const url = 'https://api.geoapify.com/v1/geocode/reverse' + coords + '&apiKey=' + encodeURIComponent(MAP_API_KEY);
      const [place] = await request(url, signal);
      if (place) return place.label;
    } catch { if (signal?.aborted) return null; }
  }
  const [place] = await request('https://photon.komoot.io/reverse' + coords, signal);
  return place?.label ?? null;
}
