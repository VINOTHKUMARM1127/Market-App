import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import ProductCard from '../../components/ProductCard';
import SortFilterBar from '../../components/SortFilterBar';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { fetchHouseStockProducts, mergeWithStoreProducts } from '../../lib/productHelpers';

export default function ProductListScreen({ route, navigation }) {
  const { title, source, sectionId } = route.params;
  const activeColor = useSelector(selectActiveColor);
  const { profile } = useSelector((state) => state.auth);

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [sortBy, setSortBy] = useState('relevance');
  const PAGE_SIZE = 20;

  // Placeholder for Wishlist functionality (Phase 4)
  const [wishlistIds, setWishlistIds] = useState(new Set());
  
  useEffect(() => {
    fetchProducts(0, true);
    if (profile?.id) {
      supabase.from('wishlists').select('product_id').eq('customer_id', profile.id)
        .then(({ data }) => {
          if (data) setWishlistIds(new Set(data.map(d => d.product_id)));
        });
    }
  }, [source, sectionId, profile?.id, sortBy]);

  const fetchProducts = async (pageIndex = 0, isInitial = false) => {
    if (!hasMore && !isInitial) return;
    
    if (isInitial) {
      setLoading(true);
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
          const { data: popFull } = await supabase
            .from('store_products')
            .select('*, product:products!inner(*, variants:product_variants(*))')
            .in('product_id', popIds)
            .eq('is_available', true);
            
          data = (popFull || []).map(sp => ({
            ...sp.product,
            store_id: sp.store_id,
            price: sp.price,
            mrp: sp.mrp,
            is_available: sp.is_available,
          }));
          
          const houseProducts = await fetchHouseStockProducts({ productIds: popIds, from, to });
          data = mergeWithStoreProducts(data, houseProducts);
        }
      } else if (source === 'recommended') {
        if (profile?.id) {
          const { data: recData } = await supabase
            .rpc('get_recommendations', { p_customer_id: profile.id, p_section_id: sectionId });
            
          // RPC doesn't support .range directly in PostgREST unless returning a table we can filter, 
          // but we can slice the results in memory since recommendations are usually bounded.
          const recIds = (recData || []).slice(from, from + PAGE_SIZE).map(r => r.product_id);
          if (recIds.length > 0) {
            const { data: recFull } = await supabase
              .from('store_products')
              .select('*, product:products!inner(*, variants:product_variants(*))')
              .in('product_id', recIds)
              .eq('is_available', true);
              
            data = (recFull || []).map(sp => ({
              ...sp.product,
              store_id: sp.store_id,
              price: sp.price,
              mrp: sp.mrp,
              is_available: sp.is_available,
            }));
            
            const houseProducts = await fetchHouseStockProducts({ productIds: recIds });
            data = mergeWithStoreProducts(data, houseProducts);
          }
        }
      } else if (source === 'latest') {
        const { data: latestData } = await supabase
          .from('store_products')
          .select('*, product:products!inner(*, variants:product_variants(*))')
          .eq('product.section_id', sectionId)
          .eq('product.is_active', true)
          .eq('is_available', true)
          .order('created_at', { ascending: false })
          .range(from, to);
          
        data = (latestData || []).map(sp => ({
          ...sp.product,
          store_id: sp.store_id,
          price: sp.price,
          mrp: sp.mrp,
          is_available: sp.is_available,
        }));
        
        const houseProducts = await fetchHouseStockProducts({ sectionId, from, to, sortBy });
        data = mergeWithStoreProducts(data, houseProducts);
      } else if (source === 'category') {
        const categoryId = route.params.categoryId;
        let q = supabase
          .from('store_products')
          .select('*, product:products!inner(*, variants:product_variants(*))')
          .eq('product.category_id', categoryId)
          .eq('product.is_active', true)
          .eq('is_available', true)
          .range(from, to);

        if (sortBy === 'price_asc') q = q.order('price', { ascending: true });
        else if (sortBy === 'price_desc') q = q.order('price', { ascending: false });
        else if (sortBy === 'newest') q = q.order('created_at', { ascending: false });
        else q = q.order('created_at', { ascending: false });

        const { data: catData } = await q;
        data = (catData || []).map(sp => ({
          ...sp.product,
          store_id: sp.store_id,
          price: sp.price,
          mrp: sp.mrp,
          is_available: sp.is_available,
        }));
        
        const houseProducts = await fetchHouseStockProducts({ categoryId, from, to, sortBy });
        data = mergeWithStoreProducts(data, houseProducts);
      }

      if (isInitial) {
        setProducts(data);
      } else {
        setProducts(prev => [...prev, ...data]);
      }
      
      setHasMore(data.length === PAGE_SIZE);
      setPage(pageIndex);
    } catch (err) {
      console.error(err);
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
    if (!loadingMore && hasMore) {
      fetchProducts(page + 1, false);
    }
  };

  // Phase 4 wishlist toggle
  const toggleWishlist = async (productId) => {
    if (!profile?.id) return;
    
    const newSet = new Set(wishlistIds);
    const isAdding = !newSet.has(productId);
    
    if (isAdding) {
      newSet.add(productId);
    } else {
      newSet.delete(productId);
    }
    setWishlistIds(newSet);

    try {
      if (isAdding) {
        await supabase.from('wishlists').insert({ customer_id: profile.id, product_id: productId });
      } else {
        await supabase.from('wishlists').delete().eq('customer_id', profile.id).eq('product_id', productId);
      }
    } catch (err) {
      console.error(err);
      const reverted = new Set(wishlistIds);
      setWishlistIds(reverted);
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
      {source === 'category' && (
        <SortFilterBar sortBy={sortBy} onSortChange={setSortBy} themeColor={activeColor} />
      )}
      <FlatList
        data={products}
        numColumns={2}
        contentContainerStyle={{ padding: SPACING.md }}
        keyExtractor={(item, index) => `${item.id}-${index}`}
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
          <View style={{ width: '50%', padding: SPACING.xs }}>
            <ProductCard
              product={item}
              themeColor={activeColor}
              index={index}
              isWishlisted={wishlistIds.has(item.id)}
              onToggleWishlist={toggleWishlist}
              onPress={() => navigation.navigate('ProductDetail', { product: item, sectionId, storeId: item.store_id || null, storeName: item.store_name || null })}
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
