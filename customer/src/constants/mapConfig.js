export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

// Optional Geoapify credentials enable high-precision address searches.
export const MAP_API_KEY = process.env.EXPO_PUBLIC_MAP_API_KEY || '';
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_URL_TEMPLATE = MAP_API_KEY
  ? `https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${MAP_API_KEY}`
  : OSM_TILE_URL;
export const TILE_ATTRIBUTION = MAP_API_KEY ? '© OpenStreetMap contributors, © Geoapify' : '© OpenStreetMap contributors';
export const TILE_MAX_ZOOM = 19;
export const MAP_REFERER_URL = 'https://door2life.in/';
