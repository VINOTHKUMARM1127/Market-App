import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight, Wrench } from 'lucide-react-native';
import ServiceBack from '../../components/ServiceBack';
import { serviceRoute } from '../../lib/services';
import { useServices } from '../../hooks/useServices';
import GradientScreen from '../../components/GradientScreen';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

/**
 * ServiceSubcategoryScreen:
 * Displays L3 service subcategories under the selected L2 service category (e.g., Electrician, Plumber under Repair).
 * Selecting an L3 subcategory opens the ServiceRequest form for that specific service.
 */
export default function ServiceSubcategoryScreen({ route, navigation }) {
  useCustomerLanguage();
  const { category, categoryId = category?.id, title = category?.name } = route.params || {};
  const [catalog, retry] = useServices(route.params?.sectionId);
  const parent = catalog?.byId?.get(categoryId);
  const sectionName = parent?.name || title;
  const loading = !catalog;
  const error = catalog && !parent ? translate("Could not load this service category.") : null;
  const subcategories = parent ? [...parent.direct.map(product => ({
    ...product, bookingId: parent.id,
  })), ...parent.children] : [];
  const insets = useSafeAreaInsets();
  const { isDesktop, isTablet, isWeb, width, actualContainerWidth } = useResponsiveLayout();

  const maxW = 1200;
  const pad = isDesktop ? SPACING.xxl : SPACING.lg;
  const innerW = Math.min(actualContainerWidth || width || 360, maxW) - pad * 2;
  const numColumns = isDesktop ? 3 : isTablet ? 2 : 1;
  const cardW = numColumns > 1 ? Math.floor((innerW - SPACING.lg * (numColumns - 1)) / numColumns) : '100%';

  useEffect(() => {
    if (parent && !parent.children.length && !parent.direct.length) {
      navigation.replace('ServiceRequest', { serviceId: parent.id });
    }
  }, [parent, navigation]);
  function handleSelectService(sub) {
    if (sub.bookingId) navigation.push('ServiceRequest', { serviceId: sub.bookingId, offering: sub.name });
    else navigation.push(...serviceRoute(sub));
  }

  return (
    <GradientScreen services>
      <ServiceBack />
      <View style={[styles.container, { paddingTop: insets.top > 0 ? 8 : 16 }]}>
        <View style={[styles.headerContainer, { paddingHorizontal: pad, maxWidth: maxW, alignSelf: 'center', width: '100%' }]}>
          <Text style={styles.parentTitle}>{sectionName || translate("Services")}</Text>
          <Text style={styles.subtitle}>{translate("Select a specialized service to request a technician or booking")}</Text>
        </View>

        {error && <TouchableOpacity onPress={() => retry()} accessibilityRole="button">
          <Text accessibilityRole="alert" style={[styles.error, { paddingHorizontal: pad }]}>{error} {translate("Tap to retry.")}</Text>
        </TouchableOpacity>}

        <FlatList
          data={subcategories}
          key={`grid-svc-sub-${numColumns}`}
          numColumns={numColumns}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            paddingHorizontal: pad,
            paddingBottom: insets.bottom + 104,
            maxWidth: maxW,
            width: '100%',
            alignSelf: 'center',
          }}
          columnWrapperStyle={numColumns > 1 ? { gap: SPACING.lg } : undefined}
          ListEmptyComponent={loading || (parent && !subcategories.length) ? (
            <SkeletonRegion label={translate("Loading service specialists")}>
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
              <Text style={styles.emptyText}>{translate("No service specialists listed under this category yet.")}</Text>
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
                  <Text style={styles.serviceDesc}>{translate("Doorstep inspection & professional service")}</Text>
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
