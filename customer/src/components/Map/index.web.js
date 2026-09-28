import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { MAP_STYLE_URL } from '../../constants/mapConfig';

export const Marker = () => null;

export const MapView = ({ style, region, initialRegion, onPress, children }) => {
  const targetRegion = region || initialRegion;
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  // Default to true if already loaded, else false
  const [maplibreLoaded, setMaplibreLoaded] = useState(typeof window !== 'undefined' && !!window.maplibregl);

  const onPressRef = useRef(onPress);
  useEffect(() => {
    onPressRef.current = onPress;
  }, [onPress]);

  useEffect(() => {
    if (typeof window === 'undefined' || window.maplibregl) {
      if (!maplibreLoaded) setMaplibreLoaded(true);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js';
    script.async = true;
    script.onload = () => setMaplibreLoaded(true);
    document.head.appendChild(script);

    const link = document.createElement('link');
    link.href = 'https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
  }, []);

  useEffect(() => {
    if (!maplibreLoaded || !targetRegion?.latitude || !targetRegion?.longitude || !mapContainerRef.current) return;
    
    if (!mapRef.current) {
      mapRef.current = new window.maplibregl.Map({
        container: mapContainerRef.current,
        style: MAP_STYLE_URL,
        center: [targetRegion.longitude, targetRegion.latitude],
        zoom: 15
      });

      markerRef.current = new window.maplibregl.Marker({ draggable: true })
        .setLngLat([targetRegion.longitude, targetRegion.latitude])
        .addTo(mapRef.current);

      markerRef.current.on('dragend', () => {
        const lngLat = markerRef.current.getLngLat();
        if (onPressRef.current) {
           onPressRef.current({ nativeEvent: { coordinate: { latitude: lngLat.lat, longitude: lngLat.lng } } });
        }
      });

      mapRef.current.on('click', (e) => {
        if (onPressRef.current) {
           markerRef.current.setLngLat(e.lngLat);
           onPressRef.current({ nativeEvent: { coordinate: { latitude: e.lngLat.lat, longitude: e.lngLat.lng } } });
        }
      });
    } else {
      mapRef.current.flyTo({ center: [targetRegion.longitude, targetRegion.latitude] });
      markerRef.current.setLngLat([targetRegion.longitude, targetRegion.latitude]);
    }
  }, [maplibreLoaded, targetRegion?.latitude, targetRegion?.longitude]);

  if (!targetRegion?.latitude || !targetRegion?.longitude) {
    return (
      <View style={[style, { backgroundColor: '#f1f5f9', justifyContent: 'center', alignItems: 'center' }]}>
        <span style={{color: '#94a3b8', fontSize: '13px', fontFamily: 'sans-serif'}}>Location not set</span>
      </View>
    );
  }

  return (
    <View style={style}>
      <div ref={mapContainerRef} style={{ width: '100%', height: '100%', position: 'absolute' }} />
      <View style={{ display: 'none' }}>{children}</View>
    </View>
  );
};

export default MapView;
