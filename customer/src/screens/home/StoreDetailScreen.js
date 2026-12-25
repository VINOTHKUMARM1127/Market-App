import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { Store, Package, LogOut } from 'lucide-react-native';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { selectStore, resetToAdminStore } from '../../store/slices/storeContextSlice';
import { fetchCatalogProducts } from '../../lib/productHelpers';
import ProductCard from '../../components/ProductCard';
import { SkeletonBlock, SkeletonLine, SkeletonRegion } from '../../components/Skeleton';
import ProductGridSkeleton from '../../components/ProductGridSkeleton';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

/**
 * Store detail — Path B catalog (rule 4.1).
 * Shows ONLY this store's store_products, never mixed with other stores.
 */
export default function StoreDetailScreen({ route, navigation }) {
  useCustomerLanguage();
  const { storeId, name, sectionId } = route.params || {};
  const dispatch = useDispatch();
  const activeColor = useSelector(selectActiveColor);
  const [store, setStore] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const { numColumns, productGridCardWidth, pagePadding, cardGap } = useResponsiveLayout();

  useEffect(() => {
    let active = true;
    setLoading(Boolean(storeId));
    setLoadError(null);
    setStore(null);
    setProducts([]);
    if (!storeId) return;

    async function fetchStore() {
      const { data, error } = await supabase.from('stores').select('*').eq('id', storeId).single();
      if (error) throw error;
      if (active) setStore(data);
      const resolvedName = name || data?.name || 'Store';
      const resolvedSectionId = sectionId || data?.section_id;
      const storeContext = { id: storeId, name: resolvedName, sectionId: resolvedSectionId };
      const items = await fetchCatalogProducts({
        storeContext: { ...storeContext, isAdminStore: false },
        sectionId: resolvedSectionId,
      });
      return { storeContext, items };
    }

    withTimeout(fetchStore()).then((result) => {
      if (!active) return;
      setProducts(result.items);
      dispatch(selectStore(result.storeContext));
    }).catch(() => {
      if (active) {
        active = false;
        setLoadError(translate("Unable to load this store."));
        setLoading(false);
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [storeId, name, sectionId, dispatch, attempt]);

  const handleExitStore = () => {
    dispatch(resetToAdminStore());
    navigation.navigate('Home');
  };

  return (
    <View style={styles.container}>
      {/* Store header */}
      {!store && loading && (
        <SkeletonRegion label={translate("Loading store information")} style={[styles.storeHeader, { borderBottomColor: COLORS.borderLight }]}>
          <View style={{ gap: SPACING.sm }}>
            <SkeletonLine width={name ? Math.min(name.length * 10, 210) : '57%'} height={16} lineHeight={28} />
            <SkeletonLine width="68%" height={9} lineHeight={16} />
            <SkeletonBlock width={106} height={24} radius={RADIUS.full} style={{ alignSelf: 'center' }} />
            <SkeletonBlock width={105} height={36} radius={RADIUS.md} style={{ marginTop: SPACING.xs }} />
          </View>
        </SkeletonRegion>
      )}
      {store && (
        <View style={[styles.storeHeader, { borderBottomColor: activeColor + '30' }]}>
          <Text style={styles.storeName}>{store.name}</Text>
          {store.address && <Text style={styles.storeAddress}>{store.address}</Text>}
          <View style={[styles.modeBadge, { backgroundColor: activeColor + '20' }]}>
            <View style={styles.metaRow}>
              {store.fulfillment_mode === 'self_fulfilled' ? (
                <><Store size={16} color={activeColor} style={{ marginRight: 6 }} /><Text style={[styles.modeText, { color: activeColor }]}>{translate("Self Fulfilled")}</Text></>
              ) : (
                <><Package size={16} color={activeColor} style={{ marginRight: 6 }} /><Text style={[styles.modeText, { color: activeColor }]}>{translate("Commission")}</Text></>
              )}
            </View>
          </View>
          <TouchableOpacity style={styles.exitButton} onPress={handleExitStore}>
            <LogOut size={16} color={COLORS.danger} style={{ marginRight: 6 }} />
            <Text style={styles.exitText}>{translate("Exit Store")}</Text>
          </TouchableOpacity>
        </View>
      )}

      {loading ? (
        <ScrollView showsVerticalScrollIndicator={false}><ProductGridSkeleton /></ScrollView>
      ) : loadError ? (
        <View style={styles.center}>
          <Text style={styles.empty}>{loadError}</Text>
          <TouchableOpacity onPress={() => setAttempt(attempt + 1)} accessibilityRole="button">
            <Text style={{ color: activeColor }}>{translate("Retry")}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={products}
          key={`grid-store-${numColumns}`}
          numColumns={numColumns}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: pagePadding, paddingVertical: SPACING.md }}
          columnWrapperStyle={{ gap: cardGap, marginBottom: cardGap, justifyContent: 'flex-start' }}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={<Text style={styles.empty}>{translate("No products available at this store")}</Text>}
          renderItem={({ item }) => (
            <View style={{ width: productGridCardWidth }}>
              <ProductCard
                product={item}
                themeColor={activeColor}
                onPress={() => navigation.navigate('ProductDetail', {
                  id: item.id,
                  storeId,
                })}
              />
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.bg },
  storeHeader: { padding: SPACING.xl, borderBottomWidth: 1, gap: SPACING.sm },
  storeName: { ...FONTS.h2 },
  storeAddress: { ...FONTS.caption, fontSize: 13 },
  modeBadge: {
    alignSelf: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modeText: { ...FONTS.small, fontWeight: '600' },
  exitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceLight,
    alignSelf: 'flex-start',
    marginTop: SPACING.xs,
  },
  exitText: { ...FONTS.medium, color: COLORS.danger, fontSize: 13 },
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },
});
