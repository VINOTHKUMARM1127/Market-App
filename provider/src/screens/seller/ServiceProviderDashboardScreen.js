import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { fetchServiceProvider } from '../../store/slices/authSlice';
import supabase from '../../lib/supabase';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function ServiceProviderDashboardScreen() {
  const dispatch = useDispatch();
  const { profile, serviceProvider } = useSelector((state) => state.auth);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (serviceProvider?.id) {
      loadCategories();
    }
  }, [serviceProvider?.id]);

  async function loadCategories() {
    setLoading(true);
    // Post-migration-024: service_provider_categories.category_id now
    // references `categories`, not the dropped `service_categories` table.
    const { data } = await supabase
      .from('service_provider_categories')
      .select('category:categories(name)')
      .eq('provider_id', serviceProvider.id);
    
    setCategories(data?.map(d => d.category.name) || []);
    setLoading(false);
  }

  function refresh() {
    if (profile?.id) {
      dispatch(fetchServiceProvider(profile.id));
      if (serviceProvider?.id) {
        loadCategories();
      }
    }
  }

  return (
    <ScrollView 
      style={styles.container} 
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={COLORS.brand} />}
    >
      <Text style={styles.greeting}>Welcome back</Text>
      <Text style={styles.name}>{serviceProvider?.name || 'Service Provider'}</Text>

      <View style={styles.statusCard}>
        <View style={styles.statusHeader}>
          <Text style={styles.statusTitle}>Account Status</Text>
          <View style={[styles.badge, { backgroundColor: COLORS.success + '20', borderColor: COLORS.success }]}>
            <Text style={[styles.badgeText, { color: COLORS.success }]}>
              {serviceProvider?.status.toUpperCase() || 'APPROVED'}
            </Text>
          </View>
        </View>
        <Text style={styles.statusDesc}>
          Your account is active and visible to customers looking for services.
        </Text>
      </View>

      <Text style={styles.sectionTitle}>Your Services</Text>
      <View style={styles.categoriesCard}>
        {categories.length > 0 ? (
          <View style={styles.tagsContainer}>
            {categories.map((cat, idx) => (
              <View key={idx} style={styles.tag}>
                <Text style={styles.tagText}>{cat}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.emptyText}>No services registered</Text>
        )}
      </View>
      
      <View style={styles.infoBox}>
        <Text style={styles.infoText}>
          Job management and scheduling features are coming soon! Currently, customers will contact you directly based on the services you offer.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.xxl },
  greeting: { ...FONTS.caption, fontSize: 14 },
  name: { ...FONTS.h1, fontSize: 24, marginBottom: 32 },
  statusCard: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.xl,
  },
  statusHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.sm },
  statusTitle: { ...FONTS.semibold, fontSize: 16 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADIUS.sm, borderWidth: 1 },
  badgeText: { ...FONTS.bold, fontSize: 10 },
  statusDesc: { ...FONTS.regular, color: COLORS.textSecondary, lineHeight: 20 },
  sectionTitle: { ...FONTS.h3, marginBottom: SPACING.md },
  categoriesCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.xl,
  },
  tagsContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  tag: {
    backgroundColor: COLORS.surfaceLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tagText: { ...FONTS.medium, fontSize: 13, color: COLORS.textPrimary },
  emptyText: { ...FONTS.caption, fontStyle: 'italic' },
  infoBox: {
    backgroundColor: COLORS.brand + '15',
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.brand + '50',
  },
  infoText: { ...FONTS.regular, color: COLORS.brandDark, lineHeight: 20 },
});
