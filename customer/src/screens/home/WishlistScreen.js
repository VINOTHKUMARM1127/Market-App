import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import ProductCard from '../../components/ProductCard';
import { COLORS, SPACING, FONTS } from '../../constants/theme';

export default function WishlistScreen({ navigation }) {
  const activeColor = useSelector(selectActiveColor);
  const { profile } = useSelector((state) => state.auth);

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [wishlistIds, setWishlistIds] = useState(new Set());

  const fetchWishlist = useCallback(async (isInitial = false) => {
    if (!profile?.id) return;
    
    if (isInitial) setLoading(true);
    
    try {
      const { data } = await supabase
        .from('wishlists')
        .select('*, product:products!inner(*)')
        .eq('customer_id', profile.id)
        .order('created_at', { ascending: false });
        
      const formatted = (data || []).map(w => w.product);
      setProducts(formatted);
      setWishlistIds(new Set(formatted.map(p => p.id)));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile?.id]);

  useEffect(() => {
    fetchWishlist(true);
  }, [fetchWishlist]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchWishlist(false);
  };

  const toggleWishlist = async (productId) => {
    if (!profile?.id) return;
    
    // Optimistic UI
    const newSet = new Set(wishlistIds);
    if (newSet.has(productId)) {
      newSet.delete(productId);
      setProducts(products.filter(p => p.id !== productId));
    } else {
      newSet.add(productId);
    }
    setWishlistIds(newSet);

    try {
      // Actually we only need to handle delete in the wishlist screen since they are all wishlisted
      await supabase
        .from('wishlists')
        .delete()
        .eq('customer_id', profile.id)
        .eq('product_id', productId);
    } catch (err) {
      console.error('Error removing from wishlist', err);
      // Revert on error
      fetchWishlist();
    }
  };

  if (loading && !refreshing) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={activeColor} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={products}
        numColumns={2}
        contentContainerStyle={{ padding: SPACING.md }}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text style={styles.empty}>Your wishlist is empty</Text>}
        refreshing={refreshing}
        onRefresh={onRefresh}
        renderItem={({ item, index }) => (
          <View style={{ width: '50%', padding: SPACING.xs }}>
            <ProductCard
              product={item}
              themeColor={activeColor}
              index={index}
              isWishlisted={wishlistIds.has(item.id)}
              onToggleWishlist={toggleWishlist}
              onPress={() => navigation.navigate('ProductDetail', { product: item, sectionId: item.section_id })}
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
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },
});
