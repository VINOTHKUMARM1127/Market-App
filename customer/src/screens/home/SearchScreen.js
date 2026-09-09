import React, { useState, useCallback, useRef, useEffect } from 'react';
import { View, Text, TextInput, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, Modal } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import ProductCard from '../../components/ProductCard';
import StoreCard from '../../components/StoreCard';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { ChevronDown, SlidersHorizontal, X } from 'lucide-react-native';

export default function SearchScreen({ route, navigation }) {
  const { sectionId } = route.params || {};
  const activeColor = useSelector(selectActiveColor);

  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('products'); // 'products' | 'stores'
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
        const { data: popFull } = await supabase
          .from('products')
          .select('*, variants:product_variants(*)')
          .in('id', popIds)
          .eq('is_active', true);
        setTrending(popFull || []);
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
      // Query 1: Products matching by name
      let q1 = supabase.from('products').select('*, category:categories(name)')
        .eq('is_active', true)
        .ilike('name', `%${text.trim()}%`)
        .range(from, to);
        
      if (sectionId) q1 = q1.eq('section_id', sectionId);
      
      if (currentSort === 'price_asc') q1 = q1.order('price', { ascending: true });
      else if (currentSort === 'price_desc') q1 = q1.order('price', { ascending: false });
      else if (currentSort === 'newest') q1 = q1.order('created_at', { ascending: false });

      const { data: nameResults, error: nameErr } = await q1;
      if (nameErr) console.error('Search name query error:', nameErr);

      // Query 2: Categories matching, then products in those categories
      const { data: matchingCats, error: catErr } = await supabase
        .from('categories').select('id')
        .ilike('name', `%${text.trim()}%`);
      if (catErr) console.error('Search category query error:', catErr);

      let catResults = [];
      const catIds = (matchingCats || []).map(c => c.id);
      if (catIds.length > 0) {
        let q2 = supabase.from('products').select('*, category:categories(name)')
          .eq('is_active', true)
          .in('category_id', catIds)
          .range(from, to);
          
        if (sectionId) q2 = q2.eq('section_id', sectionId);
        
        if (currentSort === 'price_asc') q2 = q2.order('price', { ascending: true });
        else if (currentSort === 'price_desc') q2 = q2.order('price', { ascending: false });
        else if (currentSort === 'newest') q2 = q2.order('created_at', { ascending: false });
        
        const { data: catProds, error: catProdErr } = await q2;
        if (catProdErr) console.error('Search cat products error:', catProdErr);
        catResults = catProds || [];
      }

      // Merge & de-duplicate
      const merged = [...(nameResults || [])];
      const seenIds = new Set(merged.map(p => p.id));
      for (const p of catResults) {
        if (!seenIds.has(p.id)) { merged.push(p); seenIds.add(p.id); }
      }
      
      // Query 3: Store products matching by name
      let q1b = supabase.from('store_products')
        .select('store_id, price, mrp, product:products(*, category:categories(name))')
        .eq('is_available', true)
        .ilike('product.name', `%${text.trim()}%`)
        .range(from, to);
        
      const { data: spData } = await q1b;
      
      if (spData && spData.length > 0) {
        for (const sp of spData) {
           if (sp.product) {
              const spProduct = { ...sp.product, price: sp.price, mrp: sp.mrp, store_id: sp.store_id };
              // We allow duplicates here if the same product is in multiple stores,
              // but we need a unique key.
              merged.push(spProduct);
           }
        }
      }

      let data = merged;
      const error = nameErr || catErr;

      if (requestId === latestRequestId.current) {
        if (error) {
          setSearchError('Something went wrong, try again');
          if (isInitial) setProducts([]);
        } else {
          setSearchError('');
          if (isInitial) {
            setProducts(data || []);
          } else {
            setProducts(prev => [...prev, ...(data || [])]);
          }
          // Note: Pagination logic is harder with merged queries. 
          // We'll set hasMore false for simplicity here if it's less than page size.
          setHasMore((data || []).length === PAGE_SIZE);
          setPage(pageIndex);
        }
      }
    } else {
      let q = supabase
        .from('stores')
        .select('*, section:sections(name, theme_color)')
        .eq('status', 'approved')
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

  return (
    <View style={styles.container}>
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
            contentContainerStyle={{ padding: SPACING.md }}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <View style={{ width: '50%', padding: SPACING.xs }}>
                <ProductCard
                  product={item}
                  themeColor={activeColor}
                  onPress={() => navigation.navigate('ProductDetail', {
                    product: item,
                    sectionId: item.section_id,
                    storeId: item.store_id || null,
                  })}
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
            contentContainerStyle={{ padding: SPACING.md }}
            keyExtractor={(item, index) => `${item.id}-${index}`}
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.5}
            ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color={activeColor} style={{ margin: SPACING.md }} /> : null}
            ListEmptyComponent={<Text style={styles.empty}>No products found</Text>}
            renderItem={({ item }) => (
              <View style={{ width: '50%', padding: SPACING.xs }}>
                <ProductCard
                  product={item}
                  themeColor={activeColor}
                  onPress={() => navigation.navigate('ProductDetail', {
                    product: item,
                    sectionId: item.section_id,
                    storeId: item.store_id || null,
                  })}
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
          keyExtractor={(item, index) => `${item.id}-${index}`}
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
