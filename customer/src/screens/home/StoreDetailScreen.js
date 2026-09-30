import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { Store, Package, LogOut } from 'lucide-react-native';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { selectStore, resetToAdminStore } from '../../store/slices/storeContextSlice';
import { fetchCatalogProducts } from '../../lib/productHelpers';
import ProductCard from '../../components/ProductCard';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

/**
 * Store detail — Path B catalog (rule 4.1).
 * Shows ONLY this store's store_products, never mixed with other stores.
 */
export default function StoreDetailScreen({ route, navigation }) {
  const { storeId, name, sectionId } = route.params || {};
  const dispatch = useDispatch();
  const activeColor = useSelector(selectActiveColor);
  const [store, setStore] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const { numColumns, actualContainerWidth, desktopCardWidth, isWeb, isDesktop, isTablet } = useResponsiveLayout();
  const CARD_GAP = SPACING.sm;
  const GRID_PADDING = SPACING.md;
  const CARD_WIDTH = (isWeb && (isDesktop || isTablet)) ? desktopCardWidth : (actualContainerWidth - GRID_PADDING * 2 - CARD_GAP * (numColumns - 1)) / numColumns;

  useEffect(() => {
    if (!storeId) {
      setLoading(false);
      return;
    }

    async function fetch() {
      const { data: storeData, error } = await supabase.from('stores').select('*').eq('id', storeId).single();
      setStore(storeData);

      const resolvedName = name || storeData?.name || 'Store';
      const resolvedSectionId = sectionId || storeData?.section_id;

      // Set the active store in Redux when viewing this store
      dispatch(selectStore({ id: storeId, name: resolvedName, sectionId: resolvedSectionId }));

      if (!error && storeData) {
        const prods = await fetchCatalogProducts({
          storeContext: { id: storeId, name: resolvedName, sectionId: resolvedSectionId, isAdminStore: false },
          sectionId: resolvedSectionId
        });
        setProducts(prods);
      }
      setLoading(false);
    }
    fetch();
  }, [storeId, name, sectionId, dispatch]);

  const handleExitStore = () => {
    dispatch(resetToAdminStore());
    navigation.navigate('Home');
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={activeColor} /></View>;

  return (
    <View style={styles.container}>
      {/* Store header */}
      {store && (
        <View style={[styles.storeHeader, { borderBottomColor: activeColor + '30' }]}>
          <Text style={styles.storeName}>{store.name}</Text>
          {store.address && <Text style={styles.storeAddress}>{store.address}</Text>}
          <View style={[styles.modeBadge, { backgroundColor: activeColor + '20' }]}>
            <View style={styles.metaRow}>
              {store.fulfillment_mode === 'self_fulfilled' ? (
                <><Store size={16} color={activeColor} style={{ marginRight: 6 }} /><Text style={[styles.modeText, { color: activeColor }]}>Self Fulfilled</Text></>
              ) : (
                <><Package size={16} color={activeColor} style={{ marginRight: 6 }} /><Text style={[styles.modeText, { color: activeColor }]}>Commission</Text></>
              )}
            </View>
          </View>
          <TouchableOpacity style={styles.exitButton} onPress={handleExitStore}>
            <LogOut size={16} color={COLORS.danger} style={{ marginRight: 6 }} />
            <Text style={styles.exitText}>Exit Store</Text>
          </TouchableOpacity>
        </View>
      )}

      <FlatList
        data={products}
        key={`grid-store-${numColumns}`}
        numColumns={numColumns}
        contentContainerStyle={{ padding: GRID_PADDING }}
        columnWrapperStyle={{ gap: CARD_GAP, marginBottom: CARD_GAP, justifyContent: 'flex-start' }}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text style={styles.empty}>No products available at this store</Text>}
        renderItem={({ item }) => (
          <View style={{ width: CARD_WIDTH }}>
            <ProductCard
              product={item}
              themeColor={activeColor}
              onPress={() => navigation.navigate('ProductDetail', {
                product: item,
                sectionId,
              })}
            />
          </View>
        )}
      />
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
