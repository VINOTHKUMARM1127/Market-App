import { useLanguage } from '../../lib/language';
import React, { useRef, useState, useMemo, useEffect } from 'react';
import { View, StyleSheet, ActivityIndicator, Text } from 'react-native';
import { COLORS } from '../../constants/theme';
import { TILE_URL_TEMPLATE, OSM_TILE_URL, TILE_ATTRIBUTION, TILE_MAX_ZOOM } from '../../constants/mapConfig';

export const Marker = () => null;

export const MapView = ({
  style,
  region,
  initialRegion,
  onPress,
  children,
  scrollEnabled = true,
  zoomEnabled = true,
  showsUserLocation = false,
  userLocation,
}) => {
  const iframeRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const { t } = useLanguage();
  const [mapError, setMapError] = useState(false);
  const pendingCommandsRef = useRef([]);

  const targetRegion = region || initialRegion;

  // Compute zoom from latitudeDelta/longitudeDelta
  const initialZoom = useMemo(() => {
    if (!targetRegion) return 15;
    const delta = targetRegion.longitudeDelta || targetRegion.latitudeDelta || 0.05;
    let zoom = Math.round(Math.log2(360 / delta));
    return Math.max(3, Math.min(zoom, TILE_MAX_ZOOM));
  }, [targetRegion]);

  const html = useMemo(() => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css" />
  <script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js"></script>
  <style>
    body, html { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background-color: #F5F1EA; }
    #map { width: 100%; height: 100%; }
    .leaflet-control-attribution a { pointer-events: none; text-decoration: none; color: inherit; }
    /* User location dot */
    .user-location-dot {
      width: 16px; height: 16px;
      background-color: #4C6FFF;
      border: 3px solid white;
      border-radius: 50%;
      box-shadow: 0 0 5px rgba(0,0,0,0.5);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    try {
      const map = L.map('map', {
        zoomControl: false,
        dragging: ${scrollEnabled},
        touchZoom: ${zoomEnabled},
        doubleClickZoom: ${zoomEnabled},
        scrollWheelZoom: ${zoomEnabled},
        boxZoom: ${zoomEnabled},
        keyboard: false,
        attributionControl: true
      }).setView([${targetRegion?.latitude || 0}, ${targetRegion?.longitude || 0}], ${initialZoom});

      function addTiles(url, attribution) {
        let loaded = false;
        const tiles = L.tileLayer(url, { maxZoom: ${TILE_MAX_ZOOM}, attribution });
        tiles.once('tileload', function() { loaded = true; });
        const timer = setTimeout(function() {
          if (loaded) return;
          if (url !== '${OSM_TILE_URL}') {
            map.removeLayer(tiles);
            addTiles('${OSM_TILE_URL}', '© OpenStreetMap contributors');
          } else {
            window.parent.postMessage(JSON.stringify({ type: 'error', message: 'Map tiles did not load' }), '*');
          }
        }, 4500);
        tiles.once('tileload', function() { clearTimeout(timer); });
        tiles.addTo(map);
      }
      addTiles('${TILE_URL_TEMPLATE}', '${TILE_ATTRIBUTION}');

      // Fix gray map rendering issue on some devices/mounts
      setTimeout(() => { map.invalidateSize(); }, 200);
      window.addEventListener('resize', () => { map.invalidateSize(); });

      // Remove Leaflet prefix
      map.attributionControl.setPrefix(false);

      let markers = {};
      let userMarker = null;

      function updateMarkers(newMarkers) {
        // Remove old markers that are not in new list
        const newIds = new Set(newMarkers.map(m => m.id));
        for (const id in markers) {
          if (!newIds.has(id)) {
            map.removeLayer(markers[id]);
            delete markers[id];
          }
        }

        // Add or update markers
        newMarkers.forEach(m => {
          if (markers[m.id]) {
            markers[m.id].setLatLng([m.latitude, m.longitude]);
          } else {
            const svgIcon = L.divIcon({
              className: 'custom-pin',
              html: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="' + m.pinColor + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="fill: ' + m.pinColor + '; filter: drop-shadow(0px 2px 2px rgba(0,0,0,0.3));"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3" fill="white"></circle></svg>',
              iconSize: [28, 28],
              iconAnchor: [14, 28]
            });
            const marker = L.marker([m.latitude, m.longitude], {
              icon: svgIcon,
              draggable: m.draggable,
            }).addTo(map);

            marker.on('dragend', (e) => {
              const pos = e.target.getLatLng();
              window.parent.postMessage(JSON.stringify({
                type: 'markerDragEnd',
                id: m.id,
                latitude: pos.lat,
                longitude: pos.lng
              }), '*');
            });

            markers[m.id] = marker;
          }
        });
      }

      function updateUserLocation(lat, lng, show) {
        if (show && lat !== undefined && lng !== undefined) {
          const pos = [lat, lng];
          if (userMarker) {
            userMarker.setLatLng(pos);
          } else {
            const icon = L.divIcon({ className: 'user-location-dot', iconSize: [22, 22] });
            userMarker = L.marker(pos, { icon, zIndexOffset: 1000 }).addTo(map);
          }
        } else if (userMarker) {
          map.removeLayer(userMarker);
          userMarker = null;
        }
      }

      map.on('click', (e) => {
        window.parent.postMessage(JSON.stringify({
          type: 'press',
          latitude: e.latlng.lat,
          longitude: e.latlng.lng
        }), '*');
      });

      window.addEventListener('message', (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'updateMarkers') {
            updateMarkers(data.markers);
          } else if (data.type === 'updateUserLocation') {
            updateUserLocation(data.lat, data.lng, data.show);
          } else if (data.type === 'animateToCoordinate') {
            map.flyTo([data.lat, data.lng], data.zoom || map.getZoom(), { duration: 0.3 });
          }
        } catch (e) {}
      });

      // Disable links just in case
      document.addEventListener('click', (e) => {
        if (e.target.tagName === 'A' || e.target.closest('a')) {
          e.preventDefault();
        }
      });

      window.parent.postMessage(JSON.stringify({ type: 'ready' }), '*');
    } catch (err) {
      window.parent.postMessage(JSON.stringify({ type: 'error', message: err.message }), '*');
    }
  </script>
</body>
</html>
  `, [scrollEnabled, zoomEnabled]);

  const sendCommand = (cmd) => {
    if (mapReady && iframeRef.current && iframeRef.current.contentWindow) {
      iframeRef.current.contentWindow.postMessage(JSON.stringify(cmd), '*');
    } else {
      pendingCommandsRef.current.push(cmd);
    }
  };

  useEffect(() => {
    const handleMessage = (event) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'ready') {
          setMapReady(true);
          // Flush pending commands
          if (iframeRef.current && iframeRef.current.contentWindow) {
            pendingCommandsRef.current.forEach(cmd => {
              iframeRef.current.contentWindow.postMessage(JSON.stringify(cmd), '*');
            });
          }
          pendingCommandsRef.current = [];
        } else if (data.type === 'press') {
          onPress?.({ nativeEvent: { coordinate: { latitude: data.latitude, longitude: data.longitude } } });
        } else if (data.type === 'error') {
          console.warn('Map IFrame Error:', data.message);
          setMapError(true);
        }
      } catch (e) {}
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onPress]);

  // React to region prop changes (used heavily by AddAddressScreen)
  useEffect(() => {
    if (region) {
      const delta = region.longitudeDelta || region.latitudeDelta || 0.05;
      let zoom = Math.round(Math.log2(360 / delta));
      zoom = Math.max(3, Math.min(zoom, TILE_MAX_ZOOM));
      
      sendCommand({
        type: 'animateToCoordinate',
        lat: region.latitude,
        lng: region.longitude,
        zoom
      });
    }
  }, [region?.latitude, region?.longitude, region?.latitudeDelta, region?.longitudeDelta]);

  // Collect all children (one level into Fragments)
  const allChildren = useMemo(() => {
    const childArray = React.Children.toArray(children);
    let result = [];
    childArray.forEach(c => {
       if (c.type === React.Fragment) {
          result.push(...React.Children.toArray(c.props.children));
       } else {
          result.push(c);
       }
    });
    return result;
  }, [children]);

  // Sync markers
  useEffect(() => {
    const markerData = allChildren
      .filter(c => c.type === Marker && Number.isFinite(c.props.coordinate?.latitude) && Number.isFinite(c.props.coordinate?.longitude))
      .map((c, idx) => ({
        id: c.props.identifier || idx.toString(),
        latitude: c.props.coordinate.latitude,
        longitude: c.props.coordinate.longitude,
        draggable: !!c.props.draggable,
        pinColor: c.props.pinColor || COLORS.brand || '#F59E0B',
      }));
    
    sendCommand({
      type: 'updateMarkers',
      markers: markerData
    });
  }, [allChildren]);

  // Sync user location
  useEffect(() => {
    sendCommand({
      type: 'updateUserLocation',
      lat: userLocation?.latitude,
      lng: userLocation?.longitude,
      show: showsUserLocation
    });
  }, [userLocation, showsUserLocation]);

  return (
    <View style={[style, styles.container]}>
      <iframe
        ref={iframeRef}
        srcDoc={html}
        style={{
          border: 0,
          width: '100%',
          height: '100%',
          backgroundColor: 'transparent',
          pointerEvents: (!scrollEnabled && !zoomEnabled && !onPress) ? 'none' : 'auto',
        }}
        title="Map"
        sandbox="allow-scripts allow-same-origin"
      />
      {mapError && (
        <View style={styles.errorOverlay}>
          <Text style={styles.errorText}>{t('Map could not load. Check your internet connection.')}</Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { overflow: 'hidden', backgroundColor: COLORS.surfaceLight, minHeight: 200 },
  errorOverlay: {
    position: 'absolute',
    top: 10,
    alignSelf: 'center',
    backgroundColor: COLORS.overlay || 'rgba(0,0,0,0.7)',
    padding: 8,
    borderRadius: 8,
  },
  errorText: { color: '#fff', fontSize: 12 },
});

export default MapView;
