import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity } from 'react-native';
import ServiceBack from '../../components/ServiceBack';
import { serviceRoute } from '../../lib/services';
import { useServices } from '../../hooks/useServices';
import { TextInput } from 'react-native';
import { useCatalogMode } from '../../components/ProductsServicesToggle';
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
export default function ServiceCategoryScreen({ navigation, route }) {
  useCustomerLanguage();
  const sectionId = route.params?.sectionId;
  const [current, retry] = useServices(sectionId);
  const [search, setSearch] = useState('');
  const { isServices, serviceGroups, setMode } = useCatalogMode();
  useEffect(() => {
    if (!isServices && serviceGroups.length && navigation.isFocused()) setMode('services');
  }, [isServices, serviceGroups.length, navigation]);
  const matches = !search.trim() ? current?.roots : Array.from(current?.byId?.values() || [])
    .filter(node => [node.name, ...node.direct.map(p => p.name)]
      .some(name => name.toLowerCase().includes(search.trim().toLowerCase())));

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

  return (
    <GradientScreen services>
    <ServiceBack root />
    <Text style={{ ...FONTS.h3, marginHorizontal: GRID_PADDING }}>{translate("Professional Home Services")}</Text>
    <TextInput style={{ margin: GRID_PADDING, backgroundColor: COLORS.surface, padding: SPACING.md, borderRadius: 12 }}
      value={search} onChangeText={setSearch} placeholder={translate("Search services")} />
    <FlatList
      style={[styles.container, { backgroundColor: 'transparent' }]}
      data={matches || []}
      key={`grid-service-${finalNumColumns}`}
      numColumns={finalNumColumns}
      contentContainerStyle={{ padding: GRID_PADDING, paddingBottom: 112 }}
      columnWrapperStyle={finalNumColumns > 1 ? { gap: CARD_GAP } : undefined}
      keyExtractor={(item) => item.id}
      ListEmptyComponent={!current ? (
        <SkeletonRegion label={translate("Loading service categories")}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: CARD_GAP }}>
            <SkeletonRows count={Math.max(2, finalNumColumns)} renderRow={() => (
              <View style={{ width: CARD_WIDTH, marginBottom: finalNumColumns === 1 ? SPACING.lg : 0 }}>
                <ServiceTileSkeleton />
              </View>
            )} />
          </View>
        </SkeletonRegion>
      ) : current.error ? (
        <TouchableOpacity accessibilityRole="button" onPress={() => retry()}>
          <Text accessibilityRole="alert" style={[styles.empty, { color: COLORS.danger }]}>{translate("Could not load services. Tap to retry.")}</Text>
        </TouchableOpacity>
      ) : <Text style={styles.empty}>{translate("No services available")}</Text>}
      renderItem={({ item }) => (
        <View style={{ width: CARD_WIDTH, marginBottom: finalNumColumns === 1 ? SPACING.lg : 0 }}>
          <ServiceTile
            service={item}
            onPress={() => navigation.push(...serviceRoute(item))}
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
