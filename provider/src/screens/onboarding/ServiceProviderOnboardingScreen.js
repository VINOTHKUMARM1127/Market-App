import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ScrollView, Alert, ActivityIndicator,
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { fetchServiceProvider } from '../../store/slices/authSlice';
import AnimatedPressable from '../../components/AnimatedPressable';
import { Check } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function ServiceProviderOnboardingScreen({ route }) {
  const dispatch = useDispatch();
  const { profile } = useSelector((state) => state.auth);
  const sectionId = route?.params?.sectionId;

  const [categories, setCategories] = useState([]);
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [name, setName] = useState(profile?.name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [loading, setLoading] = useState(false);
  const [catsLoading, setCatsLoading] = useState(true);

  useEffect(() => {
    loadCategories();
  }, []);

  async function loadCategories() {
    // Post-migration-024: `service_categories` was merged into `categories`.
    // Rows in `categories` scoped to the Services section ARE the service
    // categories now, so this reads from `categories` directly.
    let query = supabase
      .from('categories')
      .select('*')
      .eq('is_active', true)
      .eq('item_type', 'service')
      .order('sort_order');

    if (sectionId) {
      query = query.eq('section_id', sectionId);
    }

    const { data } = await query;
    setCategories(data || []);
    setCatsLoading(false);
  }

  function toggleCategory(catId) {
    setSelectedCategories((prev) =>
      prev.includes(catId)
        ? prev.filter((id) => id !== catId)
        : [...prev, catId]
    );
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
    if (selectedCategories.length === 0) {
      Alert.alert('Error', 'Please select at least one service category');
      return;
    }

    setLoading(true);
    try {
      const { data, error: providerError } = await supabase.rpc('register_as_service_provider', {
        p_name: name.trim(),
        p_phone: phone.trim()
      });

      if (providerError) {
        if (providerError.message && providerError.message.includes('WORLD_CONFLICT:')) {
          const msg = providerError.message.replace('WORLD_CONFLICT:', '').trim();
          Alert.alert('Account Conflict', msg, [
            { text: 'Sign Out', onPress: () => supabase.auth.signOut(), style: 'destructive' },
            { text: 'Cancel', style: 'cancel' }
          ]);
          return;
        }
        throw providerError;
      }

      // Insert category links
      const categoryLinks = selectedCategories.map((catId) => ({
        provider_id: data.provider_id,
        category_id: catId,
      }));
      const { error: catError } = await supabase
        .from('service_provider_categories')
        .insert(categoryLinks);

      if (catError) throw catError;

      dispatch(fetchServiceProvider(profile.id));
      Alert.alert('Success', 'Your service registration has been submitted for approval!');
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <View style={styles.header}>
        <Text style={styles.title}>Service Provider Setup</Text>
        <Text style={styles.subtitle}>Select the services you offer</Text>
      </View>

      <Text style={styles.label}>Your Name</Text>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder="Full name"
        placeholderTextColor={COLORS.textMuted}
      />

      <Text style={styles.label}>Phone Number</Text>
      <TextInput
        style={styles.input}
        value={phone}
        onChangeText={setPhone}
        placeholder="Contact phone"
        placeholderTextColor={COLORS.textMuted}
        keyboardType="phone-pad"
      />

      <Text style={styles.label}>Service Categories</Text>
      {catsLoading ? (
        <ActivityIndicator color={COLORS.brand} />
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
        onPress={handleSubmit}
        disabled={loading}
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
