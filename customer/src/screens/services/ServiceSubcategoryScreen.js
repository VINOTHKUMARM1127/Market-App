import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, Wrench } from 'lucide-react-native';
import supabase from '../../lib/supabase';
import GradientScreen from '../../components/GradientScreen';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

/**
 * ServiceSubcategoryScreen:
 * Displays L3 service subcategories under the selected L2 service category (e.g., Electrician, Plumber under Repair).
 * Selecting an L3 subcategory opens the ServiceRequest form for that specific service.
 */
export default function ServiceSubcategoryScreen({ route, navigation }) {
  const { category, categoryId = category?.id, title = category?.name } = route.params || {};
  const [sectionName, setSectionName] = useState(title);
  const [attempt, setAttempt] = useState(0);
  const [subcategories, setSubcategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const insets = useSafeAreaInsets();
  const { isDesktop, isTablet, isWeb, width, actualContainerWidth } = useResponsiveLayout();

  const maxW = 1200;
  const pad = isDesktop ? SPACING.xxl : SPACING.lg;
  const innerW = Math.min(actualContainerWidth || width || 360, maxW) - pad * 2;
  const numColumns = isDesktop ? 3 : isTablet ? 2 : 1;
  const cardW = numColumns > 1 ? Math.floor((innerW - SPACING.lg * (numColumns - 1)) / numColumns) : '100%';

  useEffect(() => {
    let alive = true;
    setError(null);
    setLoading(true);
    setSubcategories([]);
    setSectionName(title);
    async function fetchSubcategories() {
      if (!categoryId) {
        setLoading(false);
        return;
      }
      try {
        const [children, parent] = await Promise.all([supabase
          .from('categories')
          .select('id, name, description, image_url, sort_order, item_type')
          .eq('parent_id', categoryId)
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
          title ? null : supabase.from('categories').select('name').eq('id', categoryId).eq('is_active', true).maybeSingle(),
        ]);
        const { data, error: err } = children;

        if (!alive) return;
        if (err) throw err;
        setSectionName(title || parent?.data?.name);
        setSubcategories(data || []);
      } catch (err) {
        console.error('Error fetching service subcategories:', err);
        if (alive) setError('Failed to load services. Please try again.');
      } finally {
        if (alive) setLoading(false);
      }
    }
    fetchSubcategories();
    return () => { alive = false; };
  }, [categoryId, title, attempt]);

  const handleSelectService = (sub) => {
    navigation.navigate('ServiceRequest', { serviceId: sub.id });
  };

  return (
    <GradientScreen services>
      <View style={[styles.container, { paddingTop: insets.top > 0 ? 8 : 16 }]}>
        <View style={[styles.headerContainer, { paddingHorizontal: pad, maxWidth: maxW, alignSelf: 'center', width: '100%' }]}>
          <Text style={styles.parentTitle}>{sectionName || 'Services'}</Text>
          <Text style={styles.subtitle}>Select a specialized service to request a technician or booking</Text>
        </View>

        {error && <TouchableOpacity onPress={() => setAttempt((value) => value + 1)} accessibilityRole="button">
          <Text accessibilityRole="alert" style={[styles.error, { paddingHorizontal: pad }]}>{error} Tap to retry.</Text>
        </TouchableOpacity>}

        <FlatList
          data={subcategories}
          key={`grid-svc-sub-${numColumns}`}
          numColumns={numColumns}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            paddingHorizontal: pad,
            paddingBottom: insets.bottom + 40,
            maxWidth: maxW,
            width: '100%',
            alignSelf: 'center',
          }}
          columnWrapperStyle={numColumns > 1 ? { gap: SPACING.lg } : undefined}
          ListEmptyComponent={loading ? (
            <SkeletonRegion label="Loading service specialists">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: SPACING.lg }}>
                <SkeletonRows count={Math.max(3, numColumns * 2)} renderRow={() => (
                  <View style={[styles.card, { width: cardW, marginBottom: SPACING.md }]}>
                    <SkeletonBlock style={styles.cardIconBox} />
                    <View style={styles.cardContent}>
                      <SkeletonLine width="62%" height={11} />
                      <SkeletonLine width="91%" height={8} lineHeight={16} style={{ marginTop: 2 }} />
                    </View>
                    <SkeletonBlock width={18} height={18} style={styles.arrowBox} />
                  </View>
                )} />
              </View>
            </SkeletonRegion>
          ) : error ? null : (
            <View style={styles.emptyContainer}>
              <Wrench size={40} color={COLORS.textSecondary} />
              <Text style={styles.emptyText}>No service specialists listed under this category yet.</Text>
            </View>
          )}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[
                styles.card,
                { width: cardW, marginBottom: SPACING.md },
              ]}
              activeOpacity={0.8}
              accessibilityRole="button"
              onPress={() => handleSelectService(item)}
            >
              <View style={styles.cardIconBox}>
                <Wrench size={22} color={COLORS.service} />
              </View>
              <View style={styles.cardContent}>
                <Text style={styles.serviceName}>{item.name}</Text>
                {item.description ? (
                  <Text style={styles.serviceDesc} numberOfLines={2}>
                    {item.description}
                  </Text>
                ) : (
                  <Text style={styles.serviceDesc}>Doorstep inspection & professional service</Text>
                )}
              </View>
              <View style={styles.arrowBox}>
                <ChevronRight size={18} color={COLORS.textSecondary} />
              </View>
            </TouchableOpacity>
          )}
        />
      </View>
    </GradientScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerContainer: {
    marginBottom: SPACING.lg,
  },
  parentTitle: {
    ...FONTS.h2,
    color: COLORS.textPrimary,
  },
  subtitle: {
    ...FONTS.caption,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardIconBox: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.service + '18',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.md,
  },
  cardContent: {
    flex: 1,
  },
  serviceName: {
    ...FONTS.bodyBold,
    color: COLORS.textPrimary,
    fontSize: 15,
  },
  serviceDesc: {
    ...FONTS.caption,
    color: COLORS.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  arrowBox: {
    marginLeft: SPACING.sm,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 12,
  },
  emptyText: {
    ...FONTS.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  error: {
    color: COLORS.error,
    marginBottom: SPACING.md,
  },
});
