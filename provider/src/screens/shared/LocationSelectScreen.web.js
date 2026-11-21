import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import MapView from '../../components/Map';
import { DEFAULT_REGION } from '../../constants/mapConfig';
import { COLORS, FONTS, RADIUS, SPACING } from '../../constants/theme';

export default function LocationSelectScreen({ visible, initialLocation, title, onCancel, onConfirm }) {
  const { height } = useWindowDimensions();
  const [latitude, setLatitude] = useState(initialLocation?.latitude?.toString() ?? '');
  const [longitude, setLongitude] = useState(initialLocation?.longitude?.toString() ?? '');
  const [locationPending, setLocationPending] = useState(false);
  const [message, setMessage] = useState('');
  const requestRef = useRef(0);

  useEffect(() => () => { requestRef.current++; }, []);

  const lat = Number(latitude);
  const lng = Number(longitude);
  const valid = latitude.trim() && longitude.trim() && Number.isFinite(lat) && Number.isFinite(lng) &&
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const region = valid ? { latitude: lat, longitude: lng } : undefined;

  const choose = ({ latitude, longitude }) => {
    requestRef.current++;
    setLocationPending(false);
    setMessage('');
    setLatitude(latitude.toFixed(6));
    setLongitude(longitude.toFixed(6));
  };

  function locate() {
    if (!navigator.geolocation) {
      setMessage('Browser location is unavailable. Use the map or enter coordinates.');
      return;
    }
    const requestId = ++requestRef.current;
    setLocationPending(true);
    setMessage('');
    navigator.geolocation.getCurrentPosition((result) => {
      if (requestId === requestRef.current) choose(result.coords);
    }, () => {
      if (requestId !== requestRef.current) return;
      setLocationPending(false);
      setMessage('Unable to get browser location. Use the map or enter coordinates.');
    }, { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 });
  }

  function edit(setter, value) {
    requestRef.current++;
    setLocationPending(false);
    setMessage('');
    setter(value);
  }

  function confirm() {
    if (!valid) {
      setMessage('Enter a latitude from −90 to 90 and a longitude from −180 to 180.');
      return;
    }
    onConfirm({ ...region, address: initialLocation?.address || null, source: 'map', lowConfidence: false });
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={[styles.dialog, { maxHeight: height - 24 }]}>
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.heading}>
              <Text style={FONTS.h2}>{title || 'Select pickup location'}</Text>
              <Pressable accessibilityRole="button" onPress={onCancel}><Text style={styles.link}>Cancel</Text></Pressable>
            </View>
            <MapView style={styles.map} initialRegion={DEFAULT_REGION} region={region}
              onPress={({ nativeEvent }) => choose(nativeEvent.coordinate)} />
            <Pressable accessibilityRole="button" onPress={locate} disabled={locationPending}>
              <Text style={styles.link}>{locationPending ? 'Locating…' : 'Use browser location'}</Text>
            </Pressable>
            <View style={styles.row}>
              <View style={styles.field}>
                <Text style={FONTS.medium}>Latitude</Text>
                <TextInput accessibilityLabel="Latitude" value={latitude}
                  onChangeText={(value) => edit(setLatitude, value)} inputMode="decimal" style={styles.input} />
              </View>
              <View style={styles.field}>
                <Text style={FONTS.medium}>Longitude</Text>
                <TextInput accessibilityLabel="Longitude" value={longitude}
                  onChangeText={(value) => edit(setLongitude, value)} inputMode="decimal" style={styles.input} />
              </View>
            </View>
            {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
            <Pressable accessibilityRole="button" style={styles.button} onPress={confirm}>
              <Text style={FONTS.semibold}>Confirm location</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, padding: SPACING.md, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.overlay },
  dialog: { width: '100%', maxWidth: 670, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface, overflow: 'hidden' },
  content: { padding: SPACING.lg, gap: SPACING.md },
  heading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  map: { height: 240, borderRadius: RADIUS.md },
  row: { flexDirection: 'row', gap: SPACING.md },
  field: { flex: 1, minWidth: 0, gap: SPACING.xs },
  input: { borderWidth: 1, borderColor: COLORS.borderLight, color: COLORS.textPrimary, borderRadius: RADIUS.sm, padding: SPACING.md },
  message: { ...FONTS.regular, color: COLORS.danger },
  link: { ...FONTS.semibold, color: COLORS.brandDark, paddingVertical: SPACING.sm },
  button: { alignItems: 'center', padding: SPACING.md, borderRadius: RADIUS.md, backgroundColor: COLORS.brand },
});
