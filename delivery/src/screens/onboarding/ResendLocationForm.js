import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  ScrollView, Alert, ActivityIndicator,
} from 'react-native';
import supabase from '../../lib/supabase';
import LocationField from '../../components/LocationField';
import AnimatedPressable from '../../components/AnimatedPressable';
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
  const [locationCaptured, setLocationCaptured] = useState(null); // { latitude, longitude }
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit() {
    if (!locationCaptured) {
      setError('Please select and confirm your location before submitting.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc('resubmit_delivery_location', {
        p_lat: locationCaptured.latitude,
        p_lng: locationCaptured.longitude,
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
          Your location was flagged as inaccurate. Tap below to select and confirm your current location and resubmit for review.
        </Text>
      </View>

      <Text style={styles.label}>Your Location</Text>
      
      <LocationField 
        value={locationCaptured}
        onChange={(loc) => {
          setLocationCaptured(loc);
          setError('');
        }}
      />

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
  cancelButton: { paddingVertical: 14, alignItems: 'center', marginTop: SPACING.sm },
  cancelText: { ...FONTS.medium, color: COLORS.textSecondary, fontSize: 13 },
});
