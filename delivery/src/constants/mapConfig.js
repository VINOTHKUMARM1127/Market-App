export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const DEFAULT_REGION = { latitude: 11.5020, longitude: 77.1538, latitudeDelta: 0.15, longitudeDelta: 0.15 };

// Note: The public OpenStreetMap tile server is only for light use. 
// A real tile provider must be chosen before production, and only this file should need to change.
export const TILE_URL_TEMPLATE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION = '© OpenStreetMap contributors';
export const TILE_MAX_ZOOM = 19;
export const MAP_REFERER_URL = process.env.EXPO_PUBLIC_MAP_REFERER_URL || 'https://YOUR-DOMAIN-HERE.com/'; // Placeholder to be replaced with a real domain
