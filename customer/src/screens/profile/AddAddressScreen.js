import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useState, useEffect, useRef } from 'react';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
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
import { useDeliveryZone } from '../../hooks/useDeliveryZone';
import { validPin, confirmedAddress, PULIAMPATTI, reverseAddress, searchAddresses } from '../../lib/addressSearch';

export default function AddAddressScreen({ navigation }) {
  useCustomerLanguage();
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
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMessage, setSearchMessage] = useState(null);
  const searchController = useRef(null);
  const hasPin = validPin(lat, lng);
  const action = useRef(0);
  const { checkZone, result: zone, error: zoneError } = useDeliveryZone();
  useEffect(() => { if (hasPin) checkZone(lat, lng); }, [hasPin, lat, lng, checkZone]);

  useEffect(() => {
    if (searchQuery.trim().length < 3) return;
    const timer = setTimeout(() => runSearch(searchQuery, true), 500);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => () => { action.current++; searchController.current?.abort(); }, []);

  function stopSearch() {
    action.current++;
    searchController.current?.abort();
    searchController.current = null;
    setSearchQuery('');
    setSuggestions([]);
    setSearchMessage(null);
    setSearching(false);
  }

  function selectPlace(place) {
    stopSearch();
    setAddress(confirmedAddress(address, place));
    if (place.landmark) setSearchMessage(translate(place.landmark));
    setLat(place.latitude);
    setLng(place.longitude);
    setLowConfidenceWarning(place.approximate);
  }

  function changeAddress(text) {
    stopSearch();
    setAddress(text);
    setSearchQuery(text);
  }

  async function runSearch(query, autocomplete) {
    searchController.current?.abort();
    const controller = new AbortController();
    searchController.current = controller;
    setSearchMessage(null);
    setSearching(true);
    try {
      const places = await searchAddresses(query.trim(), { signal: controller.signal, autocomplete });
      if (controller.signal.aborted) return;
      if (!autocomplete && places.length === 1 && !places[0].approximate) selectPlace(places[0]);
      else {
        setSuggestions(places);
        if (!places.length) setSearchMessage(translate("No matching place. Use Current Location or tap the map to set a pin."));
      }
    } catch {
      if (!controller.signal.aborted) setSearchMessage(translate("Address search is unavailable. You can still set a pin on the map."));
    } finally {
      if (searchController.current === controller) setSearching(false);
    }
  }

  const btnScale = useSharedValue(1);
  const animatedBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: btnScale.value }]
  }));

  async function handleUseCurrentLocation() {
    stopSearch();
    const token = action.current;
    setLocating(true);
    setLocationHint(null);
    setLowConfidenceWarning(false);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        showAlert(translate("Permission Denied"), translate("Location permission is required to auto-detect your address."));
        return;
      }
      
      const { coords, lowConfidence } = await getAccurateLocation({
        onAttempt: (attempt, accuracy) => {
          if (token === action.current) setLocationHint(translate("Refining location… (±{0}m)", [Math.round(accuracy)]));
        }
      });
      
      if (action.current !== token) return;
      setLat(coords.latitude);
      setLng(coords.longitude);
      setLowConfidenceWarning(lowConfidence);
      setLocationHint(null);

      stopSearch();
      if (!address.trim()) {
        const controller = new AbortController();
        searchController.current = controller;
        try {
          const label = await reverseAddress(coords.latitude, coords.longitude, controller.signal);
          if (label && !controller.signal.aborted) setAddress(label);
        } catch {
          // The coordinates are usable even when reverse geocoding fails.
        }
      }
    } catch (err) {
      showAlert(translate("Error"), err.message);
    } finally {
      setLocating(false);
    }
  }

  async function handleSearchAddress() {
    if (address.trim().length < 3) {
      showAlert(translate("Enter an address"), translate("Type at least three characters to search."));
      return;
    }
    setSearchQuery('');
    stopSearch();
    await runSearch(address, false);
  }

  async function handleSave() {
    if (saving || !profile?.id) return;
    if (!address.trim()) {
      showAlert(translate("Required"), translate("Please enter an address"));
      return;
    }
    if (!hasPin) {
      showAlert(translate("Pin Required"), translate("Please use \"Current Location\" or \"Locate on Map\" to set a delivery pin before saving."));
      return;
    }
    if (lowConfidenceWarning) {
      showAlert(translate("Confirm pin"), translate("Tap the map to confirm your exact location before saving."));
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
        showAlert(translate("Account Conflict"), msg, [
          { text: translate("Sign Out"), onPress: () => supabase.auth.signOut(), style: 'destructive' },
          { text: translate("Cancel"), style: 'cancel' },
        ]);
      } else {
        showAlert(translate("Error"), err.message);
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
      <Text style={styles.fieldLabel}>{translate("Label")}</Text>
      <View style={styles.labelRow}>
        {labels.map((l) => (
          <TouchableOpacity
            key={l}
            style={[styles.labelBtn, label === l && { backgroundColor: activeColor }]}
            onPress={() => setLabel(l)}
          >
            <Text style={[styles.labelText, label === l && { color: COLORS.white }]}>{translate(l.toUpperCase())}</Text>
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
            <Text style={[styles.detectText, { color: activeColor }]}>{translate("Use Current Location")}</Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Address */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: SPACING.lg, marginBottom: SPACING.sm }}>
        <Text style={[styles.fieldLabel, { marginTop: 0, marginBottom: 0 }]}>{translate("Address")}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ busy: searching }} onPress={handleSearchAddress}>
          <Text style={{ ...FONTS.medium, color: activeColor, fontSize: 13 }}>{translate("Locate on Map")}</Text>
        </TouchableOpacity>
      </View>
      <View style={{ position: 'relative', zIndex: 10 }}>
        <TextInput
          style={[styles.input, styles.textarea]}
          value={address}
          onChangeText={changeAddress}
          placeholder={translate("Enter full address")}
          placeholderTextColor={COLORS.textMuted}
          multiline
          accessibilityLabel={translate("Full Address")}
        />
        {searching && suggestions.length === 0 && (
          <SkeletonRegion label={translate("Loading address suggestions")}>
            <View style={styles.suggestionsContainer}>
              <SkeletonRows count={2} renderRow={(index) => (
                <View style={styles.suggestionItem}>
                  <SkeletonBlock width={14} height={14} radius={7} style={{ marginRight: SPACING.sm }} />
                  <SkeletonLine width={index === 0 ? '83%' : '64%'} style={styles.suggestionText} />
                </View>
              )} />
            </View>
          </SkeletonRegion>
        )}
        {suggestions.length > 0 && (
          <View style={styles.suggestionsContainer}>
            {suggestions.map((place) => (
              <TouchableOpacity
                key={`${place.latitude},${place.longitude}:${place.label}`}
                accessibilityRole="button"
                style={styles.suggestionItem}
                onPress={() => selectPlace(place)}
              >
                <MapPin size={14} color={COLORS.textSecondary} style={{ marginRight: SPACING.sm }} />
                <Text style={styles.suggestionText}>{place.label}{place.approximate ? translate("· Approximate") : ''}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {searchMessage && <Text style={styles.noResultsText}>{searchMessage}</Text>}
      </View>

      {/* Map Preview */}
      <View style={styles.mapContainer}>
        <MapView
          style={styles.mapPreview}
          region={{
            latitude: lat ?? PULIAMPATTI.latitude,
            longitude: lng ?? PULIAMPATTI.longitude,
            latitudeDelta: hasPin ? 0.008 : 0.045,
            longitudeDelta: hasPin ? 0.008 : 0.045,
          }}
          onPress={(e) => {
            const coordinate = e.nativeEvent.coordinate;
            if (!coordinate || !validPin(coordinate.latitude, coordinate.longitude)) return;
            stopSearch();
            setLat(coordinate.latitude);
            setLng(coordinate.longitude);
            setLowConfidenceWarning(false);
            const controller = new AbortController();
            searchController.current = controller;
            reverseAddress(coordinate.latitude, coordinate.longitude, controller.signal).then(label => {
              if (!label || controller.signal.aborted) return;
              if (!address.trim()) setAddress(label);
              else setSearchMessage(label);
            }).catch(() => {});
          }}
        >
          {hasPin && <Marker coordinate={{ latitude: lat, longitude: lng }} />}
        </MapView>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: SPACING.sm }}>
          <MapPin size={14} color={COLORS.textMuted} style={{ marginRight: 4 }} />
          <Text style={styles.coords}>
            {hasPin ? `${lat.toFixed(4)}, ${lng.toFixed(4)}` : translate("No pin set")} {translate("(Tap map to")} {hasPin ? translate("move pin") : translate("drop pin")})
          </Text>
        </View>
        {hasPin && <Text style={styles.coords}>{zoneError ? translate("Delivery check unavailable") : !zone ? translate("Checking delivery…")
          : !zone.in_range ? translate("Outside the delivery area. You can still save this address.")
          : zone.delivery_charge == null || zone.platform_fee_percent == null ? translate("Delivery pricing unavailable here.")
          : translate("Delivery available")}</Text>}
        {lowConfidenceWarning && (
          <View style={styles.warningBox}>
            <AlertTriangle size={16} color={COLORS.warning} />
            <Text style={styles.warningText}>{translate("This location is approximate. Tap the map to place the pin at your exact address.")}</Text>
          </View>
        )}
      </View>

      {/* Default toggle */}
      <TouchableOpacity style={styles.defaultRow} onPress={() => setIsDefault(!isDefault)}>
        <View style={[styles.checkbox, isDefault && { backgroundColor: activeColor, borderColor: activeColor }]}>
          {isDefault && <Check size={16} color={COLORS.white} />}
        </View>
        <Text style={styles.defaultLabel}>{translate("Set as default address")}</Text>
      </TouchableOpacity>

      <Animated.View style={animatedBtnStyle}>
        <TouchableOpacity
          style={[styles.saveBtn, { backgroundColor: activeColor }, saving && styles.disabled]}
          onPress={handleSave}
          disabled={saving}
          onPressIn={() => (btnScale.value = withSpring(0.96))}
          onPressOut={() => (btnScale.value = withSpring(1))}
        >
          {saving ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.saveText}>{translate("Save Address")}</Text>}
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
  mapPreview: { height: 250, width: '100%', borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.borderLight, overflow: 'hidden' },
  warningBox: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, backgroundColor: COLORS.warning + '15', padding: SPACING.sm, borderRadius: RADIUS.sm, marginTop: SPACING.sm, borderWidth: 1, borderColor: COLORS.warning + '30' },
  warningText: { ...FONTS.medium, fontSize: 12, color: '#9a6300', flex: 1 },
  suggestionsContainer: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md, marginTop: 4 },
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
