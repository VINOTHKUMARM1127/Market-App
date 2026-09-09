import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { MapContainer, TileLayer, Marker, Circle, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '../../lib/leafletIcon'; // side-effect: fix default marker icon

const ERODE_CENTER = [11.341, 77.717];
const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

/**
 * Invalidate the map size once its container is visible.
 * Leaflet renders grey tiles if MapContainer mounts while the parent
 * modal is still animating / display:none. Calling invalidateSize()
 * after a short delay fixes this.
 */
function InvalidateSizeFix() {
  const map = useMap();
  useEffect(() => {
    // Small delay lets the modal's CSS transition finish
    const t = setTimeout(() => map.invalidateSize(), 150);
    return () => clearTimeout(t);
  }, [map]);
  return null;
}

/** Click anywhere on the map → move center there */
function ClickHandler({ onClick }) {
  useMapEvents({
    click(e) {
      onClick({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

/** Fly the map to the center whenever it changes */
function AutoRecenter({ center }) {
  const map = useMap();
  useEffect(() => {
    if (center) map.flyTo(center, map.getZoom(), { duration: 0.4 });
  }, [center[0], center[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/**
 * ZonePickerMap — interactive Leaflet map with a draggable center marker,
 * a live-preview radius circle, a radius slider, and dimmed "other zones".
 *
 * Props:
 *  center       [lat, lng]  — controlled
 *  radiusKm     number      — controlled
 *  onChange      ({ lat, lng, radiusKm }) => void
 *  otherZones   [{ center_lat, center_lng, radius_km }]
 *  defaultCenter [lat, lng] — fallback for new zones with no center yet
 */
export default function ZonePickerMap({
  center,
  radiusKm,
  onChange,
  otherZones = [],
  defaultCenter = ERODE_CENTER,
}) {
  // Derive a safe map center (fallback for brand-new zones)
  const mapCenter = useMemo(() => {
    if (center && center[0] && center[1]) return center;
    return defaultCenter;
  }, [center, defaultCenter]);

  // Whether the user has placed a point yet (hides marker until first click on new zones)
  const hasCenter = center && center[0] && center[1];

  // -- handlers --
  const handleMapClick = useCallback(
    ({ lat, lng }) => onChange({ lat, lng, radiusKm }),
    [onChange, radiusKm],
  );

  const handleMarkerDragEnd = useCallback(
    (e) => {
      const { lat, lng } = e.target.getLatLng();
      onChange({ lat, lng, radiusKm });
    },
    [onChange, radiusKm],
  );

  const handleRadiusChange = useCallback(
    (newRadius) => {
      const lat = center?.[0] || defaultCenter[0];
      const lng = center?.[1] || defaultCenter[1];
      onChange({ lat, lng, radiusKm: newRadius });
    },
    [onChange, center, defaultCenter],
  );

  // Marker ref for draggable
  const markerRef = useRef(null);
  const eventHandlers = useMemo(
    () => ({ dragend: handleMarkerDragEnd }),
    [handleMarkerDragEnd],
  );

  return (
    <div className="space-y-3">
      {/* --- Map --- */}
      <div className="h-[420px] rounded-xl overflow-hidden border border-slate-200 relative z-0">
        <MapContainer
          center={mapCenter}
          zoom={12}
          style={{ height: '100%', width: '100%' }}
          scrollWheelZoom
        >
          <TileLayer url={TILE_URL} />
          <InvalidateSizeFix />
          <ClickHandler onClick={handleMapClick} />
          <AutoRecenter center={mapCenter} />

          {/* Active zone marker + circle */}
          {hasCenter && (
            <>
              <Marker
                position={center}
                draggable
                ref={markerRef}
                eventHandlers={eventHandlers}
              />
              <Circle
                center={center}
                radius={(radiusKm || 5) * 1000}
                pathOptions={{
                  color: '#6366f1',
                  fillColor: '#6366f1',
                  fillOpacity: 0.12,
                  weight: 2,
                }}
              />
            </>
          )}

          {/* Other existing zones — dimmed & non-interactive */}
          {otherZones.map((z, i) => (
            <Circle
              key={i}
              center={[z.center_lat, z.center_lng]}
              radius={z.radius_km * 1000}
              pathOptions={{
                color: '#94a3b8',
                fillColor: '#94a3b8',
                fillOpacity: 0.07,
                weight: 1,
                dashArray: '4 4',
              }}
              interactive={false}
            />
          ))}
        </MapContainer>

        {/* Hint overlay (only for brand-new zones with no center yet) */}
        {!hasCenter && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-[1000]">
            <div className="bg-white/90 backdrop-blur-sm px-5 py-3 rounded-xl shadow-lg text-sm text-slate-600 font-medium">
              Click on the map to place the zone center
            </div>
          </div>
        )}
      </div>

      {/* --- Radius slider + number --- */}
      <div className="flex items-center gap-4">
        <label className="text-xs font-medium text-slate-500 whitespace-nowrap w-20">
          Radius
        </label>
        <input
          type="range"
          min={0.5}
          max={30}
          step={0.5}
          value={radiusKm || 5}
          onChange={(e) => handleRadiusChange(parseFloat(e.target.value))}
          className="flex-1 accent-brand-500 h-2 cursor-pointer"
        />
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={0.1}
            max={100}
            step={0.1}
            value={radiusKm || 5}
            onChange={(e) => handleRadiusChange(parseFloat(e.target.value) || 0.5)}
            className="input w-20 text-center text-sm !py-1.5"
          />
          <span className="text-xs text-slate-400">km</span>
        </div>
      </div>

      {/* --- Coordinates display (editable) --- */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="input-label">Latitude</label>
          <input
            type="number"
            step="any"
            className="input text-sm font-mono"
            value={center?.[0] ?? ''}
            placeholder="—"
            onChange={(e) => {
              const lat = parseFloat(e.target.value);
              if (!isNaN(lat)) {
                onChange({ lat, lng: center?.[1] || defaultCenter[1], radiusKm });
              }
            }}
          />
        </div>
        <div>
          <label className="input-label">Longitude</label>
          <input
            type="number"
            step="any"
            className="input text-sm font-mono"
            value={center?.[1] ?? ''}
            placeholder="—"
            onChange={(e) => {
              const lng = parseFloat(e.target.value);
              if (!isNaN(lng)) {
                onChange({ lat: center?.[0] || defaultCenter[0], lng, radiusKm });
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}
