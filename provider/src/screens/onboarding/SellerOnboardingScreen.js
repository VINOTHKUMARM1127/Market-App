import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, StyleSheet,
  ScrollView, ActivityIndicator, Platform,
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { Alert } from '../../lib/alert';
import { withTimeout } from '../../lib/fetchWithTimeout';
import ScreenStatus from '../../components/ScreenStatus';
import LocationField from '../../components/LocationField';
import { fetchStore } from '../../store/slices/authSlice';
import AnimatedPressable from '../../components/AnimatedPressable';
import { Package, ChevronRight } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function SellerOnboardingScreen({ navigation }) {
  const dispatch = useDispatch();
  const { profile } = useSelector((state) => state.auth);

  const [sections, setSections] = useState([]);
  const [selectedSection, setSelectedSection] = useState(null);
  const [shopName, setShopName] = useState('');
  const [address, setAddress] = useState('');
  const [location, setLocation] = useState(null);
  const [sectionsError, setSectionsError] = useState(false);
  const [phone, setPhone] = useState(profile?.phone || '');
  const [loading, setLoading] = useState(false);
  const [sectionsLoading, setSectionsLoading] = useState(true);

  useEffect(() => {
    loadSections();
  }, []);

  async function loadSections() {
    setSectionsLoading(true);
    setSectionsError(false);
    try {
      const { data, error } = await withTimeout(supabase.from('sections')
        .select('id, name, icon').eq('is_active', true).order('sort_order'));
      if (error) throw error;
      setSections(data || []);
    } catch {
      setSectionsError(true);
    } finally {
      setSectionsLoading(false);
    }
  }

  async function handleSubmit() {
    if (loading) return;
    if (!selectedSection) {
      Alert.alert('Error', 'Please select a category');
      return;
    }

    // If "Services" section, navigate to service provider onboarding
    const section = sections.find((s) => s.id === selectedSection);
    if (section?.name?.toLowerCase() === 'services') {
      navigation.navigate('ServiceProviderOnboarding', { sectionId: selectedSection });
      return;
    }

    if (!shopName.trim()) {
      Alert.alert('Error', 'Please enter your shop name');
      return;
    }

    if (Platform.OS === 'web' && (!address.trim() || !phone.trim() || !location)) {
      Alert.alert('Required business details', 'Enter your shop address and contact phone, then select the pickup location.');
      return;
    }

    setLoading(true);
    try {
      const { error } = await withTimeout(supabase.rpc('register_as_store', {
        p_name: shopName.trim(),
        p_section_id: selectedSection,
        p_address: address.trim() || null,
        p_owner_phone: phone.trim() || null,
        p_owner_email: profile?.email || null,
        p_lat: location?.latitude ?? null,
        p_lng: location?.longitude ?? null,
      }));
      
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

      // Refresh store data in auth slice
      await dispatch(fetchStore(profile.id)).unwrap();
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <Text style={styles.title}>Set Up Your Business</Text>
        <Text style={styles.subtitle}>Choose a category and enter your shop details</Text>
      </View>

      <Text style={styles.label}>Select Category</Text>
      {sectionsLoading ? (
        <ScreenStatus loading message="Loading business categories…" />
      ) : sectionsError ? (
        <ScreenStatus message="Unable to load business categories." onRetry={loadSections} />
      ) : !sections.length ? (
        <Text style={styles.subtitle}>No business categories are available.</Text>
      ) : (
        <View style={styles.sectionGrid}>
          {sections.map((s) => (
            <AnimatedPressable
              key={s.id}
              style={[
                styles.sectionCard,
                selectedSection === s.id && styles.sectionCardActive,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: selectedSection === s.id }}
              onPress={() => setSelectedSection(s.id)}
            >
              <View style={{ marginBottom: 8 }}><Package color={selectedSection === s.id ? COLORS.brandDark : COLORS.textPrimary} size={24} /></View>
              <Text style={[
                styles.sectionName,
                selectedSection === s.id && styles.sectionNameActive,
              ]}>{s.name}</Text>
            </AnimatedPressable>
          ))}
        </View>
      )}

      {selectedSection && (() => {
        const section = sections.find((s) => s.id === selectedSection);
        if (section?.name?.toLowerCase() === 'services') {
          return (
            <>
              <AnimatedPressable
                style={[styles.button, { flexDirection: 'row', justifyContent: 'center' }]}
                accessibilityRole="button" onPress={handleSubmit}
              >
                <Text style={styles.buttonText}>Continue as Service Provider </Text>
                <ChevronRight color={COLORS.black} size={18} />
              </AnimatedPressable>
              <AnimatedPressable
                style={styles.signOutButton}
                onPress={() => supabase.auth.signOut()}
              >
                <Text style={styles.signOutText}>Not a Seller? Sign Out</Text>
              </AnimatedPressable>
            </>
          );
        }
        return (
          <>
            <Text style={styles.label}>Shop Name</Text>
            <TextInput
              style={styles.input}
              value={shopName}
              onChangeText={setShopName}
              placeholder="Your shop name"
              placeholderTextColor={COLORS.textMuted}
            />

            <Text style={styles.label}>Address</Text>
            <TextInput
              style={styles.input}
              value={address}
              onChangeText={setAddress}
              placeholder="Shop address"
              placeholderTextColor={COLORS.textMuted}
              multiline
            />

            <Text style={styles.label}>Pickup Location</Text>
            <LocationField value={location} onChange={setLocation} title="Select your shop pickup location" />

            <Text style={styles.label}>Phone Number</Text>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="Contact phone"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="phone-pad"
            />

            <AnimatedPressable
              style={[styles.button, loading && styles.buttonDisabled]}
              accessibilityRole="button" onPress={handleSubmit}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color={COLORS.black} size="small" />
              ) : (
                <Text style={styles.buttonText}>Submit for Approval</Text>
              )}
            </AnimatedPressable>

            <AnimatedPressable
              style={styles.signOutButton}
              onPress={() => supabase.auth.signOut()}
            >
              <Text style={styles.signOutText}>Not a Seller? Sign Out</Text>
            </AnimatedPressable>
          </>
        );
      })()}
      
      {!selectedSection && (
        <AnimatedPressable
          style={[styles.signOutButton, { marginTop: 40 }]}
          onPress={() => supabase.auth.signOut()}
        >
          <Text style={styles.signOutText}>Not a Seller? Sign Out</Text>
        </AnimatedPressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { width: '100%', maxWidth: 780, alignSelf: 'center', padding: SPACING.xxl, paddingBottom: 60 },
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
  sectionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  sectionCard: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    width: '47%',
    alignItems: 'center',
  },
  sectionCardActive: {
    borderColor: COLORS.brand,
    backgroundColor: COLORS.surface,
  },
  sectionIcon: { fontSize: 28, marginBottom: 8 },
  sectionName: { ...FONTS.medium, fontSize: 13, textAlign: 'center' },
  sectionNameActive: { color: COLORS.brand },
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
  button: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: SPACING.xxl,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { ...FONTS.semibold, color: COLORS.black, fontSize: 15 },
  signOutButton: {
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: SPACING.md,
  },
  signOutText: {
    ...FONTS.medium,
    color: COLORS.danger,
    fontSize: 14,
  },
});
