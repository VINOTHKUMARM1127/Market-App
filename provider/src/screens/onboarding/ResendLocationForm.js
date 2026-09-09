import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  ScrollView, Alert, ActivityIndicator, Linking,
} from 'react-native';
import * as Location from 'expo-location';
import supabase from '../../lib/supabase';
import AnimatedPressable from '../../components/AnimatedPressable';
import { MapPin, Check } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

/**
 * Shown only when a delivery partner is rejected with reason type
 * 'location_issue' (see PendingApprovalScreen). Recaptures a single
 * GPS fix and calls resubmit_delivery_location() — same narrow
 * self-serve pattern as ReattachDocumentsForm for documents.
 *
 * props:
 *   onSuccess() — called after a successful resubmit; parent should
 *     refresh the deliveryPartner record (kyc_status flips to 'pending').
 *   onCancel() — go back to the normal rejected-status view.
 */
export default function ResendLocationForm({ onSuccess, onCancel }) {
  const [locationCaptured, setLocationCaptured] = useState(null); // { lat, lng }
  const [capturingLocation, setCapturingLocation] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  async function captureLocation() {
    setCapturingLocation(true);
    setError(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Permission Required',
          'Location access is needed to verify your service area. Please grant location permission from your device Settings to continue.',
          [
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
            { text: 'Cancel', style: 'cancel' },
          ],
        );
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setLocationCaptured({
        lat: position.coords.latitude,
        lng: position.coords.longitude,
      });
    } catch (err) {
      Alert.alert('Location Error', 'Could not get your location. Please try again.');
    } finally {
      setCapturingLocation(false);
    }
  }

  async function handleSubmit() {
    if (!locationCaptured) {
      setError('Please capture your location before submitting.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc('resubmit_delivery_location', {
        p_lat: locationCaptured.lat,
        p_lng: locationCaptured.lng,
      });
      if (rpcError) throw rpcError;

      Alert.alert('Submitted', 'Your location was resubmitted for verification.');
      onSuccess?.();
    } catch (err) {
      Alert.alert('Submission Error', err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <Text style={styles.title}>Resend Location</Text>
        <Text style={styles.subtitle}>
          Your location was flagged as inaccurate. Tap below to recapture your current location and resubmit for review.
        </Text>
      </View>

      <Text style={styles.label}>Your Location</Text>
      <AnimatedPressable
        style={[
          styles.locationBox,
          locationCaptured && styles.locationBoxCaptured,
        ]}
        onPress={captureLocation}
        disabled={capturingLocation || submitting || !!locationCaptured}
      >
        {capturingLocation ? (
          <ActivityIndicator color={COLORS.brand} size="small" />
        ) : locationCaptured ? (
          <>
            <View style={{ marginBottom: 4 }}><MapPin color={COLORS.success} size={24} /></View>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={styles.locationTextCaptured}>Location captured </Text>
              <Check color={COLORS.success} size={16} />
            </View>
          </>
        ) : (
          <>
            <View style={styles.locationIconBox}><MapPin color={COLORS.textPrimary} size={32} /></View>
            <Text style={styles.locationText}>Tap to capture your location</Text>
            <Text style={styles.locationHint}>Make sure you are in your actual service area</Text>
          </>
        )}
      </AnimatedPressable>

      {error && (
        <Text style={styles.errorText}>{error}</Text>
      )}

      <AnimatedPressable
        style={[styles.button, submitting && styles.buttonDisabled]}
        onPress={handleSubmit}
        disabled={submitting}
      >
        {submitting ? (
          <ActivityIndicator color={COLORS.black} size="small" />
        ) : (
          <Text style={styles.buttonText}>Submit for Re-verification</Text>
        )}
      </AnimatedPressable>

      <AnimatedPressable style={styles.cancelButton} onPress={onCancel} disabled={submitting}>
        <Text style={styles.cancelText}>Back</Text>
      </AnimatedPressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.xxl, paddingBottom: 60 },
  header: { marginBottom: 32 },
  title: { ...FONTS.h1, fontSize: 24, marginBottom: 8 },
  subtitle: { ...FONTS.caption, fontSize: 14, lineHeight: 20 },
  label: {
    ...FONTS.medium,
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  locationBox: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: 'dashed',
    height: 120,
    justifyContent: 'center',
    alignItems: 'center',
  },
  locationBoxCaptured: {
    borderColor: COLORS.success,
    borderStyle: 'solid',
    backgroundColor: COLORS.success + '10',
  },
  locationIconBox: { marginBottom: 8, alignItems: 'center' },
  locationText: { ...FONTS.caption, fontSize: 13 },
  locationHint: {
    ...FONTS.caption,
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 4,
  },
  locationTextCaptured: {
    ...FONTS.semibold,
    color: COLORS.success,
    fontSize: 14,
  },
  errorText: {
    ...FONTS.medium,
    color: COLORS.danger,
    fontSize: 13,
    marginTop: SPACING.md,
    textAlign: 'center',
  },
  button: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: SPACING.xxl,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { ...FONTS.semibold, color: COLORS.black, fontSize: 15 },
  cancelButton: { paddingVertical: 14, alignItems: 'center', marginTop: SPACING.sm },
  cancelText: { ...FONTS.medium, color: COLORS.textSecondary, fontSize: 13 },
});
