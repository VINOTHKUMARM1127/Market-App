import React, { useRef, useImperativeHandle, useState, forwardRef, useMemo, useEffect, useCallback } from 'react';
import { View, StyleSheet, ActivityIndicator, Text } from 'react-native';
import { WebView } from 'react-native-webview';
import { COLORS } from '../../constants/theme';
import { TILE_URL_TEMPLATE, TILE_ATTRIBUTION, TILE_MAX_ZOOM, MAP_REFERER_URL } from '../../constants/mapConfig';

export const Marker = () => null;
export const Circle = () => null;

export const MapView = forwardRef(({
  style,
  initialRegion,
  onPress,
  onMapReady,
  onRegionChangeComplete,
  children,
  scrollEnabled = true,
  zoomEnabled = true,
  pitchEnabled = false,
  rotateEnabled = false,
  showsUserLocation = false,
  showsMyLocationButton = false,
  zoomControlEnabled = true,
  userLocation,
}, ref) => {
  const webViewRef = useRef(null);
  const [mapError, setMapError] = useState(false);
  const mapReadyRef = useRef(false);
  const pendingCommandsRef = useRef([]);
  const lastCircleJsonRef = useRef('');

  const lastAnimatedCoords = useRef({ lat: null, lng: null });

  const injectWhenReady = useCallback((js) => {
    if (mapReadyRef.current && webViewRef.current) {
      webViewRef.current.injectJavaScript(js);
    } else {
      pendingCommandsRef.current.push(js);
    }
  }, []);

  // Compute zoom from latitudeDelta/longitudeDelta
  const initialZoom = useMemo(() => {
    if (!initialRegion) return 15;
    const delta = initialRegion.longitudeDelta || initialRegion.latitudeDelta || 0.05;
    let zoom = Math.round(Math.log2(360 / delta));
    return Math.max(3, Math.min(zoom, TILE_MAX_ZOOM));
  }, [initialRegion]);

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
        zoomControl: ${zoomControlEnabled},
        dragging: ${scrollEnabled},
        touchZoom: ${zoomEnabled},
        doubleClickZoom: ${zoomEnabled},
        scrollWheelZoom: ${zoomEnabled},
        boxZoom: ${zoomEnabled},
        keyboard: false,
        attributionControl: true
      }).setView([${initialRegion?.latitude || 0}, ${initialRegion?.longitude || 0}], ${initialZoom});

      L.tileLayer('${TILE_URL_TEMPLATE}', {
        maxZoom: ${TILE_MAX_ZOOM},
        attribution: '${TILE_ATTRIBUTION}'
      }).addTo(map);

      // Remove Leaflet prefix
      map.attributionControl.setPrefix(false);

      let markers = {};
      let circles = {};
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
              html: \`<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="\${m.pinColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="fill: \${m.pinColor}; filter: drop-shadow(0px 2px 2px rgba(0,0,0,0.3));"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3" fill="white"></circle></svg>\`,
              iconSize: [28, 28],
              iconAnchor: [14, 28]
            });
            const marker = L.marker([m.latitude, m.longitude], {
              icon: svgIcon,
              draggable: m.draggable,
              title: m.title || ''
            }).addTo(map);

            marker.on('dragend', (e) => {
              const pos = e.target.getLatLng();
              window.ReactNativeWebView.postMessage(JSON.stringify({
                type: 'markerDragEnd',
                id: m.id,
                latitude: pos.lat,
                longitude: pos.lng
              }));
            });

            marker.on('click', () => {
              window.ReactNativeWebView.postMessage(JSON.stringify({
                type: 'markerPress',
                id: m.id
              }));
            });

            markers[m.id] = marker;
          }
        });
      }

      function updateCircles(newCircles) {
        const newIds = new Set(newCircles.map(c => c.id));
        for (const id in circles) {
          if (!newIds.has(id)) {
            map.removeLayer(circles[id]);
            delete circles[id];
          }
        }
        newCircles.forEach(c => {
          if (circles[c.id]) {
            circles[c.id].setLatLng([c.lat, c.lng]);
            circles[c.id].setRadius(c.radius);
            circles[c.id].setStyle({
              color: c.strokeColor,
              weight: c.strokeWidth,
              fillColor: c.fillColor,
              fillOpacity: c.fillOpacity
            });
          } else {
            circles[c.id] = L.circle([c.lat, c.lng], {
              radius: c.radius,
              color: c.strokeColor,
              weight: c.strokeWidth,
              fillColor: c.fillColor,
              fillOpacity: c.fillOpacity,
              interactive: false
            }).addTo(map);
          }
        });
      }

      function fitToCircle(lat, lng, radiusMeters, padding, animated) {
        const center = L.latLng(lat, lng);
        const bounds = center.toBounds(radiusMeters * 2);
        map.fitBounds(bounds, {
          padding: [padding.top || 0, padding.right || 0, padding.bottom || 0, padding.left || 0],
          maxZoom: ${TILE_MAX_ZOOM},
          animate: animated !== false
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
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'press',
          latitude: e.latlng.lat,
          longitude: e.latlng.lng
        }));
      });

      map.on('moveend', () => {
        const center = map.getCenter();
        const bounds = map.getBounds();
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'moveEnd',
          latitude: center.lat,
          longitude: center.lng,
          latitudeDelta: bounds.getNorth() - bounds.getSouth(),
          longitudeDelta: bounds.getEast() - bounds.getWest()
        }));
      });

      // Expose globally for injected JS
      window.mapAPI = {
        updateMarkers,
        updateCircles,
        updateUserLocation,
        fitToCircle,
        animateToCoordinate: (lat, lng, zoom) => {
          map.flyTo([lat, lng], zoom || map.getZoom(), { duration: 0.3 });
        },
        fitToCoordinates: (coords, padding) => {
          if (!coords || coords.length === 0) return;
          const latLngs = coords.map(c => [c.latitude, c.longitude]);
          const bounds = L.latLngBounds(latLngs);
          map.fitBounds(bounds, { padding: [padding.left || 0, padding.top || 0], maxZoom: ${TILE_MAX_ZOOM} });
        }
      };

      // Disable links just in case
      document.addEventListener('click', (e) => {
        if (e.target.tagName === 'A' || e.target.closest('a')) {
          e.preventDefault();
        }
      });

      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ready' }));
    } catch (err) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: err.message }));
    }
  </script>
</body>
</html>
  `, [initialRegion?.latitude, initialRegion?.longitude, initialZoom, scrollEnabled, zoomEnabled, zoomControlEnabled]);

  const source = useMemo(() => ({ html, baseUrl: MAP_REFERER_URL }), [html]);

  const handleMessage = (event) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'ready') {
        mapReadyRef.current = true;
        // Flush queued commands
        pendingCommandsRef.current.forEach(js => {
          webViewRef.current && webViewRef.current.injectJavaScript(js);
        });
        pendingCommandsRef.current = [];
        onMapReady?.();
      } else if (data.type === 'press') {
        onPress?.({ nativeEvent: { coordinate: { latitude: data.latitude, longitude: data.longitude } } });
      } else if (data.type === 'moveEnd') {
        onRegionChangeComplete?.({
          latitude: data.latitude,
          longitude: data.longitude,
          latitudeDelta: data.latitudeDelta,
          longitudeDelta: data.longitudeDelta,
        });
      } else if (data.type === 'markerDragEnd') {
        // We find the child and call its onDragEnd
        const childArray = React.Children.toArray(children);
        // also look one level deep for fragments
        let allChildren = [];
        childArray.forEach(c => {
           if (c.type === React.Fragment) {
              allChildren.push(...React.Children.toArray(c.props.children));
           } else {
              allChildren.push(c);
           }
        });
        const marker = allChildren.find((c, idx) => (c.props.identifier || idx.toString()) === data.id);
        if (marker && marker.props.onDragEnd) {
          marker.props.onDragEnd({ nativeEvent: { coordinate: { latitude: data.latitude, longitude: data.longitude } } });
        }
      } else if (data.type === 'markerPress') {
        // Similar to dragEnd
      } else if (data.type === 'error') {
        console.warn('Map WebView Error:', data.message);
        setMapError(true);
      }
    } catch (e) {}
  };

  useImperativeHandle(ref, () => ({
    animateToCoordinate: (lat, lng, delta = 0.01) => {
      if (!webViewRef.current) return;
      if (lastAnimatedCoords.current.lat !== lat || lastAnimatedCoords.current.lng !== lng) {
        lastAnimatedCoords.current = { lat, lng };
        let zoom = Math.round(Math.log2(360 / delta));
        zoom = Math.max(3, Math.min(zoom, TILE_MAX_ZOOM));
        webViewRef.current.injectJavaScript(`window.mapAPI && window.mapAPI.animateToCoordinate(${lat}, ${lng}, ${zoom}); true;`);
      }
    },
    fitToCoordinates: (coords, options = {}) => {
      if (!webViewRef.current || !coords) return;
      const { edgePadding = { top: 60, right: 60, bottom: 60, left: 60 }, animated = true } = options;
      webViewRef.current.injectJavaScript(`window.mapAPI && window.mapAPI.fitToCoordinates(${JSON.stringify(coords)}, ${JSON.stringify(edgePadding)}); true;`);
    },
    fitToCircle: (center, radiusMeters, options = {}) => {
      if (!center || !Number.isFinite(center.latitude) || !Number.isFinite(center.longitude) || !Number.isFinite(radiusMeters) || radiusMeters <= 0) return;
      const { edgePadding = { top: 40, right: 40, bottom: 40, left: 40 }, animated = true } = options;
      const js = `window.mapAPI && window.mapAPI.fitToCircle(${center.latitude}, ${center.longitude}, ${radiusMeters}, ${JSON.stringify(edgePadding)}, ${animated}); true;`;
      injectWhenReady(js);
    },
    getMapRef: () => webViewRef.current,
  }));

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
    if (!webViewRef.current) return;

    const markerData = allChildren
      .filter(c => c.type === Marker && Number.isFinite(c.props.coordinate?.latitude) && Number.isFinite(c.props.coordinate?.longitude))
      .map((c, idx) => ({
        id: c.props.identifier || idx.toString(),
        latitude: c.props.coordinate.latitude,
        longitude: c.props.coordinate.longitude,
        draggable: !!c.props.draggable,
        pinColor: c.props.pinColor || COLORS.brand,
        title: c.props.title || '',
      }));
    
    webViewRef.current.injectJavaScript(`window.mapAPI && window.mapAPI.updateMarkers(${JSON.stringify(markerData)}); true;`);
  }, [allChildren]);

  // Sync circles
  useEffect(() => {
    if (!webViewRef.current) return;

    const circleData = allChildren
      .filter(c => c.type === Circle
        && Number.isFinite(c.props.center?.latitude)
        && Number.isFinite(c.props.center?.longitude)
        && Number.isFinite(c.props.radius)
        && c.props.radius > 0)
      .map((c, idx) => ({
        id: c.props.identifier || `circle_${idx}`,
        lat: c.props.center.latitude,
        lng: c.props.center.longitude,
        radius: c.props.radius,
        strokeColor: c.props.strokeColor || COLORS.brand,
        strokeWidth: c.props.strokeWidth || 2,
        fillColor: c.props.fillColor || COLORS.brand,
        fillOpacity: c.props.fillOpacity !== undefined ? c.props.fillOpacity : 0.13,
      }));

    const json = JSON.stringify(circleData);
    if (json !== lastCircleJsonRef.current) {
      lastCircleJsonRef.current = json;
      webViewRef.current.injectJavaScript(`window.mapAPI && window.mapAPI.updateCircles(${json}); true;`);
    }
  }, [allChildren]);

  // Sync user location
  useEffect(() => {
    if (!webViewRef.current) return;
    const lat = userLocation?.latitude;
    const lng = userLocation?.longitude;
    webViewRef.current.injectJavaScript(`window.mapAPI && window.mapAPI.updateUserLocation(${lat !== undefined ? lat : 'undefined'}, ${lng !== undefined ? lng : 'undefined'}, ${showsUserLocation}); true;`);
  }, [userLocation, showsUserLocation]);

  return (
    <View style={[style, styles.container]}>
      <WebView
        ref={webViewRef}
        style={styles.webview}
        source={source}
        originWhitelist={['*']}
        onMessage={handleMessage}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        scrollEnabled={false}
        nestedScrollEnabled={true}
        bounces={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        onShouldStartLoadWithRequest={(request) => {
          // Block external navigation
          return request.url === 'about:blank' || request.url.startsWith('https://YOUR-DOMAIN') || request.url === MAP_REFERER_URL;
        }}
        onError={() => setMapError(true)}
        onHttpError={() => setMapError(true)}
        renderLoading={() => <ActivityIndicator size="small" color={COLORS.brand} style={styles.loader} />}
        startInLoadingState={true}
      />
      {mapError && (
        <View style={styles.errorOverlay}>
          <Text style={styles.errorText}>Map could not load. Check your internet connection.</Text>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { overflow: 'hidden', backgroundColor: COLORS.surfaceLight },
  webview: { flex: 1, backgroundColor: 'transparent' },
  loader: { ...StyleSheet.absoluteFillObject, backgroundColor: COLORS.surfaceLight },
  errorOverlay: {
    position: 'absolute',
    top: 10,
    alignSelf: 'center',
    backgroundColor: COLORS.overlay,
    padding: 8,
    borderRadius: 8,
  },
  errorText: { color: COLORS.white, fontSize: 12 },
});

export default MapView;
