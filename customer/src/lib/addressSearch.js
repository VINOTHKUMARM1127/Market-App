import { MAP_API_KEY } from '../constants/mapConfig';

// Town centre (OSM) and an approximate village reference point (CGWB).
// These results are a starting point for positioning the delivery pin.
export const PULIAMPATTI = {
  label: 'Punjai Puliampatti, Erode, Tamil Nadu',
  latitude: 11.35,
  longitude: 77.168,
  approximate: true,
};
const localPlaces = [
  { ...PULIAMPATTI, aliases: ['punjai puliampatti', 'punjai puliyampatti', 'punjaipuliampatti'] },
  {
    label: 'Kavilipalayam, Sathyamangalam, Erode',
    latitude: 11.3802,
    longitude: 77.2308,
    approximate: true,
    aliases: ['kavilipalayam', 'kavilipalaiyam', 'kavilippalayam'],
  },
];

function normalize(text) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function asPlace(feature) {
  const [longitude, latitude] = feature.geometry?.coordinates || [];
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const p = feature.properties || {};
  const label = p.formatted || [...new Set([p.name, p.street, p.city, p.district, p.state].filter(Boolean))].join(', ');
  if (!label) return null;
  return { label, latitude, longitude, approximate: !p.housenumber };
}

export async function searchAddresses(query, { signal, autocomplete = false } = {}) {
  const key = normalize(query);
  if (key.length < 3) return [];
  const known = localPlaces.filter(place => place.aliases.some(alias => {
    const name = normalize(alias);
    return name.startsWith(key) || (key.startsWith(name) && key.length <= name.length + 24);
  }));
  if (known.length) return known;

  const providers = [];
  if (MAP_API_KEY) {
    const method = autocomplete ? 'autocomplete' : 'search';
    providers.push(`https://api.geoapify.com/v1/geocode/${method}?text=${encodeURIComponent(query)}&filter=countrycode:in&bias=proximity:${PULIAMPATTI.longitude},${PULIAMPATTI.latitude}&limit=5&apiKey=${encodeURIComponent(MAP_API_KEY)}`);
  }
  // Keep the keyless fallback focused on the local service area.
  providers.push(`https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=${PULIAMPATTI.latitude}&lon=${PULIAMPATTI.longitude}&bbox=76.70,10.90,77.85,11.95&limit=5`);
  let receivedResponse = false;
  for (const url of providers) {
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) continue;
      const result = await response.json();
      receivedResponse = true;
      const places = (result.features || []).map(asPlace).filter(Boolean);
      if (places.length) return places;
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  if (!receivedResponse) throw new Error('Address search is temporarily unavailable.');
  return [];
}

export async function reverseAddress(latitude, longitude, signal) {
  if (!MAP_API_KEY) return null;
  const url = `https://api.geoapify.com/v1/geocode/reverse?lat=${latitude}&lon=${longitude}&apiKey=${encodeURIComponent(MAP_API_KEY)}`;
  const response = await fetch(url, { signal });
  if (!response.ok) return null;
  const result = await response.json();
  return asPlace(result.features?.[0] || {})?.label ?? null;
}
