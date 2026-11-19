import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ScrollView, ActivityIndicator,
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { Alert } from '../../lib/alert';
import { withTimeout } from '../../lib/fetchWithTimeout';
import ScreenStatus from '../../components/ScreenStatus';
import { fetchServiceProvider } from '../../store/slices/authSlice';
import AnimatedPressable from '../../components/AnimatedPressable';
import { Check } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function ServiceProviderOnboardingScreen({ route, navigation }) {
  const dispatch = useDispatch();
  const { profile, serviceProvider } = useSelector((state) => state.auth);
  const sectionId = route?.params?.sectionId;

  const [categories, setCategories] = useState([]);
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [name, setName] = useState(serviceProvider?.name || profile?.name || '');
  const [phone, setPhone] = useState(serviceProvider?.phone || profile?.phone || '');
  const [loading, setLoading] = useState(false);
  const [catsLoading, setCatsLoading] = useState(true);
  const [catsError, setCatsError] = useState(false);

  useEffect(() => {
    loadCategories();
  }, [sectionId]);

  async function loadCategories() {
    setCatsLoading(true);
    setCatsError(false);
    try {
      let query = supabase.from('categories').select('id, name')
        .eq('is_active', true).eq('item_type', 'service').order('sort_order');
      if (sectionId) query = query.eq('section_id', sectionId);
      const { data, error } = await withTimeout(query);
      if (error) throw error;
      setCategories(data || []);
    } catch {
      setCatsError(true);
    } finally {
      setCatsLoading(false);
    }
  }

  function toggleCategory(catId) {
    setSelectedCategories((prev) =>
      prev.includes(catId)
        ? prev.filter((id) => id !== catId)
        : [...prev, catId]
    );
  }

  async function handleSubmit() {
    if (loading) return;
    if (!name.trim()) {
      Alert.alert('Error', 'Please enter your name');
      return;
    }
    if (!phone.trim()) {
      Alert.alert('Error', 'Please enter your phone number');
      return;
    }
    if (selectedCategories.length === 0) {
      Alert.alert('Error', 'Please select at least one service category');
      return;
    }

    setLoading(true);
    try {
      const existing = await dispatch(fetchServiceProvider(profile.id)).unwrap();
      if (existing && existing.status !== 'pending') return;
      let providerId = existing?.id;
      if (!providerId) {
        const { data, error } = await withTimeout(supabase.rpc('register_as_service_provider', {
          p_name: name.trim(),
          p_phone: phone.trim(),
        }));
        if (error) throw error;
        providerId = data?.provider_id;
      }
      if (!providerId) throw new Error('Could not find your service registration. Try again.');

      const categoryLinks = selectedCategories.map((category_id) => ({ provider_id: providerId, category_id }));
      const { error: catError } = await withTimeout(supabase.from('service_provider_categories')
        .upsert(categoryLinks, { onConflict: 'provider_id,category_id', ignoreDuplicates: true }));

      if (catError) throw catError;

      await dispatch(fetchServiceProvider(profile.id)).unwrap();
    } catch (err) {
      Alert.alert('Registration could not be submitted', err.message?.replace('WORLD_CONFLICT:', '').trim());
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <Text style={styles.title}>Service Provider Setup</Text>
        {!serviceProvider && (
          <TouchableOpacity accessibilityRole="button" onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('SellerOnboarding')}>
            <Text style={[styles.subtitle, { marginTop: SPACING.sm, color: COLORS.brandDark }]}>Change business category</Text>
          </TouchableOpacity>
        )}
        <Text style={styles.subtitle}>Select the services you offer</Text>
      </View>

      <Text style={styles.label}>Your Name</Text>
      <TextInput
        style={styles.input}
        editable={!serviceProvider}
        value={name}
        onChangeText={setName}
        placeholder="Full name"
        placeholderTextColor={COLORS.textMuted}
      />

      <Text style={styles.label}>Phone Number</Text>
      <TextInput
        style={styles.input}
        editable={!serviceProvider}
        value={phone}
        onChangeText={setPhone}
        placeholder="Contact phone"
        placeholderTextColor={COLORS.textMuted}
        keyboardType="phone-pad"
      />

      <Text style={styles.label}>Service Categories</Text>
      {catsLoading ? (
        <ScreenStatus loading message="Loading service categories…" />
      ) : catsError ? (
        <ScreenStatus message="Unable to load services." onRetry={loadCategories} />
      ) : categories.length === 0 ? (
        <Text style={styles.emptyText}>No service categories available</Text>
      ) : (
        <View style={styles.catGrid}>
          {categories.map((cat) => {
            const isSelected = selectedCategories.includes(cat.id);
            return (
              <AnimatedPressable
                key={cat.id}
                style={[styles.catCard, isSelected && styles.catCardActive]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isSelected }}
                onPress={() => toggleCategory(cat.id)}
              >
                <Text style={[
                  styles.catName,
                  isSelected && styles.catNameActive,
                ]}>{cat.name}</Text>
                {isSelected && <Check color={COLORS.brand} size={20} />}
              </AnimatedPressable>
            );
          })}
        </View>
      )}

      <AnimatedPressable
        style={[styles.button, loading && styles.buttonDisabled]}
        accessibilityRole="button"
        onPress={handleSubmit}
        disabled={loading || catsLoading || catsError}
      >
        {loading ? (
          <ActivityIndicator color={COLORS.black} size="small" />
        ) : (
          <Text style={styles.buttonText}>Submit for Approval</Text>
        )}
      </AnimatedPressable>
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
  catGrid: { gap: SPACING.sm },
  catCard: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  catCardActive: {
    borderColor: COLORS.brand,
    backgroundColor: COLORS.surface,
  },
  catName: { ...FONTS.medium, fontSize: 14 },
  catNameActive: { color: COLORS.brand },
  emptyText: { ...FONTS.caption, fontSize: 14, textAlign: 'center', padding: 20 },
  button: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: SPACING.xxl,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { ...FONTS.semibold, color: COLORS.black, fontSize: 15 },
});
