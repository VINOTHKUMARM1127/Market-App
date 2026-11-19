import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MAP_STYLE_URL } from '../../constants/mapConfig';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { COLORS, FONTS, SPACING } from '../../constants/theme';

const MAPLIBRE_URL = 'https://unpkg.com/maplibre-gl@5.6.2/dist/maplibre-gl';
let mapLibrary;

function loadMapLibrary() {
  if (window.maplibregl) return Promise.resolve(window.maplibregl);
  if (!mapLibrary) {
    mapLibrary = withTimeout(new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = MAPLIBRE_URL + '.js';
      script.async = true;
      script.onload = () => window.maplibregl ? resolve(window.maplibregl) : reject(new Error('Map library unavailable'));
      script.onerror = () => reject(new Error('Map library unavailable'));
      document.head.appendChild(script);
      if (!document.querySelector('link[data-provider-map]')) {
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = MAPLIBRE_URL + '.css';
        css.dataset.providerMap = '';
        document.head.appendChild(css);
      }
    }), 8000).catch((error) => {
      mapLibrary = null;
      throw error;
    });
  }
  return mapLibrary;
}

export const Marker = () => null;

export default function MapView({ style, region, initialRegion, onPress }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const selection = useRef({ region, initialRegion, onPress });
  selection.current = { region, initialRegion, onPress };
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let active = true;
    loadMapLibrary().then((library) => {
      if (!active || !containerRef.current) return;
      const { region, initialRegion } = selection.current;
      const target = region || initialRegion;
      const map = new library.Map({
        container: containerRef.current,
        style: MAP_STYLE_URL,
        center: [target.longitude, target.latitude],
        zoom: region ? 14 : 12,
      });
      mapRef.current = map;
      const marker = new library.Marker({ draggable: true, color: COLORS.brandDark });
      markerRef.current = marker;

      const choose = ({ lat, lng }) => {
        selection.current.onPress?.({ nativeEvent: { coordinate: { latitude: lat, longitude: lng } } });
      };
      map.on('click', ({ lngLat }) => choose(lngLat));
      marker.on('dragend', () => choose(marker.getLngLat()));
      if (region) marker.setLngLat([region.longitude, region.latitude]).addTo(map);
      map.addControl(new library.NavigationControl({ showCompass: false }));
      setStatus('ready');
    }).catch(() => {
      if (active) setStatus('unavailable');
    });

    return () => {
      active = false;
      markerRef.current?.remove();
      mapRef.current?.remove();
      markerRef.current = null;
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!region || !mapRef.current) return;
    const center = [region.longitude, region.latitude];
    markerRef.current?.setLngLat(center).addTo(mapRef.current);
    mapRef.current.jumpTo({ center });
  }, [region?.latitude, region?.longitude]);

  return (
    <View style={[styles.mapBox, style]}>
      <div ref={containerRef} style={styles.map} />
      {status !== 'ready' && <Text accessibilityLiveRegion="polite" style={styles.message}>
        {status === 'loading' ? 'Loading map…' : 'Map unavailable. Enter the coordinates below.'}
      </Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  mapBox: { overflow: 'hidden', backgroundColor: COLORS.surfaceLight, justifyContent: 'center', alignItems: 'center' },
  map: { position: 'absolute', inset: 0 },
  message: { ...FONTS.regular, color: COLORS.textSecondary, padding: SPACING.lg, textAlign: 'center' },
});
