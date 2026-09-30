import React, { useEffect, useState, useRef, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { selectActiveStore } from '../../store/slices/storeContextSlice';
import { selectWishlistIds, selectWishlistIdSet, toggleWishlist } from '../../store/slices/wishlistSlice';
import ProductCard from '../../components/ProductCard';
import ProductGridSkeleton from '../../components/ProductGridSkeleton';
import SortFilterBar from '../../components/SortFilterBar';
import ActiveStoreBanner from '../../components/ActiveStoreBanner';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { fetchCatalogProducts, sortByIdOrder } from '../../lib/productHelpers';

import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

const GRID_PADDING = SPACING.lg;
const CARD_GAP = SPACING.sm;


export default function ProductListScreen({ route, navigation }) {
  const { title, source, sectionId, categoryId } = route.params;
  const dispatch = useDispatch();
  const activeColor = useSelector(selectActiveColor);
  const activeStore = useSelector(selectActiveStore);
  const { profile, user } = useSelector((state) => state.auth);
  const userId = user?.id || profile?.id;
  const wishlistIdSet = useSelector(selectWishlistIdSet);

  const { numColumns, actualContainerWidth, desktopCardWidth, isWeb, isDesktop, isTablet } = useResponsiveLayout();
  const CARD_WIDTH = (isWeb && (isDesktop || isTablet)) ? desktopCardWidth : (actualContainerWidth - GRID_PADDING * 2 - CARD_GAP * (numColumns - 1)) / numColumns;

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [sortBy, setSortBy] = useState('relevance');
  const PAGE_SIZE = 20;

  const recIdsRef = useRef([]);
  const requestIdRef = useRef(0);
  const [error, setError] = useState(null);

  useEffect(() => {
    requestIdRef.current++;
    fetchProducts(0, true);
  }, [source, sectionId, categoryId, userId, sortBy]);

  const fetchProducts = async (pageIndex = 0, isInitial = false) => {
    const currentRequestId = requestIdRef.current;
    if (!hasMore && !isInitial) return;
    
    if (isInitial) {
      setLoading(true);
      setError(null);
    } else {
      setLoadingMore(true);
    }

    const from = pageIndex * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let data = [];

    try {
      if (source === 'popular') {
        const { data: popData } = await supabase
          .from('popular_products')
          .select('product_id')
          .eq('section_id', sectionId)
          .range(from, to);
          
        const popIds = (popData || []).map(r => r.product_id);
        if (popIds.length > 0) {
          data = await fetchCatalogProducts({ storeContext: activeStore, productIds: popIds }).then(p => sortByIdOrder(p, popIds));
        }
      } else if (source === 'recommended') {
        if (userId) {
          if (pageIndex === 0) {
            const { data: recData } = await supabase
              .rpc('get_recommendations', { p_customer_id: userId, p_section_id: sectionId });
            recIdsRef.current = (recData || []).map(r => r.product_id);
          }
          const recIds = recIdsRef.current.slice(from, from + PAGE_SIZE);
          if (recIds.length > 0) {
            data = await fetchCatalogProducts({ storeContext: activeStore, productIds: recIds }).then(p => sortByIdOrder(p, recIds));
          }
        }
      } else if (source === 'latest') {
        data = await fetchCatalogProducts({ storeContext: activeStore, sectionId, from, to, sortBy });
      } else if (source === 'category') {
        data = await fetchCatalogProducts({ storeContext: activeStore, categoryId, sectionId, from, to, sortBy });
      }

      if (currentRequestId !== requestIdRef.current) return;

      if (isInitial) {
        setProducts(data);
      } else {
        setProducts(prev => [...prev, ...data]);
      }
      
      setHasMore(data.length === PAGE_SIZE);
      setPage(pageIndex);
    } catch (err) {
      console.error(err);
      if (currentRequestId === requestIdRef.current && isInitial) {
        setError('Unable to load products.');
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    setHasMore(true);
    fetchProducts(0, true);
  };

  const onLoadMore = () => {
    if (!loadingMore && hasMore && !error) {
      fetchProducts(page + 1, false);
    }
  };

  // Phase 4 wishlist toggle
  const wishlistIdSetRef = useRef(wishlistIdSet);
  wishlistIdSetRef.current = wishlistIdSet;

  const handleToggleWishlist = useCallback(async (productId) => {
    if (userId) {
      const wasWishlisted = wishlistIdSetRef.current.has(productId);
      dispatch(toggleWishlist({ userId, productId, wasWishlisted }));
    }
  }, [dispatch, userId]);

  const handleProductPress = useCallback((item) => {
    navigation.navigate('ProductDetail', { product: item, sectionId, storeId: item.store_id || null, storeName: item.store_name || null });
  }, [navigation, sectionId]);

  if (loading && !refreshing) {
    return (
      <View style={styles.container}>
        <View style={{ paddingTop: SPACING.xl }}>
          <ProductGridSkeleton count={8} />
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={[styles.empty, { color: COLORS.danger, marginBottom: SPACING.md }]}>{error}</Text>
        <TouchableOpacity 
          style={{ backgroundColor: activeColor, paddingHorizontal: SPACING.xl, paddingVertical: SPACING.sm, borderRadius: RADIUS.md }}
          onPress={() => fetchProducts(0, true)}
        >
          <Text style={{ color: COLORS.white, ...FONTS.medium }}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ActiveStoreBanner />
      {source === 'category' && (
        <SortFilterBar sortBy={sortBy} onSortChange={setSortBy} themeColor={activeColor} />
      )}
      <FlatList
        data={products}
        key={`grid-${numColumns}`}
        numColumns={numColumns}
        contentContainerStyle={{ paddingHorizontal: GRID_PADDING, paddingVertical: SPACING.md }}
        columnWrapperStyle={{ gap: CARD_GAP, marginBottom: CARD_GAP, justifyContent: 'flex-start' }}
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
        ListEmptyComponent={<Text style={styles.empty}>No products found</Text>}
        refreshing={refreshing}
        onRefresh={onRefresh}
        onEndReached={onLoadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator size="small" color={activeColor} style={{ margin: SPACING.md }} />
          ) : null
        }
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
