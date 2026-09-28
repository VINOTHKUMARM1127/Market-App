import React, { useState, useCallback, useRef, useEffect } from 'react';
import { View, Text, TextInput, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, Modal, Dimensions } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { selectActiveStore } from '../../store/slices/storeContextSlice';
import { selectWishlistIds, selectWishlistIdSet, toggleWishlist } from '../../store/slices/wishlistSlice';
import ProductCard from '../../components/ProductCard';
import StoreCard from '../../components/StoreCard';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { ChevronDown, SlidersHorizontal, X } from 'lucide-react-native';
import { fetchCatalogProducts, sortByIdOrder } from '../../lib/productHelpers';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const GRID_PADDING = SPACING.lg;
const CARD_GAP = SPACING.sm;
const NUM_COLUMNS = 2;
const CARD_WIDTH = (SCREEN_WIDTH - GRID_PADDING * 2 - CARD_GAP * (NUM_COLUMNS - 1)) / NUM_COLUMNS;

export default function SearchScreen({ route, navigation }) {
  const { sectionId, initialMode } = route.params || {};
  const dispatch = useDispatch();
  const activeColor = useSelector(selectActiveColor);
  const activeStore = useSelector(selectActiveStore);
  const { profile, user } = useSelector((state) => state.auth);
  const userId = user?.id || profile?.id;
  const wishlistIdSet = useSelector(selectWishlistIdSet);

  const [query, setQuery] = useState('');
  const [mode, setMode] = useState(initialMode || 'products'); // 'products' | 'stores'
  const [products, setProducts] = useState([]);
  const [stores, setStores] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  
  // Pagination
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const PAGE_SIZE = 20;

  // Sorting
  const [sortBy, setSortBy] = useState('relevance'); // relevance, price_asc, price_desc, newest
  const [showSortModal, setShowSortModal] = useState(false);

  // Trending
  const [trending, setTrending] = useState([]);
  const [loadingTrending, setLoadingTrending] = useState(true);

  // Debounce & Cancellation
  const debounceTimer = useRef(null);
  const latestRequestId = useRef(0);

  useEffect(() => {
    // Fetch trending products
    async function fetchTrending() {
      setLoadingTrending(true);
      const { data: popData } = await supabase
        .from('popular_products')
        .select('product_id')
        .eq('section_id', sectionId)
        .limit(10);
      const popIds = (popData || []).map(r => r.product_id);
      if (popIds.length > 0) {
        const popProds = await fetchCatalogProducts({ storeContext: activeStore, productIds: popIds }).then(p => sortByIdOrder(p, popIds));
        setTrending(popProds);
      }
      setLoadingTrending(false);
    }
    if (sectionId) {
      fetchTrending();
    }
  }, [sectionId]);

  // Execute search
  const performSearch = async (text, pageIndex, currentSort, currentMode, isInitial = false) => {
    const requestId = ++latestRequestId.current;
    
    if (text.trim().length < 2) {
      setProducts([]);
      setStores([]);
      setHasMore(false);
      return;
    }

    if (isInitial) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    const from = pageIndex * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    if (currentMode === 'products') {
      try {
        let nameResults = await fetchCatalogProducts({
          storeContext: activeStore,
          sectionId,
          searchQuery: text.trim(),
          limit: 200,
          sortBy: currentSort
        });

        // Query 2: Categories matching, then products in those categories
        const { data: matchingCats, error: catErr } = await supabase
          .from('categories').select('id')
          .ilike('name', `%${text.trim()}%`);
        if (catErr) console.error('Search category query error:', catErr);

        let catResults = [];
        const catIds = (matchingCats || []).map(c => c.id);
        if (catIds.length > 0) {
          catResults = await fetchCatalogProducts({
            storeContext: activeStore,
            sectionId,
            categoryId: catIds, // fetchCatalogProducts handles categoryId array properly via query.in if it's an array
            limit: 200,
            sortBy: currentSort
          });
        }

        // Merge & de-duplicate
        const merged = [...nameResults];
        const seenIds = new Set(merged.map(p => p.id));
        for (const p of catResults) {
          if (!seenIds.has(p.id)) { merged.push(p); seenIds.add(p.id); }
        }

        // Slice the merged set for the current page
        let data = merged.slice(from, to + 1);

        if (requestId === latestRequestId.current) {
          setSearchError('');
          if (isInitial) {
            setProducts(data || []);
          } else {
            setProducts(prev => [...prev, ...(data || [])]);
          }
          setHasMore(merged.length > to + 1);
          setPage(pageIndex);
        }
      } catch (error) {
        if (requestId === latestRequestId.current) {
          setSearchError('Something went wrong, try again');
          if (isInitial) setProducts([]);
        }
      }
    } else {
      let q = supabase
        .from('stores')
        .select('*, section:sections(name, theme_color)')
        .eq('status', 'approved')
        .eq('is_admin_store', false)
        .ilike('name', `%${text.trim()}%`)
        .range(from, to);
        
        if (sectionId) q = q.eq('section_id', sectionId);
      const { data, error } = await q;

      if (requestId === latestRequestId.current) {
        if (error) {
          setSearchError('Something went wrong, try again');
          if (isInitial) setStores([]);
        } else {
          setSearchError('');
          if (isInitial) {
            setStores(data || []);
          } else {
            setStores(prev => [...prev, ...(data || [])]);
          }
          setHasMore((data || []).length === PAGE_SIZE);
          setPage(pageIndex);
        }
      }
    }

    if (requestId === latestRequestId.current) {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  const handleSearchChange = (text) => {
    setQuery(text);
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }
    if (text.trim().length < 2) {
      setProducts([]);
      setStores([]);
      setHasMore(false);
      return;
    }
    setLoading(true);
    debounceTimer.current = setTimeout(() => {
      performSearch(text, 0, sortBy, mode, true);
    }, 350);
  };

  const handleSortChange = (newSort) => {
    setSortBy(newSort);
    setShowSortModal(false);
    if (query.trim().length >= 2) {
      performSearch(query, 0, newSort, mode, true);
    }
  };

  const handleModeChange = (newMode) => {
    setMode(newMode);
    setProducts([]);
    setStores([]);
    setHasMore(false);
    if (query.trim().length >= 2) {
      performSearch(query, 0, sortBy, newMode, true);
    }
  };

  const handleLoadMore = () => {
    if (!loading && !loadingMore && hasMore) {
      performSearch(query, page + 1, sortBy, mode, false);
    }
  };

  const getSortLabel = () => {
    switch(sortBy) {
      case 'price_asc': return 'Price: Low to High';
      case 'price_desc': return 'Price: High to Low';
      case 'newest': return 'Newest';
      default: return 'Relevance';
    }
  };

  const handleProductPress = useCallback((item) => {
    navigation.navigate('ProductDetail', {
      product: item,
      sectionId: item.section_id,
      storeId: item.store_id || null,
    });
  }, [navigation]);

  const handleToggleWishlist = useCallback((productId) => {
    if (userId) {
      dispatch(toggleWishlist({ userId, productId }));
    }
  }, [dispatch, userId]);

  return (
    <View style={styles.container}>
      {!activeStore.isAdminStore && (
        <View style={styles.storeBanner}>
          <Text style={styles.storeBannerText}>Shopping from: {activeStore.name}</Text>
        </View>
      )}

      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={handleSearchChange}
          placeholder={mode === 'products' ? 'Search products, categories...' : 'Search stores...'}
          placeholderTextColor={COLORS.textMuted}
          autoFocus
        />
      </View>

      <View style={styles.toggleRow}>
        <TouchableOpacity
          style={[styles.toggle, mode === 'products' && { backgroundColor: activeColor }]}
          onPress={() => handleModeChange('products')}
        >
          <Text style={[styles.toggleText, mode === 'products' && { color: COLORS.white }]}>
            Products
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.toggle, mode === 'stores' && { backgroundColor: activeColor }]}
          onPress={() => handleModeChange('stores')}
        >
          <Text style={[styles.toggleText, mode === 'stores' && { color: COLORS.white }]}>
            Stores
          </Text>
        </TouchableOpacity>
      </View>

      {/* Before you type state */}
      {query.trim().length < 2 && mode === 'products' && !loadingTrending && trending.length > 0 && (
        <View style={{ flex: 1 }}>
          <Text style={styles.trendingTitle}>Trending Now</Text>
          <FlatList
            data={trending}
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
            renderItem={({ item }) => (
              <View style={{ width: CARD_WIDTH }}>
                <ProductCard
                  product={item}
                  themeColor={activeColor}
                  isWishlisted={wishlistIdSet.has(item.id)}
                  onToggleWishlist={handleToggleWishlist}
                  onPress={handleProductPress}
                />
              </View>
            )}
          />
        </View>
      )}

      {loading && query.trim().length >= 2 && <ActivityIndicator color={activeColor} style={{ marginTop: SPACING.xl }} />}

      {searchError ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{searchError}</Text>
        </View>
      ) : query.trim().length >= 2 && !loading && mode === 'products' && (
        <>
          <View style={styles.filterContainer}>
            <TouchableOpacity style={styles.filterChip} onPress={() => setShowSortModal(true)}>
              <Text style={styles.filterChipText}>Sort: {getSortLabel()}</Text>
              <ChevronDown size={14} color={COLORS.textPrimary} />
            </TouchableOpacity>
            <View style={styles.filterChip}>
              <Text style={styles.filterChipText}>Filter</Text>
              <SlidersHorizontal size={14} color={COLORS.textPrimary} />
            </View>
          </View>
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
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.5}
            ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color={activeColor} style={{ margin: SPACING.md }} /> : null}
            ListEmptyComponent={<Text style={styles.empty}>No products found</Text>}
            renderItem={({ item }) => (
              <View style={{ width: CARD_WIDTH }}>
                <ProductCard
                  product={item}
                  themeColor={activeColor}
                  isWishlisted={wishlistIdSet.has(item.id)}
                  onToggleWishlist={handleToggleWishlist}
                  onPress={handleProductPress}
                />
              </View>
            )}
          />
        </>
      )}

      {!searchError && query.trim().length >= 2 && !loading && mode === 'stores' && (
        <FlatList
          data={stores}
          contentContainerStyle={{ padding: SPACING.lg }}
          keyExtractor={(item) => item.id}
          initialNumToRender={8}
          maxToRenderPerBatch={6}
          windowSize={5}
          removeClippedSubviews={true}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.5}
          ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color={activeColor} style={{ margin: SPACING.md }} /> : null}
          ListEmptyComponent={<Text style={styles.empty}>No stores found</Text>}
          renderItem={({ item }) => (
            <StoreCard
              store={item}
              onPress={() => navigation.navigate('StoreDetail', {
                storeId: item.id,
                name: item.name,
                sectionId: item.section_id,
              })}
            />
          )}
        />
      )}

      {/* Sort Modal */}
      <Modal visible={showSortModal} transparent animationType="slide" onRequestClose={() => setShowSortModal(false)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowSortModal(false)}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Sort By</Text>
              <TouchableOpacity onPress={() => setShowSortModal(false)}>
                <X size={24} color={COLORS.textPrimary} />
              </TouchableOpacity>
            </View>
            {['relevance', 'price_asc', 'price_desc', 'newest'].map((sortKey) => (
              <TouchableOpacity 
                key={sortKey} 
                style={styles.sortOption} 
                onPress={() => handleSortChange(sortKey)}
              >
                <Text style={[
                  styles.sortOptionText, 
                  sortBy === sortKey && { color: activeColor, fontWeight: 'bold' }
                ]}>
                  {sortKey === 'relevance' && 'Relevance'}
                  {sortKey === 'price_asc' && 'Price: Low to High'}
                  {sortKey === 'price_desc' && 'Price: High to Low'}
                  {sortKey === 'newest' && 'Newest'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  storeBanner: {
    backgroundColor: COLORS.surfaceLighter,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    borderBottomWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
  },
  storeBannerText: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  searchContainer: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.md },
  searchInput: { backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, paddingHorizontal: SPACING.lg, paddingVertical: 12, color: COLORS.textPrimary, fontSize: 15, borderWidth: 1, borderColor: COLORS.border },
  toggleRow: { flexDirection: 'row', paddingHorizontal: SPACING.lg, paddingTop: SPACING.md, gap: SPACING.sm, marginBottom: SPACING.sm },
  toggle: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, borderRadius: RADIUS.full, backgroundColor: COLORS.surfaceLight },
  toggleText: { ...FONTS.medium, fontSize: 13, color: COLORS.textSecondary },
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: SPACING.xl },
  errorText: { ...FONTS.medium, color: COLORS.danger, textAlign: 'center' },
  filterContainer: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    backgroundColor: COLORS.surface,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipText: {
    ...FONTS.bold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  trendingTitle: {
    ...FONTS.bold,
    fontSize: 16,
    color: COLORS.textPrimary,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  modalTitle: {
    ...FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  sortOption: {
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  sortOptionText: {
    ...FONTS.medium,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
});
