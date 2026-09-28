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

/**
 * Store detail — Path B catalog (rule 4.1).
 * Shows ONLY this store's store_products, never mixed with other stores.
 */
export default function StoreDetailScreen({ route, navigation }) {
  const { storeId, name, sectionId } = route.params;
  const dispatch = useDispatch();
  const activeColor = useSelector(selectActiveColor);
  const [store, setStore] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Set the active store in Redux when viewing this store
    dispatch(selectStore({ id: storeId, name, sectionId }));

    async function fetch() {
      const { data: storeData } = await supabase.from('stores').select('*').eq('id', storeId).single();
      setStore(storeData);

      const prods = await fetchCatalogProducts({
        storeContext: { id: storeId, name, sectionId, isAdminStore: false },
        sectionId: sectionId
      });
      setProducts(prods);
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
        numColumns={2}
        contentContainerStyle={{ padding: SPACING.md }}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text style={styles.empty}>No products available at this store</Text>}
        renderItem={({ item }) => (
          <ProductCard
            product={item}
            themeColor={activeColor}
            onPress={() => navigation.navigate('ProductDetail', {
              product: item,
              sectionId,
            })}
          />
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
