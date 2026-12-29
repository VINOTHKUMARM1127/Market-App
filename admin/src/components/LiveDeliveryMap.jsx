import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import supabase, { liveChannel } from '../lib/supabase';
import { formatDistanceToNow, differenceInMinutes } from 'date-fns';

// Fix leaflet default icon issue
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.7.1/dist/images/marker-shadow.png',
});

// Custom icons
const partnerIcon = new L.Icon({
  iconUrl: 'https://cdn.rawgit.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-violet.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

const pickupIcon = new L.Icon({
  iconUrl: 'https://cdn.rawgit.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-blue.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

const dropIcon = new L.Icon({
  iconUrl: 'https://cdn.rawgit.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-green.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

function MapBounds({ positions }) {
  const map = useMap();
  useEffect(() => {
    if (positions.length > 0) {
      const bounds = L.latLngBounds(positions);
      map.fitBounds(bounds, { padding: [30, 30] });
    }
  }, [positions, map]);
  return null;
}

export default function LiveDeliveryMap({ partnerId, pickupLat, pickupLng, dropLat, dropLng }) {
  const [partnerLocation, setPartnerLocation] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [now, setNow] = useState(new Date());

  const fetchLocation = async () => {
    if (!partnerId) return;
    try {
      const { data } = await supabase
        .from('delivery_partners')
        .select('current_lat, current_lng, location_updated_at')
        .eq('id', partnerId)
        .single();
      
      if (data && data.current_lat) {
        setPartnerLocation([data.current_lat, data.current_lng]);
        setUpdatedAt(new Date(data.location_updated_at));
      }
    } catch (e) {
      console.warn('Failed to fetch partner location:', e);
    }
  };

  useEffect(() => {
    fetchLocation();

    // Poll every 15s
    const pollInterval = setInterval(fetchLocation, 15000);

    // Also subscribe to realtime updates
    const channel = liveChannel(`partner-loc-${partnerId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'delivery_partners', filter: `id=eq.${partnerId}` },
        (payload) => {
          if (payload.new.current_lat) {
            setPartnerLocation([payload.new.current_lat, payload.new.current_lng]);
            setUpdatedAt(new Date(payload.new.location_updated_at));
          }
        }
      )
      .subscribe();

    return () => {
      clearInterval(pollInterval);
      supabase.removeChannel(channel);
    };
  }, [partnerId]);

  // Tick clock for "updated X ago"
  useEffect(() => {
    const tickInterval = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(tickInterval);
  }, []);

  let freshnessColor = 'text-success-600';
  if (updatedAt) {
    const mins = differenceInMinutes(now, updatedAt);
    if (mins >= 5) freshnessColor = 'text-danger-600';
    else if (mins >= 2) freshnessColor = 'text-warning-600';
  }

  const positions = [];
  if (partnerLocation) positions.push(partnerLocation);
  if (pickupLat && pickupLng) positions.push([pickupLat, pickupLng]);
  if (dropLat && dropLng) positions.push([dropLat, dropLng]);

  return (
    <div className="mt-4 border-t border-slate-100 pt-4">
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-xs font-semibold text-slate-700">Live Location</h4>
        {updatedAt && (
          <span className={`text-[10px] font-medium ${freshnessColor}`}>
            Updated {formatDistanceToNow(updatedAt, { addSuffix: true })}
          </span>
        )}
      </div>

      <div className="h-48 w-full bg-slate-100 rounded-lg overflow-hidden relative z-0 border border-slate-200">
        {positions.length > 0 ? (
          <MapContainer 
            center={partnerLocation || positions[0]} 
            zoom={13} 
            style={{ height: '100%', width: '100%', zIndex: 0 }}
          >
            <TileLayer
              attribution='&copy; <a href="https://osm.org/copyright">OSM</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {pickupLat && pickupLng && (
              <Marker position={[pickupLat, pickupLng]} icon={pickupIcon}>
                <Popup>Pickup</Popup>
              </Marker>
            )}
            {dropLat && dropLng && (
              <Marker position={[dropLat, dropLng]} icon={dropIcon}>
                <Popup>Drop-off</Popup>
              </Marker>
            )}
            {partnerLocation && (
              <Marker position={partnerLocation} icon={partnerIcon}>
                <Popup>Partner</Popup>
              </Marker>
            )}
            <MapBounds positions={positions} />
          </MapContainer>
        ) : (
          <div className="h-full w-full flex items-center justify-center text-slate-400 text-xs">
            Location unavailable
          </div>
        )}
      </div>
    </div>
  );
}
