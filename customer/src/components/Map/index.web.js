import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';

export const Marker = () => null;

export const MapView = ({ style, region, initialRegion, onPress, children }) => {
  const targetRegion = region || initialRegion;
  
  if (targetRegion && targetRegion.latitude && targetRegion.longitude) {
    const lat = targetRegion.latitude;
    const lng = targetRegion.longitude;
    const iframeRef = useRef(null);
    
    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
          <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
          <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
          <style>
            body { padding: 0; margin: 0; }
            html, body, #map { height: 100%; width: 100%; }
          </style>
        </head>
        <body>
          <div id="map"></div>
          <script>
            var map = L.map('map').setView([${lat}, ${lng}], 15);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
              attribution: '&copy; OpenStreetMap'
            }).addTo(map);
            
            var customIcon = L.icon({
              iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
              iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
              shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
              iconSize: [25, 41],
              iconAnchor: [12, 41],
            });
            
            var marker = L.marker([${lat}, ${lng}], { icon: customIcon }).addTo(map);

            ${onPress ? `
              map.on('click', function(e) {
                marker.setLatLng(e.latlng);
                window.parent.postMessage({ type: 'MAP_CLICK', lat: e.latlng.lat, lng: e.latlng.lng }, '*');
              });
            ` : ''}

            window.addEventListener('message', function(event) {
              if (event.data && event.data.type === 'UPDATE_LOCATION') {
                var newLat = event.data.lat;
                var newLng = event.data.lng;
                map.flyTo([newLat, newLng], map.getZoom());
                marker.setLatLng([newLat, newLng]);
              }
            });
          </script>
        </body>
      </html>
    `;

    useEffect(() => {
      const handleMessage = (event) => {
        if (event.data && event.data.type === 'MAP_CLICK' && onPress) {
          onPress({
            nativeEvent: {
              coordinate: { latitude: event.data.lat, longitude: event.data.lng }
            }
          });
        }
      };
      window.addEventListener('message', handleMessage);
      return () => window.removeEventListener('message', handleMessage);
    }, [onPress]);

    useEffect(() => {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ type: 'UPDATE_LOCATION', lat, lng }, '*');
      }
    }, [lat, lng]);

    return (
      <View style={style}>
        <iframe
          ref={iframeRef}
          srcDoc={htmlContent}
          style={{ width: '100%', height: '100%', border: 0, position: 'absolute' }}
        />
        <View style={{ display: 'none' }}>{children}</View>
      </View>
    );
  }

  return (
    <View style={[style, { backgroundColor: '#f1f5f9', justifyContent: 'center', alignItems: 'center' }]}>
      <span style={{color: '#94a3b8', fontSize: '13px', fontFamily: 'sans-serif'}}>Location not set</span>
    </View>
  );
};

export default MapView;
