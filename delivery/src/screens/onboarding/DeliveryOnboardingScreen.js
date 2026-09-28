import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ScrollView, Alert, ActivityIndicator, Image,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { fetchDeliveryPartner } from '../../store/slices/authSlice';
import { uploadImage } from '../../lib/cloudflare';
import LocationField from '../../components/LocationField';
import AnimatedPressable from '../../components/AnimatedPressable';
import { FileText, IdCard } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function DeliveryOnboardingScreen() {
  const dispatch = useDispatch();
  const { profile } = useSelector((state) => state.auth);

  const [name, setName] = useState(profile?.name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [aadharImage, setAadharImage] = useState(null);
  const [licenseImage, setLicenseImage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uploadingAadhar, setUploadingAadhar] = useState(false);
  const [uploadingLicense, setUploadingLicense] = useState(false);
  const [locationCaptured, setLocationCaptured] = useState(null); // { latitude, longitude }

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
    if (!name.trim()) {
      Alert.alert('Error', 'Please enter your name');
      return;
    }
    if (!phone.trim()) {
      Alert.alert('Error', 'Please enter your phone number');
      return;
    }
    if (!aadharImage) {
      Alert.alert('Error', 'Aadhar Card photo is required');
      return;
    }
    if (!licenseImage) {
      Alert.alert('Error', 'Driving License photo is required');
      return;
    }
    if (!locationCaptured) {
      Alert.alert('Error', 'Please select and confirm a location');
      return;
    }

    setLoading(true);
    let aadharUrl = null;
    let licenseUrl = null;

    try {
      // Upload Aadhar
      setUploadingAadhar(true);
      try {
        aadharUrl = await uploadImage(aadharImage.uri, 'aadhar.jpg', 'kyc-docs');
        if (!aadharUrl) throw new Error('Received empty response');
      } catch (uploadErr) {
        throw new Error(`Aadhar upload failed: ${uploadErr.message}`);
      } finally {
        setUploadingAadhar(false);
      }

      // Upload License
      setUploadingLicense(true);
      try {
        licenseUrl = await uploadImage(licenseImage.uri, 'license.jpg', 'kyc-docs');
        if (!licenseUrl) throw new Error('Received empty response');
      } catch (uploadErr) {
        throw new Error(`License upload failed: ${uploadErr.message}`);
      } finally {
        setUploadingLicense(false);
      }

      const { error } = await supabase.rpc('register_as_delivery_partner', {
        p_name: name.trim(),
        p_phone: phone.trim(),
        p_aadhar_url: aadharUrl,
        p_license_url: licenseUrl,
        p_lat: locationCaptured.latitude,
        p_lng: locationCaptured.longitude,
      });

      if (error) {
        if (error.message && error.message.includes('WORLD_CONFLICT:')) {
          const msg = error.message.replace('WORLD_CONFLICT:', '').trim();
          Alert.alert('Account Conflict', msg, [
            { text: 'Sign Out', onPress: () => supabase.auth.signOut(), style: 'destructive' },
            { text: 'Cancel', style: 'cancel' }
          ]);
          return;
        }
        throw error;
      }

      dispatch(fetchDeliveryPartner(profile.id));
      Alert.alert('Success', 'Your profile has been submitted for verification!');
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
        <Text style={styles.title}>Delivery Partner Setup</Text>
        <Text style={styles.subtitle}>Enter your details and upload documents</Text>
      </View>

      <Text style={styles.label}>Full Name</Text>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder="Your full name"
        placeholderTextColor={COLORS.textMuted}
      />

      <Text style={styles.label}>Phone Number</Text>
      <TextInput
        style={styles.input}
        value={phone}
        onChangeText={setPhone}
        placeholder="Mobile number"
        placeholderTextColor={COLORS.textMuted}
        keyboardType="phone-pad"
      />

      <Text style={styles.label}>Aadhar Card</Text>
      <AnimatedPressable
        style={styles.uploadBox}
        onPress={() => pickImage(setAadharImage)}
        disabled={uploadingAadhar || loading}
      >
        {uploadingAadhar ? (
          <ActivityIndicator color={COLORS.brand} size="small" />
        ) : aadharImage ? (
          <Image source={{ uri: aadharImage.uri }} style={styles.previewImage} />
        ) : (
          <>
            <View style={styles.uploadIconBox}><FileText color={COLORS.textPrimary} size={32} /></View>
            <Text style={styles.uploadText}>Tap to upload Aadhar</Text>
          </>
        )}
      </AnimatedPressable>

      <Text style={styles.label}>Driving License</Text>
      <AnimatedPressable
        style={styles.uploadBox}
        onPress={() => pickImage(setLicenseImage)}
        disabled={uploadingLicense || loading}
      >
        {uploadingLicense ? (
          <ActivityIndicator color={COLORS.brand} size="small" />
        ) : licenseImage ? (
          <Image source={{ uri: licenseImage.uri }} style={styles.previewImage} />
        ) : (
          <>
            <View style={styles.uploadIconBox}><IdCard color={COLORS.textPrimary} size={32} /></View>
            <Text style={styles.uploadText}>Tap to upload License</Text>
          </>
        )}
      </AnimatedPressable>

      {/* Location capture — required for admin approval check */}
      <Text style={styles.label}>Location Verification</Text>
      
      <LocationField 
        value={locationCaptured}
        onChange={setLocationCaptured}
      />

      <AnimatedPressable
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={handleSubmit}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color={COLORS.black} size="small" />
        ) : (
          <Text style={styles.buttonText}>Submit for Verification</Text>
        )}
      </AnimatedPressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.xxl, paddingBottom: 60 },
  header: { marginBottom: 32 },
  title: { ...FONTS.h1, fontSize: 24, marginBottom: 8 },
  subtitle: { ...FONTS.caption, fontSize: 14 },
  label: {
    ...FONTS.medium,
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
  },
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
  uploadText: { ...FONTS.caption, fontSize: 13 },
  previewImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  button: {
    backgroundColor: COLORS.brand,
    paddingVertical: 16,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    marginTop: SPACING.xl,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: { ...FONTS.semibold, color: COLORS.black, fontSize: 15 },
});
