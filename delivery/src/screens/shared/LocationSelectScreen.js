import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import useLocation from '../../hooks/useLocation';
import MapView, { Marker } from '../../components/Map';
import { DEFAULT_REGION } from '../../constants/mapConfig';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { Crosshair, MapPin, ArrowLeft } from '../../constants/icons';
import { AlertTriangle } from 'lucide-react-native';

const Content = ({ visible, initialLocation, title, onConfirm, onCancel }) => {
  const insets = useSafeAreaInsets();
  const mapRef = useRef(null);
  
  const { status, coords, lowConfidence, hint, errorMessage, requestLocation, openSettings } = useLocation();

  const [selectedCoords, setSelectedCoords] = useState(initialLocation || null);
  const [manualOverride, setManualOverride] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // 1. Request location on open if no initialLocation
  useEffect(() => {
    if (visible && !initialLocation) {
      setManualOverride(false);
      requestLocation();
    } else if (visible && initialLocation) {
      setSelectedCoords(initialLocation);
      setManualOverride(true);
    }
  }, [visible, initialLocation]);

  // 2. React to GPS location coming in
  useEffect(() => {
    if (coords && !manualOverride) {
      setSelectedCoords(coords);
      if (mapRef.current) {
        mapRef.current.animateToCoordinate(coords.latitude, coords.longitude);
      }
    }
  }, [coords, manualOverride]);

  const handleMapPress = (e) => {
    if (e.nativeEvent && e.nativeEvent.coordinate) {
      const { latitude, longitude } = e.nativeEvent.coordinate;
      setManualOverride(true);
      setSelectedCoords({ latitude, longitude });
      if (mapRef.current) {
         mapRef.current.animateToCoordinate(latitude, longitude);
      }
    }
  };

  const handleUseCurrentLocation = () => {
    setManualOverride(false);
    requestLocation();
  };

  const handleConfirm = async () => {
    if (!selectedCoords) return;
    setConfirming(true);
    
    let addressStr = null;
    try {
      const geocodePromise = Location.reverseGeocodeAsync({
        latitude: selectedCoords.latitude,
        longitude: selectedCoords.longitude
      });
      
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), 5000)
      );

      const results = await Promise.race([geocodePromise, timeoutPromise]);
      if (results && results.length > 0) {
        const res = results[0];
        const parts = [res.name, res.street, res.district, res.city, res.region, res.postalCode]
          .filter(Boolean)
          .filter((v, i, a) => a.indexOf(v) === i); // Distinct
        
        if (parts.length > 0) {
          addressStr = parts.join(', ');
        }
      }
    } catch (e) {
      // Best effort, ignore failures
    } finally {
      setConfirming(false);
      onConfirm({
        latitude: selectedCoords.latitude,
        longitude: selectedCoords.longitude,
        address: addressStr,
        source: manualOverride ? 'tap' : 'gps',
        lowConfidence: manualOverride ? false : lowConfidence
      });
    }
  };

  const getInitialRegion = () => {
    if (initialLocation) {
      return {
        latitude: initialLocation.latitude,
        longitude: initialLocation.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      };
    }
    return DEFAULT_REGION;
  };

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, SPACING.lg) }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onCancel} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={24} />
        </TouchableOpacity>
        <Text style={styles.title}>{title || 'Select Location'}</Text>
      </View>

      {/* Persistant Status Area */}
      <View style={styles.statusContainer}>
        {status === 'locating' || status === 'requesting_permission' ? (
          <View style={styles.statusBox}>
            <ActivityIndicator color={COLORS.brand} size="small" />
            <Text style={styles.statusText}>{hint || 'Locating...'}</Text>
          </View>
        ) : status === 'denied' ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
            <TouchableOpacity onPress={requestLocation} style={styles.actionBtn}>
              <Text style={styles.actionBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : status === 'blocked' ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
            <TouchableOpacity onPress={openSettings} style={styles.actionBtn}>
              <Text style={styles.actionBtnText}>Open Settings</Text>
            </TouchableOpacity>
          </View>
        ) : status === 'services_off' ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
            <TouchableOpacity onPress={requestLocation} style={styles.actionBtn}>
              <Text style={styles.actionBtnText}>Enable Location</Text>
            </TouchableOpacity>
          </View>
        ) : (status === 'error' || status === 'timeout') ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
            <TouchableOpacity onPress={requestLocation} style={styles.actionBtn}>
              <Text style={styles.actionBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {!manualOverride && lowConfidence && status === 'ready' && (
          <View style={styles.warningBox}>
            <AlertTriangle color={COLORS.warning} size={16} />
            <Text style={styles.warningText}>Location may be imprecise. Move the pin to your exact spot.</Text>
          </View>
        )}
      </View>

      <View style={styles.mapContainer}>
        <MapView
          ref={mapRef}
          style={styles.map}
          initialRegion={getInitialRegion()}
          onPress={handleMapPress}
          showsUserLocation={status === 'ready'}
          userLocation={coords}
          showsMyLocationButton={false}
          pitchEnabled={false}
          rotateEnabled={false}
          zoomControlEnabled={true}
        >
          {selectedCoords && (
            <Marker 
              coordinate={{ latitude: selectedCoords.latitude, longitude: selectedCoords.longitude }} 
              draggable 
              onDragEnd={handleMapPress}
              pinColor={COLORS.brand}
            />
          )}
        </MapView>
        
        <TouchableOpacity 
          style={styles.locationBtn} 
          onPress={handleUseCurrentLocation}
          disabled={status === 'locating'}
        >
          {status === 'locating' ? (
            <ActivityIndicator color={COLORS.brand} size="small" />
          ) : (
            <Crosshair color={COLORS.brand} size={20} />
          )}
          <Text style={styles.locationBtnText}>Use Current Location</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, SPACING.lg) }]}>
        <View style={styles.readoutBox}>
          {selectedCoords ? (
            <Text style={styles.readoutText}>
              {selectedCoords.latitude.toFixed(6)}, {selectedCoords.longitude.toFixed(6)}
            </Text>
          ) : (
            <Text style={styles.readoutTextEmpty}>No location selected</Text>
          )}
        </View>

        <TouchableOpacity
          style={[styles.confirmBtn, (!selectedCoords || confirming) && styles.confirmBtnDisabled]}
          onPress={handleConfirm}
          disabled={!selectedCoords || confirming}
        >
          {confirming ? (
            <ActivityIndicator color={COLORS.black} size="small" />
          ) : (
            <Text style={styles.confirmBtnText}>Confirm Location</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

export default function LocationSelectScreen({ visible, initialLocation, title, onConfirm, onCancel }) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      <SafeAreaProvider>
        {visible && (
          <Content
            visible={visible}
            initialLocation={initialLocation}
            title={title}
            onConfirm={onConfirm}
            onCancel={onCancel}
          />
        )}
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
  },
  backButton: { marginRight: SPACING.md, padding: SPACING.xs },
  title: { ...FONTS.h2 },
  statusContainer: { paddingHorizontal: SPACING.lg },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm,
  },
  statusText: { ...FONTS.caption, color: COLORS.textSecondary },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
    backgroundColor: COLORS.danger + '10',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.danger + '30',
  },
  errorText: { ...FONTS.medium, fontSize: 12, color: COLORS.danger, flex: 1, marginRight: SPACING.sm },
  actionBtn: { backgroundColor: COLORS.danger, paddingHorizontal: SPACING.sm, paddingVertical: 6, borderRadius: RADIUS.sm },
  actionBtnText: { ...FONTS.semibold, fontSize: 12, color: COLORS.white },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
    backgroundColor: COLORS.warning + '10',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.warning + '30',
    gap: SPACING.xs,
  },
  warningText: { ...FONTS.medium, fontSize: 12, color: '#9a6300', flex: 1 },
  mapContainer: {
    flex: 1,
    position: 'relative',
  },
  map: { flex: 1 },
  locationBtn: {
    position: 'absolute',
    bottom: SPACING.md,
    right: SPACING.md,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    elevation: 3,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4,
  },
  locationBtnText: { ...FONTS.medium, color: COLORS.textPrimary, fontSize: 13 },
  footer: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  readoutBox: { marginBottom: SPACING.lg, alignItems: 'center' },
  readoutText: { ...FONTS.caption, fontSize: 13, color: COLORS.textSecondary, fontFamily: 'monospace' },
  readoutTextEmpty: { ...FONTS.caption, fontSize: 13, color: COLORS.textMuted },
  confirmBtn: {
    backgroundColor: COLORS.brand,
    paddingVertical: 16,
    borderRadius: RADIUS.md,
    alignItems: 'center',
  },
  confirmBtnDisabled: { opacity: 0.5 },
  confirmBtnText: { ...FONTS.semibold, color: COLORS.black, fontSize: 16 },
});
