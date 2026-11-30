import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveSectionId } from '../../store/slices/themeSlice';
import ServiceTile, { ServiceTileSkeleton } from '../../components/ServiceTile';
import { SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import GradientScreen from '../../components/GradientScreen';
import { COLORS, SPACING, FONTS } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

/**
 * Rule 4.5: image tiles from categories.image_url (Services section).
 *
 * Post-migration-024: `service_categories` was merged into `categories`,
 * so this now reads `categories` filtered to the active (Services) section —
 * without the section filter this would also pull in grocery/meat/clothing
 * categories, since they all now live in the same table.
 */
export default function ServiceCategoryScreen({ navigation }) {
  const sectionId = useSelector(selectActiveSectionId);
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const current = result && result.sectionId === sectionId && result.attempt === attempt ? result : null;

  const { innerWidth, pagePadding, isWeb, width: screenWidth, isDesktop, isTablet } = useResponsiveLayout();
  const CARD_GAP = SPACING.md;
  const GRID_PADDING = pagePadding;

  let serviceNumColumns = 1;
  if (isWeb) {
    if (screenWidth >= 1600) serviceNumColumns = 4;
    else if (screenWidth >= 1280) serviceNumColumns = 3;
    else if (screenWidth >= 768) serviceNumColumns = 2;
  }
  
  const finalNumColumns = isWeb && (isDesktop || isTablet) ? serviceNumColumns : 1;
  const CARD_WIDTH = isWeb && (isDesktop || isTablet) 
    ? Math.floor((innerWidth - CARD_GAP * (finalNumColumns - 1)) / finalNumColumns)
    : '100%';

  useEffect(() => {
    let active = true;
    async function fetch() {
      let query = supabase
        .from('categories')
        .select('*')
        .eq('is_active', true)
        .is('parent_id', null)
        .order('sort_order');
      if (sectionId) {
        query = query.eq('section_id', sectionId);
      }
      try {
        const { data, error } = await query;
        if (active) setResult({ sectionId, attempt, services: data || [], error: Boolean(error) });
      } catch {
        if (active) setResult({ sectionId, attempt, services: [], error: true });
      }
    }
    fetch();
    return () => { active = false; };
  }, [sectionId, attempt]);

  return (
    <GradientScreen services>
    <FlatList
      style={[styles.container, { backgroundColor: 'transparent' }]}
      data={current?.services || []}
      key={`grid-service-${finalNumColumns}`}
      numColumns={finalNumColumns}
      contentContainerStyle={{ padding: GRID_PADDING }}
      columnWrapperStyle={finalNumColumns > 1 ? { gap: CARD_GAP } : undefined}
      keyExtractor={(item) => item.id}
      ListEmptyComponent={!current ? (
        <SkeletonRegion label="Loading service categories">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: CARD_GAP }}>
            <SkeletonRows count={Math.max(2, finalNumColumns)} renderRow={() => (
              <View style={{ width: CARD_WIDTH, marginBottom: finalNumColumns === 1 ? SPACING.lg : 0 }}>
                <ServiceTileSkeleton />
              </View>
            )} />
          </View>
        </SkeletonRegion>
      ) : current.error ? (
        <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt(attempt + 1)}>
          <Text accessibilityRole="alert" style={[styles.empty, { color: COLORS.danger }]}>Could not load services. Tap to retry.</Text>
        </TouchableOpacity>
      ) : <Text style={styles.empty}>No services available</Text>}
      renderItem={({ item }) => (
        <View style={{ width: CARD_WIDTH, marginBottom: finalNumColumns === 1 ? SPACING.lg : 0 }}>
          <ServiceTile
            service={item}
            onPress={() => navigation.navigate('ServiceSubcategories', { categoryId: item.id, title: item.name })}
          />
        </View>
      )}
    />
    </GradientScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },
});
