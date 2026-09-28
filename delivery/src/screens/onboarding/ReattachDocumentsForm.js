import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  ScrollView, Alert, ActivityIndicator, Image,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import supabase from '../../lib/supabase';
import { uploadImage } from '../../lib/cloudflare';
import AnimatedPressable from '../../components/AnimatedPressable';
import { FileText, IdCard } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

/**
 * Shown only when a delivery partner is rejected with reason type
 * 'documents_unclear' (see PendingApprovalScreen). Only re-uploads
 * aadhar_url / license_url via resubmit_delivery_documents() — never
 * touches name, phone, or verified. Whichever document isn't re-picked
 * here is left untouched by the RPC (COALESCE on the DB side), so partial
 * fixes (e.g. only the license was the problem) are safe.
 *
 * props:
 *   onSuccess() — called after a successful resubmit; parent should
 *     refresh the deliveryPartner record (kyc_status flips to 'pending').
 *   onCancel() — go back to the normal rejected-status view.
 */
export default function ReattachDocumentsForm({ onSuccess, onCancel }) {
  const [aadharImage, setAadharImage] = useState(null);
  const [licenseImage, setLicenseImage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uploadingAadhar, setUploadingAadhar] = useState(false);
  const [uploadingLicense, setUploadingLicense] = useState(false);

  async function pickImage(setter) {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
    });
    if (!result.canceled && result.assets?.[0]) {
      setter(result.assets[0]);
    }
  }

  async function handleSubmit() {
    if (!aadharImage && !licenseImage) {
      Alert.alert('Nothing to submit', 'Please re-upload at least one document.');
      return;
    }

    setLoading(true);
    let aadharUrl = null;
    let licenseUrl = null;

    try {
      if (aadharImage) {
        setUploadingAadhar(true);
        try {
          aadharUrl = await uploadImage(aadharImage.uri, 'aadhar.jpg', 'kyc-docs');
          if (!aadharUrl) throw new Error('Received empty response');
        } catch (err) {
          throw new Error(`Aadhar upload failed: ${err.message}`);
        } finally {
          setUploadingAadhar(false);
        }
      }

      if (licenseImage) {
        setUploadingLicense(true);
        try {
          licenseUrl = await uploadImage(licenseImage.uri, 'license.jpg', 'kyc-docs');
          if (!licenseUrl) throw new Error('Received empty response');
        } catch (err) {
          throw new Error(`License upload failed: ${err.message}`);
        } finally {
          setUploadingLicense(false);
        }
      }

      const { error } = await supabase.rpc('resubmit_delivery_documents', {
        p_aadhar_url: aadharUrl,
        p_license_url: licenseUrl,
      });
      if (error) throw error;

      Alert.alert('Submitted', 'Your documents were resubmitted for verification.');
      onSuccess?.();
    } catch (err) {
      Alert.alert('Upload Error', err.message);
    } finally {
      setLoading(false);
      setUploadingAadhar(false);
      setUploadingLicense(false);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <Text style={styles.title}>Reattach Documents</Text>
        <Text style={styles.subtitle}>
          Re-upload whichever document needs fixing. You don't need to redo the other one.
        </Text>
      </View>

      <Text style={styles.label}>Aadhar Card</Text>
      <AnimatedPressable style={styles.uploadBox} onPress={() => pickImage(setAadharImage)} disabled={uploadingAadhar || loading}>
        {uploadingAadhar ? (
          <ActivityIndicator color={COLORS.brand} size="small" />
        ) : aadharImage ? (
          <Image source={{ uri: aadharImage.uri }} style={styles.previewImage} />
        ) : (
          <>
            <View style={styles.uploadIconBox}><FileText color={COLORS.textPrimary} size={32} /></View>
            <Text style={styles.uploadText}>Tap to re-upload Aadhar (optional)</Text>
          </>
        )}
      </AnimatedPressable>

      <Text style={styles.label}>Driving License</Text>
      <AnimatedPressable style={styles.uploadBox} onPress={() => pickImage(setLicenseImage)} disabled={uploadingLicense || loading}>
        {uploadingLicense ? (
          <ActivityIndicator color={COLORS.brand} size="small" />
        ) : licenseImage ? (
          <Image source={{ uri: licenseImage.uri }} style={styles.previewImage} />
        ) : (
          <>
            <View style={styles.uploadIconBox}><IdCard color={COLORS.textPrimary} size={32} /></View>
            <Text style={styles.uploadText}>Tap to re-upload License (optional)</Text>
          </>
        )}
      </AnimatedPressable>

      <AnimatedPressable
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={handleSubmit}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color={COLORS.black} size="small" />
        ) : (
          <Text style={styles.buttonText}>Submit for Re-verification</Text>
        )}
      </AnimatedPressable>

      <AnimatedPressable style={styles.cancelButton} onPress={onCancel} disabled={loading}>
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
  uploadBox: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: 'dashed',
    height: 120,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  uploadIconBox: { marginBottom: 8, alignItems: 'center' },
  uploadText: { ...FONTS.caption, fontSize: 13, textAlign: 'center', paddingHorizontal: 8 },
  previewImage: { width: '100%', height: '100%', resizeMode: 'cover' },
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
