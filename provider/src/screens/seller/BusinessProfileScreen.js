import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { Alert } from '../../lib/alert';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { fetchStore } from '../../store/slices/authSlice';
import { ArrowLeft } from '../../constants/icons';
import AnimatedPressable from '../../components/AnimatedPressable';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import LocationField from '../../components/LocationField';

export default function BusinessProfileScreen({ navigation }) {
  const dispatch = useDispatch();
  const { store } = useSelector((state) => state.auth);

  const [name, setName] = useState(store?.name || '');
  const [address, setAddress] = useState(store?.address || '');
  const [phone, setPhone] = useState(store?.owner_phone || '');
  const [email, setEmail] = useState(store?.owner_email || '');
  const [location, setLocation] = useState(store?.lat != null && store?.lng != null ? { latitude: Number(store.lat), longitude: Number(store.lng) } : null);
  const [loading, setLoading] = useState(false);

  async function handleSave() {
    if (!store?.id || loading) return;
    if (!name.trim()) {
      Alert.alert('Error', 'Shop name is required');
      return;
    }
    if (!location) {
      Alert.alert('Error', 'Please select a location on the map');
      return;
    }

    setLoading(true);
    try {
      const { error } = await withTimeout(supabase.rpc('update_store_profile', {
        p_store_id: store.id,
        p_name: name.trim(),
        p_address: address.trim() || null,
        p_owner_phone: phone.trim() || null,
        p_owner_email: email.trim() || null,
        p_lat: location.latitude,
        p_lng: location.longitude,
      }));

      if (error) throw error;

      await dispatch(fetchStore(store.owner_id)).unwrap();
      Alert.alert('Success', 'Business profile updated successfully');
      navigation.getState().index > 0 ? navigation.goBack() : navigation.navigate('Profile');
    } catch (err) {
      Alert.alert('Update Failed', err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back to profile" onPress={() => navigation.getState().index > 0 ? navigation.goBack() : navigation.navigate('Profile')} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={24} />
        </TouchableOpacity>
        <Text style={styles.title}>Business Profile</Text>
      </View>

      <View style={styles.form}>
        <Text style={styles.label}>Shop Name</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="Your shop name"
          placeholderTextColor={COLORS.textMuted}
        />

        <Text style={styles.label}>Address</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={address}
          onChangeText={setAddress}
          placeholder="Shop address"
          placeholderTextColor={COLORS.textMuted}
          multiline
          numberOfLines={3}
        />

        <Text style={styles.label}>Location</Text>
        <LocationField 
          value={location}
          onChange={(loc) => {
            setLocation(loc);
            if (loc.address && !address.trim()) {
              setAddress(loc.address);
            }
          }}
        />

        <Text style={styles.label}>Business Phone</Text>
        <TextInput
          style={styles.input}
          value={phone}
          onChangeText={setPhone}
          placeholder="Contact phone"
          placeholderTextColor={COLORS.textMuted}
          keyboardType="phone-pad"
        />

        <Text style={styles.label}>Business Email (Optional)</Text>
        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          placeholder="Contact email"
          placeholderTextColor={COLORS.textMuted}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        
        <View style={styles.infoBox}>
          <Text style={styles.infoText}>
            Note: Store status, section, and fulfillment mode can only be changed by an administrator.
          </Text>
        </View>

        <AnimatedPressable
          style={[styles.button, loading && styles.buttonDisabled]}
          accessibilityRole="button"
          onPress={handleSave}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color={COLORS.black} size="small" />
          ) : (
            <Text style={styles.buttonText}>Save Changes</Text>
          )}
        </AnimatedPressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.lg, paddingBottom: 60 },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  backButton: { marginRight: SPACING.md, padding: SPACING.xs },
  backButtonText: { fontSize: 24, color: COLORS.textPrimary },
  title: { ...FONTS.h1, fontSize: 24 },
  form: { gap: SPACING.md },
  label: { ...FONTS.medium, color: COLORS.textSecondary, fontSize: 13, marginBottom: -SPACING.sm, marginTop: SPACING.sm },
  input: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 14,
    color: COLORS.textPrimary,
    fontSize: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  textArea: { height: 100, textAlignVertical: 'top' },
  buttonText: { ...FONTS.semibold, color: COLORS.black, fontSize: 15 },
  infoBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginTop: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  infoText: { ...FONTS.caption, color: COLORS.textMuted, lineHeight: 18 },
  button: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: SPACING.xl,
  },
  buttonDisabled: { opacity: 0.6 },
});
