/**
 * Shared Leaflet default-icon fix.
 * Webpack / Vite strips Leaflet's CSS-based icon paths. This module
 * re-wires the default marker to the correct bundled assets so every
 * component that drops a Marker doesn't need its own copy of the fix.
 *
 * Usage:  import '../../lib/leafletIcon';   // side-effect only
 */
import L from 'leaflet';
import icon from 'leaflet/dist/images/marker-icon.png';
import iconRetina from 'leaflet/dist/images/marker-icon-2x.png';
import iconShadow from 'leaflet/dist/images/marker-shadow.png';

const DefaultIcon = L.icon({
  iconUrl: icon,
  iconRetinaUrl: iconRetina,
  shadowUrl: iconShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

L.Marker.prototype.options.icon = DefaultIcon;

export { DefaultIcon };
