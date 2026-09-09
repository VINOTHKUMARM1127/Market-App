import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator } from 'react-native';
import { useSelector } from 'react-redux';
import { Store, Package } from 'lucide-react-native';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import ProductCard from '../../components/ProductCard';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

/**
 * Store detail — Path B catalog (rule 4.1).
 * Shows ONLY this store's store_products, never mixed with other stores.
 */
export default function StoreDetailScreen({ route, navigation }) {
  const { storeId, name, sectionId } = route.params;
  const activeColor = useSelector(selectActiveColor);
  const [store, setStore] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetch() {
      const [storeRes, prodRes] = await Promise.all([
        supabase.from('stores').select('*').eq('id', storeId).single(),
        supabase.from('store_products')
          .select('*, product:products(id, name, images, unit, description)')
          .eq('store_id', storeId)
          .eq('is_available', true),
      ]);
      setStore(storeRes.data);
      // Map store_products to product-like shape with price from store_products
      const mapped = (prodRes.data || []).map((sp) => ({
        id: sp.product?.id,
        name: sp.product?.name,
        images: sp.product?.images,
        unit: sp.product?.unit,
        description: sp.product?.description,
        price: sp.price, // store-specific price
        mrp: sp.mrp,
        storeProductId: sp.id,
      }));
      setProducts(mapped);
      setLoading(false);
    }
    fetch();
  }, [storeId]);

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
              storeId, // Path B — specific store
              storeName: name,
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
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },
});
