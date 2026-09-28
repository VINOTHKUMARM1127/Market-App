import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Platform, TextInput } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { fetchDeliveryPartner } from '../../store/slices/authSlice';
import { ArrowLeft, Save } from '../../constants/icons';
import AnimatedPressable from '../../components/AnimatedPressable';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function DeliveryPreferencesScreen({ navigation }) {
  const dispatch = useDispatch();
  const { deliveryPartner, profile } = useSelector((state) => state.auth);
  
  const [radius, setRadius] = useState(deliveryPartner?.search_radius_km || 10);
  const [maxRadius, setMaxRadius] = useState(25); // Default fallback
  const [loading, setLoading] = useState(false);
  const [fetchingSettings, setFetchingSettings] = useState(true);

  useEffect(() => {
    async function loadSettings() {
      try {
        const { data, error } = await supabase
          .from('app_settings')
          .select('value')
          .eq('key', 'max_delivery_radius_km')
          .single();
        if (!error && data?.value) {
          setMaxRadius(Number(data.value));
        }
      } catch (err) {
        console.error('Failed to fetch max radius setting', err);
      } finally {
        setFetchingSettings(false);
      }
    }
    loadSettings();
  }, []);

  async function handleSave() {
    const numericRadius = Number(radius);
    if (radius === '' || !Number.isFinite(numericRadius) || numericRadius <= 0) {
      Alert.alert('Invalid Radius', 'Please enter a valid delivery radius greater than 0.');
      return;
    }
    if (numericRadius > maxRadius) {
      Alert.alert('Invalid Radius', `Delivery radius cannot exceed ${maxRadius} km.`);
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.rpc('update_delivery_search_radius', {
        p_radius_km: numericRadius
      });
      if (error) throw error;
      
      dispatch(fetchDeliveryPartner(profile.id));
      Alert.alert('Success', 'Delivery preferences saved successfully');
      navigation.goBack();
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to save preferences');
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={24} />
        </TouchableOpacity>
        <Text style={styles.title}>Delivery Preferences</Text>
      </View>

      <View style={styles.content}>
        <View style={styles.card}>
          <Text style={styles.label}>Search Radius</Text>
          <Text style={styles.description}>
            Receive orders within this distance from your current location or pickup point.
          </Text>

          <View style={styles.sliderContainer}>
            <Text style={styles.radiusValue}>{radius} km</Text>
            
            <View style={styles.presets}>
              {[5, 10, 15, 20, 25].filter(r => r <= maxRadius).map(r => (
                <TouchableOpacity
                  key={r}
                  style={[styles.presetBtn, radius === r && styles.presetBtnActive]}
                  onPress={() => setRadius(r)}
                >
                  <Text style={[styles.presetText, radius === r && styles.presetTextActive]}>
                    {r}km
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.customInputContainer}>
              <Text style={styles.customLabel}>Or set custom radius (km):</Text>
              <TextInput
                style={styles.textInput}
                keyboardType="numeric"
                value={radius.toString()}
                onChangeText={(text) => {
                  if (text === '') {
                    setRadius(''); // Allow empty while typing
                    return;
                  }
                  const num = parseInt(text, 10);
                  if (!isNaN(num)) {
                    if (num > maxRadius) setRadius(maxRadius);
                    else setRadius(num);
                  }
                }}
                maxLength={3}
              />
            </View>
          </View>
        </View>

        <AnimatedPressable
          style={[styles.button, (loading || fetchingSettings) && styles.buttonDisabled]}
          onPress={handleSave}
          disabled={loading || fetchingSettings}
        >
          {loading ? (
            <ActivityIndicator color={COLORS.black} size="small" />
          ) : (
            <>
              <Save color={COLORS.black} size={20} style={{ marginRight: 8 }} />
              <Text style={styles.buttonText}>Save Preferences</Text>
            </>
          )}
        </AnimatedPressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center',
    padding: SPACING.lg,
    paddingTop: SPACING.xl,
    backgroundColor: COLORS.surface,
    ...Platform.OS !== 'web' ? { elevation: 2 } : { boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }
  },
  backButton: { marginRight: SPACING.md, padding: SPACING.xs },
  title: { ...FONTS.h1, fontSize: 20 },
  content: { padding: SPACING.lg },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.xl,
  },
  label: { ...FONTS.h3, marginBottom: SPACING.xs },
  description: { ...FONTS.regular, color: COLORS.textSecondary, marginBottom: SPACING.lg, lineHeight: 20 },
  sliderContainer: { alignItems: 'center' },
  radiusValue: { ...FONTS.bold, fontSize: 32, color: COLORS.brand, marginBottom: SPACING.md },
  presets: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: SPACING.sm, marginBottom: SPACING.lg },
  presetBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceLight,
  },
  presetBtnActive: {
    borderColor: COLORS.brand,
    backgroundColor: COLORS.brand + '20',
  },
  presetText: { ...FONTS.medium, color: COLORS.textSecondary },
  presetTextActive: { color: COLORS.brand, fontWeight: '700' },
  customInputContainer: { width: '100%', alignItems: 'stretch', marginTop: SPACING.sm },
  customLabel: { ...FONTS.caption, marginBottom: SPACING.sm, alignSelf: 'center' },
  textInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    ...FONTS.medium,
    color: COLORS.textPrimary,
    textAlign: 'center',
    fontSize: 18,
  },
  button: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { ...FONTS.semibold, color: COLORS.black, fontSize: 16 },
});
