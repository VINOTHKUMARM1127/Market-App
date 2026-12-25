import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, FlatList, StyleSheet, ScrollView, Platform, TouchableOpacity } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { selectActiveStore } from '../../store/slices/storeContextSlice';
import { selectWishlistIds, selectWishlistIdSet, selectWishlistSyncing, toggleWishlist, fetchWishlist, selectWishlistRemovedIds, clearRemovedIds, selectWishlistHasFetched } from '../../store/slices/wishlistSlice';
import ProductCard from '../../components/ProductCard';
import ProductGridSkeleton from '../../components/ProductGridSkeleton';
import { COLORS, SPACING, FONTS } from '../../constants/theme';
import { fetchWishlistProducts } from '../../lib/productHelpers';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { showAlert } from '../../lib/alert';
import RequireLogin from '../../components/RequireLogin';

import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

export default function WishlistScreen({ navigation }) {
  useCustomerLanguage();
  const dispatch = useDispatch();
  const activeColor = useSelector(selectActiveColor);
  const activeStore = useSelector(selectActiveStore);
  const { session, profile, user } = useSelector((state) => state.auth);
  const wishlistIds = useSelector(selectWishlistIds);
  const wishlistIdSet = useSelector(selectWishlistIdSet);
  const removedIds = useSelector(selectWishlistRemovedIds);
  const hasFetched = useSelector(selectWishlistHasFetched);
  const wishlistError = useSelector((state) => state.wishlist.error);

  const { numColumns, productGridCardWidth, pagePadding, cardGap } = useResponsiveLayout();

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [productsError, setProductsError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasLoadedAtLeastOnce, setHasLoadedAtLeastOnce] = useState(false);

  const requestIdRef = useRef(0);
  const wishlistIdsRef = useRef(wishlistIds);
  wishlistIdsRef.current = wishlistIds;
  const activeStoreRef = useRef(activeStore);
  activeStoreRef.current = activeStore;
  const hasFetchedRef = useRef(hasFetched);
  hasFetchedRef.current = hasFetched;
  
  const hasLoadedAtLeastOnceRef = useRef(hasLoadedAtLeastOnce);
  hasLoadedAtLeastOnceRef.current = hasLoadedAtLeastOnce;
  const existingProductIdsRef = useRef(new Set());
  existingProductIdsRef.current = new Set(products.map(p => p.id));

  const loadProducts = useCallback(async (showLoader = false) => {
    const currentIds = wishlistIdsRef.current;
    const currentStore = activeStoreRef.current;
    
    if (showLoader) setLoading(true);
    setProductsError(false);
    
    const reqId = ++requestIdRef.current;

    if (!currentIds || currentIds.length === 0) {
      if (!hasFetchedRef.current) {
        return;
      }
      if (reqId === requestIdRef.current) {
        setProducts([]);
        setLoading(false);
        setRefreshing(false);
        setHasLoadedAtLeastOnce(true);
      }
      return;
    }

    try {
      const fetched = await withTimeout(fetchWishlistProducts({ productIds: currentIds, storeContext: currentStore }));
      if (reqId === requestIdRef.current) {
        setProducts(fetched);
        setLoading(false);
        setRefreshing(false);
        setHasLoadedAtLeastOnce(true);
      }
    } catch (err) {
      console.error('loadProducts error:', err);
      if (reqId === requestIdRef.current) {
        setProductsError(true);
        setLoading(false);
        setRefreshing(false);
        setHasLoadedAtLeastOnce(true);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const userId = user?.id || profile?.id;
      if (userId) {
        dispatch(fetchWishlist(userId));
      }
      loadProducts(!hasLoadedAtLeastOnceRef.current);
    }, [dispatch, user?.id, profile?.id, loadProducts])
  );

  useEffect(() => {
    loadProducts(false);
  }, [activeStore, loadProducts]);

  useEffect(() => {
    const hasMissing = wishlistIds.some(id => !existingProductIdsRef.current.has(id));
    if (hasMissing) {
      loadProducts(false);
    }
  }, [wishlistIds, loadProducts]);

  const prevHasFetchedRef = useRef(hasFetched);
  useEffect(() => {
    if (hasFetched && !prevHasFetchedRef.current) {
      loadProducts(!hasLoadedAtLeastOnceRef.current);
    }
    prevHasFetchedRef.current = hasFetched;
  }, [hasFetched, loadProducts]);

  useEffect(() => {
    if (removedIds && removedIds.length > 0) {
      showAlert(
        translate("Items Removed"),
        translate("Some items were removed from your wishlist because the products have been unlisted by the seller.")
      );
      dispatch(clearRemovedIds());
    }
  }, [removedIds, dispatch]);

  const onRefresh = () => {
    setRefreshing(true);
    const userId = user?.id || profile?.id;
    if (userId) {
      dispatch(fetchWishlist(userId));
    }
    loadProducts(false);
  };

  const wishlistIdSetRef = useRef(wishlistIdSet);
  wishlistIdSetRef.current = wishlistIdSet;

  const handleToggleWishlist = useCallback(async (productId) => {
    const userId = user?.id || profile?.id;
    if (userId) {
      const wasWishlisted = wishlistIdSetRef.current.has(productId);
      dispatch(toggleWishlist({ userId, productId, wasWishlisted }));
    }
  }, [dispatch, user?.id, profile?.id]);

  const handleProductPress = useCallback((item) => {
    navigation.navigate('ProductDetail', { id: item.id, storeId: item.store_id || undefined });
  }, [navigation]);

  const visibleProducts = products.filter(p => wishlistIdSet.has(p.id));

  if (!session) {
    return <RequireLogin />;
  }

  if ((loading || !hasFetched || !hasLoadedAtLeastOnce) && !refreshing) {
    return (
      <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
        <ProductGridSkeleton />
      </ScrollView>
    );
  }

  return (
    <RequireLogin>
      <View style={styles.container}>
      <FlatList
        data={visibleProducts}
        key={`grid-wishlist-${numColumns}`}
        numColumns={numColumns}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: pagePadding, paddingVertical: SPACING.md }}
        columnWrapperStyle={{ gap: cardGap, marginBottom: cardGap }}
        keyExtractor={(item) => item.id}
        initialNumToRender={8}
        maxToRenderPerBatch={6}
        windowSize={5}
        removeClippedSubviews={Platform.OS !== 'web'}
        ListHeaderComponent={wishlistError || productsError ? (
          <TouchableOpacity accessibilityRole="button" onPress={onRefresh}>
            <Text accessibilityRole="alert" style={[styles.empty, { color: COLORS.danger }]}>{translate("Could not load your wishlist. Tap to retry.")}</Text>
          </TouchableOpacity>
        ) : null}
        ListEmptyComponent={!wishlistError && !productsError && (hasFetched && hasLoadedAtLeastOnce) ? <Text style={styles.empty}>{translate("Your wishlist is empty")}</Text> : null}
        refreshing={refreshing}
        onRefresh={onRefresh}
        renderItem={({ item, index }) => {
          const unavailableLabel = 
            item.wishlistStatus === 'not_in_store' ? translate("Not sold in this store") :
            undefined;
          
          return (
            <View style={{ width: productGridCardWidth }}>
              <ProductCard
                product={item}
                themeColor={activeColor}
                index={index}
                isWishlisted={true}
                onToggleWishlist={handleToggleWishlist}
                onPress={handleProductPress}
                unavailableLabel={unavailableLabel}
                skipEntrance
              />
            </View>
          );
        }}
      />
      </View>
    </RequireLogin>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },
});
