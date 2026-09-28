import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator, Dimensions } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { selectActiveStore } from '../../store/slices/storeContextSlice';
import { selectWishlistIds, selectWishlistIdSet, selectWishlistHasFetched, selectWishlistSyncing, toggleWishlist, fetchWishlist } from '../../store/slices/wishlistSlice';
import ProductCard from '../../components/ProductCard';
import { COLORS, SPACING, FONTS } from '../../constants/theme';
import { fetchCatalogProducts } from '../../lib/productHelpers';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const GRID_PADDING = SPACING.lg;
const CARD_GAP = SPACING.sm;
const NUM_COLUMNS = 2;
const CARD_WIDTH = (SCREEN_WIDTH - GRID_PADDING * 2 - CARD_GAP * (NUM_COLUMNS - 1)) / NUM_COLUMNS;

export default function WishlistScreen({ navigation }) {
  const dispatch = useDispatch();
  const activeColor = useSelector(selectActiveColor);
  const activeStore = useSelector(selectActiveStore);
  const { profile, user } = useSelector((state) => state.auth);
  const wishlistIds = useSelector(selectWishlistIds);
  const wishlistIdSet = useSelector(selectWishlistIdSet);
  const hasFetched = useSelector(selectWishlistHasFetched);
  const syncing = useSelector(selectWishlistSyncing);

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const requestIdRef = useRef(0);



  const fetchProducts = useCallback(async (isInitial = false) => {
    if (!profile?.id) return;
    const currentRequestId = ++requestIdRef.current;
    
    if (isInitial) setLoading(true);
    
    try {
      if (wishlistIds.length > 0) {
        // Fetch from house stock first, then fill gaps from store_products
        const formatted = await fetchCatalogProducts({ storeContext: activeStore, productIds: wishlistIds });
        if (currentRequestId !== requestIdRef.current) return;
        setProducts(formatted);
      } else {
        if (currentRequestId !== requestIdRef.current) return;
        setProducts([]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profile?.id, wishlistIds, activeStore]);

  useEffect(() => {
    fetchProducts(true);
  }, [fetchProducts]);

  const onRefresh = () => {
    setRefreshing(true);
    // Also re-fetch wishlist IDs from DB on pull-to-refresh
    const userId = user?.id || profile?.id;
    if (userId) {
      dispatch(fetchWishlist(userId));
    }
    fetchProducts(false);
  };

  const handleToggleWishlist = useCallback(async (productId) => {
    const userId = user?.id || profile?.id;
    if (userId) {
      dispatch(toggleWishlist({ userId, productId }));
    }
  }, [dispatch, user?.id, profile?.id]);

  const handleProductPress = useCallback((item) => {
    navigation.navigate('ProductDetail', { product: item, sectionId: item.section_id });
  }, [navigation]);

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
        contentContainerStyle={{ paddingHorizontal: GRID_PADDING, paddingVertical: SPACING.md }}
        columnWrapperStyle={{ gap: CARD_GAP, marginBottom: CARD_GAP }}
        keyExtractor={(item) => item.id}
        initialNumToRender={8}
        maxToRenderPerBatch={6}
        windowSize={5}
        removeClippedSubviews={true}
        getItemLayout={(data, index) => ({
          length: CARD_WIDTH + 140,
          offset: (CARD_WIDTH + 140) * Math.floor(index / 2),
          index,
        })}
        ListEmptyComponent={<Text style={styles.empty}>Your wishlist is empty</Text>}
        refreshing={refreshing}
        onRefresh={onRefresh}
        renderItem={({ item, index }) => (
          <View style={{ width: CARD_WIDTH }}>
            <ProductCard
              product={item}
              themeColor={activeColor}
              index={index}
              isWishlisted={wishlistIdSet.has(item.id)}
              onToggleWishlist={handleToggleWishlist}
              onPress={handleProductPress}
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
