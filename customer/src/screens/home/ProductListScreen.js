import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity, ScrollView, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import {
  selectActiveColor,
  selectActiveSectionId,
  selectGroups,
  selectSections,
} from '../../store/slices/themeSlice';
import { selectActiveStore } from '../../store/slices/storeContextSlice';
import { selectWishlistIdSet, toggleWishlist } from '../../store/slices/wishlistSlice';
import ProductCard from '../../components/ProductCard';
import ProductGridSkeleton from '../../components/ProductGridSkeleton';
import SortFilterBar from '../../components/SortFilterBar';
import ActiveStoreBanner from '../../components/ActiveStoreBanner';
import { ChevronLeft, LayoutGrid, Search } from 'lucide-react-native';
import ImageWithFallback from '../../components/ImageWithFallback';
import { thumbnailUrl } from '../../lib/imageUtils';
import { getCategoryIcon } from '../../lib/categoryIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { fetchCatalogProducts, sortByIdOrder } from '../../lib/productHelpers';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import useRequireAuth from '../../hooks/useRequireAuth';

const PAGE_SIZE = 20;

export default function ProductListScreen({ route, navigation }) {
  useCustomerLanguage();
  const {
    title: initialTitle = 'Products',
    source: sourceParam,
    sectionId: paramSectionId,
    categoryId: initialCategoryId,
    subcategoryId,
  } = route.params || {};

  const activeSectionId = useSelector(selectActiveSectionId);
  const source = sourceParam || (initialCategoryId ? 'category' : 'latest');
  const [category, setCategory] = useState(null);
  const categoryInfo = category?.routeId === initialCategoryId ? category : null;
  const sectionId = categoryInfo?.sectionId || paramSectionId || (initialCategoryId ? null : activeSectionId);
  const dispatch = useDispatch();
  const activeColor = useSelector(selectActiveColor);
  const activeStore = useSelector(selectActiveStore);
  const groups = useSelector(selectGroups);
  const sections = useSelector(selectSections);

  // Hierarchy lookup
  const currentSection = sections.find((s) => s.id === sectionId);
  const currentGroup = groups.find((g) => g.id === currentSection?.group_id);

  const { profile, user } = useSelector((state) => state.auth);
  const userId = user?.id || profile?.id;
  const requireAuth = useRequireAuth();
  const wishlistIdSet = useSelector(selectWishlistIdSet);

  const { width, actualContainerWidth, isDesktop, isTablet, showDesktopHeader, pagePadding, cardGap } = useResponsiveLayout();

  const l2Id = categoryInfo?.id || initialCategoryId;
  const l3Id = subcategoryId || categoryInfo?.legacySubcategoryId || null;
  const [rail, setRail] = useState(null);
  const catalogSubcategories = currentSection?.categories?.find((entry) => entry.id === l2Id)?.subcategories;
  const l3List = catalogSubcategories?.length ? catalogSubcategories : (rail && rail.categoryId === l2Id ? rail.items : []);
  const currentCategoryId = l3Id || l2Id;
  const currentTitle = l3List.find((entry) => entry.id === l3Id)?.name || categoryInfo?.name || initialTitle;

  useEffect(() => {
    if (!initialCategoryId) return;
    let active = true;
    async function loadCategory() {
      const { data } = await supabase.from('categories')
        .select('id, name, parent_id, section_id')
        .eq('id', initialCategoryId).eq('is_active', true).maybeSingle();
      if (!active || !data) return;
      const parent = data.parent_id
        ? await supabase.from('categories').select('name').eq('id', data.parent_id).maybeSingle()
        : null;
      if (active) {
        setCategory({
          routeId: initialCategoryId,
          id: data.parent_id || data.id,
          name: parent?.data?.name || data.name,
          sectionId: data.section_id,
          legacySubcategoryId: data.parent_id ? data.id : null,
        });
      }
    }
    loadCategory();
    return () => { active = false; };
  }, [initialCategoryId]);

  useEffect(() => {
    if (!l2Id || catalogSubcategories?.length) return;
    let active = true;
    supabase.from('categories').select('id, name, image_url').eq('parent_id', l2Id)
      .eq('is_active', true).order('sort_order').then(({ data }) => {
        if (active) setRail({ categoryId: l2Id, items: data || [] });
      });
    return () => { active = false; };
  }, [l2Id, catalogSubcategories]);

  function handleSelectL3(entry) {
    if (!entry) {
      navigation.setParams({ subcategoryId: undefined, categoryId: l2Id });
      return;
    }
    navigation.setParams({ subcategoryId: entry.id });
  }

  // Product listing state
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [sortBy, setSortBy] = useState(source === 'popular' ? 'popular' : 'relevance');
  const [filters, setFilters] = useState({ minPrice: null, maxPrice: null, inStockOnly: false });

  const recIdsRef = useRef([]);
  const requestIdRef = useRef(0);
  const loadingPageRef = useRef(false);
  const [error, setError] = useState(null);
  const insets = useSafeAreaInsets();
  const wide = isDesktop || isTablet;
  const hasSubcategories = l3List.length > 0;
  const showSidebar = hasSubcategories && width >= 360;
  const sidebarWidth = wide ? (isDesktop ? 226 : 168) : 78;
  const gridPadding = showSidebar && !wide ? 8 : pagePadding;
  const gridWidth = actualContainerWidth - (showSidebar ? sidebarWidth : 0);
  const cols = isDesktop ? Math.max(3, Math.floor((gridWidth - gridPadding * 2 + cardGap) / (220 + cardGap))) : isTablet ? 3 : 2;
  const cardWidth = Math.max(0, Math.floor((gridWidth - gridPadding * 2 - cardGap * (cols - 1)) / cols));

  const fetchProducts = useCallback(async (pageIndex = 0, refreshRequested = false) => {
    const isInitial = pageIndex === 0;
    if (!isInitial && loadingPageRef.current) return;

    const requestId = ++requestIdRef.current;
    loadingPageRef.current = true;
    if (isInitial) {
      setLoading(true);
      setLoadingMore(false);
      if (!refreshRequested) setProducts([]);
      setError(null);
    } else {
      setError(null);
      setLoadingMore(true);
    }

    const from = pageIndex * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    async function loadPage() {
      if (source === 'category' || source === 'latest' || source === 'popular') {
        const { data, error: rpcError } = await supabase.rpc('list_products', {
          p_section_ids: sectionId ? [sectionId] : null,
          p_category_id: currentCategoryId || null,
          p_include_children: true,
          p_store_id: activeStore?.id && !activeStore.isAdminStore ? activeStore.id : null,
          p_sort: sortBy,
          p_page: pageIndex + 1,
          p_limit: PAGE_SIZE,
          p_min_price: filters.minPrice,
          p_max_price: filters.maxPrice,
          p_in_stock_only: filters.inStockOnly,
        });

        if (!rpcError && Array.isArray(data?.items)) {
          return { items: data.items, hasMore: data.has_more ?? (data.items.length === PAGE_SIZE) };
        }
        // Older catalog deployments can still serve unfiltered product lists.
        if (rpcError?.code !== 'PGRST202' || filters.minPrice != null || filters.maxPrice != null || filters.inStockOnly) {
          throw rpcError || new Error(translate("Invalid catalog response"));
        }
      }

      if (source === 'category' || source === 'latest') {
        const items = await fetchCatalogProducts({
          storeContext: activeStore, categoryId: currentCategoryId, sectionId, from, to, sortBy,
        });
        return { items, hasMore: items.length === PAGE_SIZE };
      }

      let ids = [];
      let hasMore = false;
      if (source === 'popular') {
        let query = supabase.from('popular_products').select('product_id').range(from, to);
        if (sectionId) query = query.eq('section_id', sectionId);
        const { data, error } = await query;
        if (error) throw error;
        ids = (data || []).map((row) => row.product_id);
        hasMore = ids.length === PAGE_SIZE;
      } else if (source === 'recommended' && userId) {
        let recommendationIds = recIdsRef.current;
        if (isInitial) {
          const { data, error } = await supabase.rpc('get_recommendations', {
            p_customer_id: userId, p_section_id: sectionId,
          });
          if (error) throw error;
          recommendationIds = (data || []).map((row) => row.product_id);
          if (requestId === requestIdRef.current) recIdsRef.current = recommendationIds;
        }
        ids = recommendationIds.slice(from, to + 1);
        hasMore = to + 1 < recommendationIds.length;
      }

      const items = ids.length ? await fetchCatalogProducts({ storeContext: activeStore, productIds: ids, sectionId }) : [];
      return { items: sortByIdOrder(items, ids), hasMore };
    }

    try {
      const result = await withTimeout(loadPage());
      if (requestId !== requestIdRef.current) return;
      setProducts((previous) => isInitial ? result.items : [...previous, ...result.items]);
      setHasMore(result.hasMore);
      setPage(pageIndex);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      console.warn('Fetch products failed:', err);
      setError({ pageIndex, message: isInitial ? translate("Unable to load products.") : translate("Unable to load more products.") });
    } finally {
      if (requestId === requestIdRef.current) {
        loadingPageRef.current = false;
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    }
  }, [source, sectionId, currentCategoryId, activeStore, userId, sortBy, filters]);

  useEffect(() => {
    fetchProducts();
    return () => { requestIdRef.current++; };
  }, [fetchProducts]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchProducts(0, true);
  };

  const onLoadMore = () => {
    if (!loadingPageRef.current && !loading && hasMore && !error) {
      fetchProducts(page + 1);
    }
  };

  const wishlistIdSetRef = useRef(wishlistIdSet);
  wishlistIdSetRef.current = wishlistIdSet;

  const handleToggleWishlist = useCallback(
    async (productId) => {
      requireAuth(translate("Sign in to save products to your wishlist."), { type: 'wishlist', productId }, () => {
        const wasWishlisted = wishlistIdSetRef.current.has(productId);
        dispatch(toggleWishlist({ userId, productId, wasWishlisted }));
      });
    },
    [dispatch, userId, requireAuth]
  );

  const handleProductPress = useCallback(
    (item) => {
      navigation.navigate('ProductDetail', {
        id: item.id,
        storeId: item.store_id || undefined,
      });
    },
    [navigation]
  );

  const accent = COLORS.brand;

  return (
    <View style={styles.container}>
      <ActiveStoreBanner />

      {/* Sticky header: back + title + breadcrumbs */}
      <View style={[styles.topBar, { paddingTop: showDesktopHeader ? 12 : insets.top + 8 }]}>
        <TouchableOpacity onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('CategoriesTab', { screen: 'AllCategories' })}
          style={styles.backBtn} accessibilityRole="button" accessibilityLabel={translate("Back")}>
          <ChevronLeft size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <View style={styles.gridBody}>
          <Text style={styles.topTitle} numberOfLines={1}>{currentTitle}</Text>
          {(currentGroup || currentSection) && (
            <Text style={styles.topSub} numberOfLines={1}>
              {[currentSection?.name, l3Id ? categoryInfo?.name : null].filter(Boolean).join(' › ')}
            </Text>
          )}
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={translate("Search products")} style={styles.backBtn}
          onPress={() => navigation.navigate('HomeTab', { screen: 'Search' })}>
          <Search size={19} color={COLORS.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* On compact phones the rail becomes a horizontal selector. */}
      {!showSidebar && hasSubcategories && (
        <View style={styles.mobileL3Container}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mobileL3Scroll}>
            {[{ id: null, name: 'All' }, ...l3List].map((c) => {
              const on = (c.id || null) === (l3Id || null);
              return (
                <TouchableOpacity
                  key={c.id || 'all'}
                  onPress={() => handleSelectL3(c.id ? c : null)}
                  activeOpacity={0.75}
                  accessibilityRole="button" aria-pressed={on}
                  style={[styles.mobileL3Chip, on && { backgroundColor: accent, borderColor: accent }]}
                >
                  <Text style={[styles.mobileL3ChipText, on && { color: '#fff', ...FONTS.bold }]}>
                    {c.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      <SortFilterBar
        sortBy={sortBy}
        onSortChange={setSortBy}
        themeColor={accent}
        filters={filters}
        onFilterChange={setFilters}
      />

      <View style={{ flex: 1, flexDirection: 'row' }}>
        {showSidebar && (
          <ScrollView style={[styles.sidebar, { width: sidebarWidth }]} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 8, paddingBottom: 16 }}>
            {[{ id: null, name: 'All', image_url: null }, ...l3List].map((c) => {
              const on = (c.id || null) === (l3Id || null);
              const Icon = c.id ? getCategoryIcon(c.name) : LayoutGrid;
              return (
                <TouchableOpacity key={c.id || 'all'} onPress={() => handleSelectL3(c.id ? c : null)} activeOpacity={0.75}
                  accessibilityRole="button" aria-pressed={on}
                  style={[styles.sideItem, wide && styles.sideItemWide, on && { backgroundColor: '#E8F5EA', borderLeftColor: accent }]}>
                  <View style={[styles.sideIcon, on && { backgroundColor: '#fff', borderColor: accent }]}>
                    {c.image_url
                      ? <ImageWithFallback uri={thumbnailUrl(c.image_url, 80, 80)} style={{ width: 26, height: 26 }} />
                      : <Icon size={20} color={on ? accent : COLORS.textSecondary} strokeWidth={2} />}
                  </View>
                  <Text style={[styles.sideText, wide && { textAlign: 'left', flex: 1 }, on && { color: accent, ...FONTS.bold }]} numberOfLines={3}>{c.name}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {loading && !refreshing ? (
          <ScrollView style={styles.gridBody} showsVerticalScrollIndicator={false}>
            <ProductGridSkeleton count={cols * 2} cardWidth={cardWidth} horizontalPadding={gridPadding} bottomPadding={24} />
          </ScrollView>
        ) : error?.pageIndex === 0 ? (
          <View style={styles.center}>
            <Text style={[styles.empty, { color: COLORS.danger }]}>{error.message}</Text>
            <TouchableOpacity style={[styles.retryButton, { backgroundColor: activeColor }]} onPress={() => fetchProducts()}>
              <Text style={styles.retryText}>{translate("Retry")}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            style={styles.gridBody}
            data={products}
            key={`grid-${cols}-${showSidebar}`}
            numColumns={cols}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: gridPadding, paddingTop: 12, paddingBottom: 24 }}
            columnWrapperStyle={{ gap: cardGap, marginBottom: cardGap, justifyContent: 'flex-start' }}
            keyExtractor={(item) => item.id}
            initialNumToRender={8}
            maxToRenderPerBatch={6}
            windowSize={5}
            ListEmptyComponent={<Text style={styles.empty}>{translate("No products found in this category")}</Text>}
            refreshing={refreshing}
            onRefresh={onRefresh}
            onEndReached={onLoadMore}
            onEndReachedThreshold={0.5}
            ListFooterComponent={loadingMore ? <ProductGridSkeleton count={cols} cardWidth={cardWidth} horizontalPadding={0} topPadding={0} label={translate("Loading more products")} /> : error ? (
              <TouchableOpacity style={styles.pageRetry} onPress={() => fetchProducts(error.pageIndex)}>
                <Text style={[styles.empty, { color: COLORS.danger }]}>{error.message} {translate("Tap to retry.")}</Text>
              </TouchableOpacity>
            ) : null}
            renderItem={({ item, index }) => (
              <View style={{ width: cardWidth }}>
                <ProductCard
                  product={item}
                  themeColor={accent}
                  index={index}
                  isWishlisted={wishlistIdSet.has(item.id)}
                  onToggleWishlist={handleToggleWishlist}
                  onPress={handleProductPress}
                />
              </View>
            )}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  gridBody: { flex: 1, minWidth: 0 },
  retryButton: { paddingHorizontal: SPACING.xl, paddingVertical: SPACING.sm, borderRadius: RADIUS.md },
  retryText: { color: COLORS.white, ...FONTS.medium },
  pageRetry: { alignSelf: 'center' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.bg },
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: SPACING.lg, paddingBottom: 8, backgroundColor: '#fff' },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.borderLight, alignItems: 'center', justifyContent: 'center' },
  topTitle: { ...FONTS.bold, fontSize: 18, color: COLORS.textPrimary },
  topSub: { ...FONTS.medium, fontSize: 11, color: COLORS.textMuted, marginTop: 1 },
  sidebar: { flexGrow: 0, flexShrink: 0, backgroundColor: '#F7FAF8', borderRightWidth: 1, borderRightColor: COLORS.borderLight },
  sideItem: { paddingVertical: 12, paddingHorizontal: 4, borderLeftWidth: 3, borderLeftColor: 'transparent', alignItems: 'center', gap: 4 },
  sideItemWide: { flexDirection: 'row', paddingHorizontal: 12, gap: 10 },
  sideIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.borderLight, alignItems: 'center', justifyContent: 'center' },
  sideText: { ...FONTS.medium, flexShrink: 1, fontSize: 11, color: COLORS.textSecondary, lineHeight: 14, textAlign: 'center' },
  mobileL3Container: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    paddingVertical: 8,
  },
  mobileL3Scroll: {
    paddingHorizontal: SPACING.lg,
    gap: 8,
  },
  mobileL3Chip: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#F3F6F4',
    borderWidth: 1,
    borderColor: '#DFE5E1',
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  mobileL3ChipText: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
});
