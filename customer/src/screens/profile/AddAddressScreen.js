import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { showAlert } from '../../lib/alert';
import { useSelector } from 'react-redux';
import * as Location from 'expo-location';
import supabase from '../../lib/supabase';
import getAccurateLocation from '../../lib/getAccurateLocation';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { MapPin, Check, AlertTriangle } from 'lucide-react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import MapView, { Marker } from '../../components/Map';
import RequireLogin from '../../components/RequireLogin';
import { MAP_API_KEY } from '../../constants/mapConfig';

export default function AddAddressScreen({ navigation }) {
  const { profile } = useSelector((state) => state.auth);
  const activeColor = useSelector(selectActiveColor);
  const [label, setLabel] = useState('home');
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState(null);
  const [lng, setLng] = useState(null);
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [searching, setSearching] = useState(false);
  const [locationHint, setLocationHint] = useState(null);
  const [lowConfidenceWarning, setLowConfidenceWarning] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const abortControllerRef = useRef(null);
  const hasPin = Number.isFinite(lat) && Number.isFinite(lng);

  useEffect(() => {
    if (!MAP_API_KEY || address.length < 3) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    const handler = setTimeout(() => {
      fetchSuggestions(address);
    }, 400);
    return () => clearTimeout(handler);
  }, [address]);

  const fetchSuggestions = async (query) => {
    if (abortControllerRef.current) abortControllerRef.current.abort();
    abortControllerRef.current = new AbortController();
    setSearching(true);
    try {
      const res = await fetch(`https://api.geoapify.com/v1/geocode/autocomplete?text=${encodeURIComponent(query)}&filter=countrycode:in&apiKey=${MAP_API_KEY}`, {
        signal: abortControllerRef.current.signal
      });
      const data = await res.json();
      if (data && data.features) {
        setSuggestions(data.features);
        setShowSuggestions(true);
      }
    } catch (err) {
      if (err.name !== 'AbortError') console.warn('Autocomplete error', err);
    } finally {
      setSearching(false);
    }
  };

  const btnScale = useSharedValue(1);
  const animatedBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: btnScale.value }]
  }));

  async function handleUseCurrentLocation() {
    setLocating(true);
    setLocationHint(null);
    setLowConfidenceWarning(false);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        showAlert('Permission Denied', 'Location permission is required to auto-detect your address.');
        return;
      }
      
      const { coords, lowConfidence } = await getAccurateLocation({
        onAttempt: (attempt, accuracy) => {
          setLocationHint(`Refining location… (±${Math.round(accuracy)}m)`);
        }
      });
      
      setLat(coords.latitude);
      setLng(coords.longitude);
      setLowConfidenceWarning(lowConfidence);
      setLocationHint(null);

      if (!MAP_API_KEY) return;
      try {
        const res = await fetch(`https://api.geoapify.com/v1/geocode/reverse?lat=${coords.latitude}&lon=${coords.longitude}&apiKey=${MAP_API_KEY}`);
        const data = await res.json();
        if (data && data.features && data.features.length > 0) {
          setAddress(data.features[0].properties.formatted);
        }
      } catch (e) {
        console.warn('Reverse geocode failed', e);
      }
    } catch (err) {
      showAlert('Error', err.message);
    } finally {
      setLocating(false);
    }
  }

  async function handleSearchAddress() {
    if (!address.trim()) {
      showAlert('Required', 'Please enter an address to locate');
      return;
    }
    setSearching(true);
    setShowSuggestions(false);
    try {
      const fetchGeo = async (q) => {
        const res = await fetch(`https://api.geoapify.com/v1/geocode/search?text=${encodeURIComponent(q)}&filter=countrycode:in&apiKey=${MAP_API_KEY}`);
        return await res.json();
      };
      
      let data = await fetchGeo(address);
      
      if (!data?.features?.length) {
        data = await fetchGeo(address + ', Tamil Nadu, India');
      }

      if (data?.features?.length === 1) {
        const best = data.features[0];
        setLat(best.geometry.coordinates[1]);
        setLng(best.geometry.coordinates[0]);
        setAddress(best.properties.formatted || best.properties.address_line1 || address);
      } else if (data?.features?.length > 1) {
        setSuggestions(data.features);
        setShowSuggestions(true);
      } else {
        showAlert('Not Found', 'We could not find this place automatically. Please zoom and drag the map pin to your location.');
      }
    } catch (err) {
      showAlert('Error', 'Failed to connect to search provider. You can still drop the pin manually.');
    } finally {
      setSearching(false);
    }
  }

  async function handleSave() {
    if (saving || !profile?.id) return;
    if (!address.trim()) {
      showAlert('Required', 'Please enter an address');
      return;
    }
    if (!hasPin) {
      showAlert('Pin Required', 'Please use "Current Location" or "Locate on Map" to set a delivery pin before saving.');
      return;
    }
    setSaving(true);
    try {
      if (isDefault) {
        await supabase.from('addresses').update({ is_default: false }).eq('user_id', profile.id);
      }
      const { error } = await supabase.from('addresses').insert({
        user_id: profile.id,
        label,
        address_text: address.trim(),
        lat,
        lng,
        is_default: isDefault,
      });
      if (error) throw error;
      navigation.goBack();
    } catch (err) {
      if (err.message && err.message.includes('WORLD_CONFLICT:')) {
        const msg = err.message.replace('WORLD_CONFLICT:', '').trim();
        showAlert('Account Conflict', msg, [
          { text: 'Sign Out', onPress: () => supabase.auth.signOut(), style: 'destructive' },
          { text: 'Cancel', style: 'cancel' },
        ]);
      } else {
        showAlert('Error', err.message);
      }
    } finally {
      setSaving(false);
    }
  }

  const labels = ['home', 'work', 'other'];
  const { isDesktop } = useResponsiveLayout();

  return (
    <RequireLogin>
    <ScrollView style={styles.container} contentContainerStyle={[styles.scroll, isDesktop && styles.desktopScroll]}>
      <View style={isDesktop ? styles.desktopFormContainer : undefined}>
      {/* Label selector */}
      <Text style={styles.fieldLabel}>Label</Text>
      <View style={styles.labelRow}>
        {labels.map((l) => (
          <TouchableOpacity
            key={l}
            style={[styles.labelBtn, label === l && { backgroundColor: activeColor }]}
            onPress={() => setLabel(l)}
          >
            <Text style={[styles.labelText, label === l && { color: COLORS.white }]}>{l.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Auto-detect */}
      <TouchableOpacity style={styles.detectBtn} onPress={handleUseCurrentLocation} disabled={locating}>
        {locating ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
            <ActivityIndicator color={activeColor} size="small" />
            {locationHint && <Text style={[styles.detectText, { color: activeColor }]}>{locationHint}</Text>}
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <MapPin size={16} color={activeColor} style={{ marginRight: 6 }} />
            <Text style={[styles.detectText, { color: activeColor }]}>Use Current Location</Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Address */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: SPACING.lg, marginBottom: SPACING.sm }}>
        <Text style={[styles.fieldLabel, { marginTop: 0, marginBottom: 0 }]}>Address</Text>
        {MAP_API_KEY ? <TouchableOpacity onPress={handleSearchAddress} disabled={searching}>
          {searching ? (
            <ActivityIndicator size="small" color={activeColor} />
          ) : (
            <Text style={{ ...FONTS.medium, color: activeColor, fontSize: 13 }}>Locate on Map</Text>
          )}
        </TouchableOpacity> : null}
      </View>
      <View style={{ position: 'relative', zIndex: 10 }}>
        <TextInput
          style={[styles.input, styles.textarea]}
          value={address}
          onChangeText={setAddress}
          placeholder="Enter full address"
          placeholderTextColor={COLORS.textMuted}
          multiline
          accessibilityLabel="Full Address"
        />
        {showSuggestions && (
          <View style={styles.suggestionsContainer}>
            {searching && suggestions.length === 0 ? (
              <ActivityIndicator style={{ margin: SPACING.md }} color={activeColor} />
            ) : suggestions.length > 0 ? (
              suggestions.map((item, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.suggestionItem}
                  onPress={() => {
                    setAddress(item.properties.formatted || item.properties.address_line1 || address);
                    setLat(item.geometry.coordinates[1]);
                    setLng(item.geometry.coordinates[0]);
                    setShowSuggestions(false);
                  }}
                >
                  <MapPin size={14} color={COLORS.textSecondary} style={{ marginRight: SPACING.sm }} />
                  <Text style={styles.suggestionText}>{item.properties.formatted}</Text>
                </TouchableOpacity>
              ))
            ) : (
              <Text style={styles.noResultsText}>No results found</Text>
            )}
          </View>
        )}
      </View>

      {/* Map Preview */}
      <View style={styles.mapContainer}>
        <MapView
          style={styles.mapPreview}
          region={{
            latitude: lat ?? 11.3323,
            longitude: lng ?? 77.1264,
            latitudeDelta: 0.005,
            longitudeDelta: 0.005,
          }}
          onPress={async (e) => {
            if (e.nativeEvent.coordinate) {
              const newLat = e.nativeEvent.coordinate.latitude;
              const newLng = e.nativeEvent.coordinate.longitude;
              setLat(newLat);
              setLng(newLng);
              if (!MAP_API_KEY) return;
              try {
                const res = await fetch(`https://api.geoapify.com/v1/geocode/reverse?lat=${newLat}&lon=${newLng}&apiKey=${MAP_API_KEY}`);
                const data = await res.json();
                if (data && data.features && data.features.length > 0) {
                  setAddress(data.features[0].properties.formatted);
                }
              } catch (err) {
                console.warn('Reverse geocode failed', err);
              }
            }
          }}
        >
          {hasPin && <Marker coordinate={{ latitude: lat, longitude: lng }} />}
        </MapView>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: SPACING.sm }}>
          <MapPin size={14} color={COLORS.textMuted} style={{ marginRight: 4 }} />
          <Text style={styles.coords}>
            {hasPin ? `${lat.toFixed(4)}, ${lng.toFixed(4)}` : 'No pin set'} (Tap map to {hasPin ? 'move pin' : 'drop pin'})
          </Text>
        </View>
        {lowConfidenceWarning && (
          <View style={styles.warningBox}>
            <AlertTriangle size={16} color={COLORS.warning} />
            <Text style={styles.warningText}>This location may not be precise — drag the pin to your exact spot</Text>
          </View>
        )}
      </View>

      {/* Default toggle */}
      <TouchableOpacity style={styles.defaultRow} onPress={() => setIsDefault(!isDefault)}>
        <View style={[styles.checkbox, isDefault && { backgroundColor: activeColor, borderColor: activeColor }]}>
          {isDefault && <Check size={16} color={COLORS.white} />}
        </View>
        <Text style={styles.defaultLabel}>Set as default address</Text>
      </TouchableOpacity>

      <Animated.View style={animatedBtnStyle}>
        <TouchableOpacity
          style={[styles.saveBtn, { backgroundColor: activeColor }, saving && styles.disabled]}
          onPress={handleSave}
          disabled={saving}
          onPressIn={() => (btnScale.value = withSpring(0.96))}
          onPressOut={() => (btnScale.value = withSpring(1))}
        >
          {saving ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.saveText}>Save Address</Text>}
        </TouchableOpacity>
      </Animated.View>
      </View>
    </ScrollView>
    </RequireLogin>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.xl },
  fieldLabel: { ...FONTS.medium, fontSize: 13, color: COLORS.textSecondary, marginBottom: SPACING.sm, marginTop: SPACING.lg },
  labelRow: { flexDirection: 'row', gap: SPACING.sm },
  labelBtn: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, borderRadius: RADIUS.full, backgroundColor: COLORS.surfaceLight },
  labelText: { ...FONTS.small, fontWeight: '700', color: COLORS.textSecondary },
  detectBtn: { marginTop: SPACING.xl, padding: SPACING.md, alignItems: 'center' },
  detectText: { ...FONTS.medium },
  input: { backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, paddingHorizontal: SPACING.lg, paddingVertical: 12, color: COLORS.textPrimary, borderWidth: 1, borderColor: COLORS.border },
  textarea: { minHeight: 80, textAlignVertical: 'top' },
  coords: { ...FONTS.small, marginTop: SPACING.sm, color: COLORS.textMuted },
  defaultRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, marginTop: SPACING.xxl },
  checkbox: { width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: COLORS.textMuted, justifyContent: 'center', alignItems: 'center' },
  check: { color: COLORS.white, fontSize: 14, fontWeight: '700' },
  defaultLabel: { ...FONTS.medium },
  saveBtn: { paddingVertical: 14, borderRadius: RADIUS.md, alignItems: 'center', marginTop: SPACING.xxl },
  saveText: { ...FONTS.semibold, color: COLORS.white, fontSize: 15 },
  disabled: { opacity: 0.6 },
  mapContainer: { marginTop: SPACING.lg, marginBottom: SPACING.sm },
  mapPreview: { height: 180, width: '100%', borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.borderLight, overflow: 'hidden' },
  warningBox: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, backgroundColor: COLORS.warning + '15', padding: SPACING.sm, borderRadius: RADIUS.sm, marginTop: SPACING.sm, borderWidth: 1, borderColor: COLORS.warning + '30' },
  warningText: { ...FONTS.medium, fontSize: 12, color: '#9a6300', flex: 1 },
  suggestionsContainer: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md, marginTop: 4, maxHeight: 200, overflow: 'hidden' },
  suggestionItem: { flexDirection: 'row', alignItems: 'center', padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  suggestionText: { ...FONTS.medium, fontSize: 13, color: COLORS.textPrimary, flex: 1 },
  noResultsText: { ...FONTS.medium, fontSize: 13, color: COLORS.textMuted, padding: SPACING.md, textAlign: 'center' },
  
  /* Desktop Layout Styles */
  desktopScroll: {
    alignItems: 'center',
    paddingVertical: SPACING.xxxl,
  },
  desktopFormContainer: {
    width: '100%',
    maxWidth: 600,
    backgroundColor: COLORS.surface,
    padding: SPACING.xxl,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  }
});
