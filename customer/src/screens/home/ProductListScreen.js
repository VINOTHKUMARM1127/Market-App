import React, { useEffect, useState, useRef, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator, TouchableOpacity, ScrollView, Platform, RefreshControl } from 'react-native';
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
import { ChevronLeft, ChevronRight, LayoutGrid } from 'lucide-react-native';
import ImageWithFallback from '../../components/ImageWithFallback';
import { thumbnailUrl } from '../../lib/imageUtils';
import { getCategoryIcon } from '../../lib/categoryIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { fetchCatalogProducts, sortByIdOrder } from '../../lib/productHelpers';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import useRequireAuth from '../../hooks/useRequireAuth';

const GRID_PADDING = SPACING.lg;
const CARD_GAP = SPACING.sm;

export default function ProductListScreen({ route, navigation }) {
  const {
    title: initialTitle = 'Products',
    source = 'latest',
    sectionId: paramSectionId,
    categoryId: initialCategoryId,
  } = route.params || {};

  const activeSectionId = useSelector(selectActiveSectionId);
  const sectionId = paramSectionId || activeSectionId;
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

  const { actualContainerWidth, isDesktop, isTablet, showDesktopHeader, pagePadding, cardGap } = useResponsiveLayout();

  // Hierarchy: L2 (categories.parent_id null) -> L3 (sidebar) -> L4 (products). Listing fetches L3 if selected, else all of L2.
  const [l2Id, setL2Id] = useState(initialCategoryId || null);
  const [l3Id, setL3Id] = useState(null);
  const [l3List, setL3List] = useState([]);
  const currentCategoryId = l3Id || l2Id;
  const [currentTitle, setCurrentTitle] = useState(initialTitle);
  const [l2Title, setL2Title] = useState(initialTitle);

  // Resolve the incoming category (a legacy/deep-link L3 resolves up to its L2)
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!initialCategoryId) return;
      try {
        const { data: cat } = await supabase.from('categories').select('id, name, parent_id').eq('id', initialCategoryId).maybeSingle();
        if (!cat || !alive) return;
        if (cat.parent_id) {
          const { data: par } = await supabase.from('categories').select('id, name').eq('id', cat.parent_id).maybeSingle();
          if (!alive) return;
          setL2Id(cat.parent_id); setL3Id(cat.id); setL2Title(par?.name || cat.name); setCurrentTitle(cat.name);
        } else {
          setL2Id(cat.id); setL2Title(cat.name); setCurrentTitle(cat.name);
        }
      } catch { /* listing still works with the id as given */ }
    })();
    return () => { alive = false; };
  }, [initialCategoryId]);

  // L3 sidebar for the L2
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!l2Id) { setL3List([]); return; }
      try {
        // First check if currentSection has L2 with subcategories and product counts
        const l2Cat = (currentSection?.categories || []).find((c) => c.id === l2Id);
        if (l2Cat?.subcategories && l2Cat.subcategories.length > 0) {
          const nonEmpty = l2Cat.subcategories.filter((sub) => sub.product_count === undefined || sub.product_count > 0);
          if (alive) setL3List(nonEmpty);
          return;
        }

        const { data } = await supabase.from('categories').select('id, name, image_url').eq('parent_id', l2Id).eq('is_active', true).order('sort_order');
        if (alive) setL3List(data || []);
      } catch { if (alive) setL3List([]); }
    })();
    return () => { alive = false; };
  }, [l2Id, currentSection]);

  const resetList = () => { setProducts([]); setPage(0); setHasMore(true); };
  const handleSelectL3 = (cat) => {
    setL3Id(cat ? cat.id : null);
    setCurrentTitle(cat ? cat.name : l2Title);
    resetList();
  };

  // Product listing state
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [sortBy, setSortBy] = useState(source === 'popular' ? 'popular' : 'relevance');
  const [filters, setFilters] = useState({ minPrice: null, maxPrice: null, inStockOnly: false });
  const PAGE_SIZE = 20;

  const handleFilterChange = (newFilters) => {
    setFilters(newFilters);
    resetList();
  };

  const recIdsRef = useRef([]);
  const requestIdRef = useRef(0);
  const [error, setError] = useState(null);
  const insets = useSafeAreaInsets();
  const showSidebar = l3List.length > 0;
  const SIDEBAR_W = isDesktop ? 240 : isTablet ? 200 : 92;
  const GP = isDesktop ? 32 : isTablet ? 24 : GRID_PADDING;
  const CG = isDesktop ? 20 : CARD_GAP;
  const gridWidth = actualContainerWidth - (showSidebar ? SIDEBAR_W : 0);
  const cols = isDesktop ? Math.max(3, Math.floor((gridWidth - GP * 2 + CG) / (220 + CG))) : isTablet ? 3 : 2;
  const CARD_W = Math.floor((gridWidth - GP * 2 - CG * (cols - 1)) / cols);


  useEffect(() => {
    requestIdRef.current++;
    fetchProducts(0, true);
  }, [source, sectionId, currentCategoryId, userId, sortBy, filters]);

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

    try {
      let data = [];
      let serverHasMore = false;

      // 1. First try list_products RPC for standard browsing
      if (source === 'category' || source === 'latest' || source === 'popular') {
        try {
          const { data: rpcRes, error: rpcErr } = await supabase.rpc('list_products', {
            p_section_ids: sectionId ? [sectionId] : null,
            p_category_id: currentCategoryId || null,
            p_include_children: true,
            p_store_id: activeStore?.id && !activeStore.isAdminStore ? activeStore.id : null,
            p_sort: source === 'popular' ? 'popular' : sortBy,
            p_page: pageIndex + 1,
            p_limit: PAGE_SIZE,
            p_min_price: filters.minPrice,
            p_max_price: filters.maxPrice,
            p_in_stock_only: filters.inStockOnly,
          });

          if (!rpcErr && rpcRes && Array.isArray(rpcRes.items)) {
            data = rpcRes.items;
            serverHasMore = rpcRes.has_more ?? (data.length === PAGE_SIZE);
          }
        } catch {
          data = [];
        }
      }

      // 2. Fallbacks if RPC not used or empty
      if (data.length === 0 && (source === 'popular' || source === 'recommended')) {
        if (source === 'popular') {
          const { data: popData } = await supabase
            .from('popular_products')
            .select('product_id')
            .eq('section_id', sectionId)
            .range(from, to);

          const popIds = (popData || []).map((r) => r.product_id);
          if (popIds.length > 0) {
            data = await fetchCatalogProducts({ storeContext: activeStore, productIds: popIds }).then((p) =>
              sortByIdOrder(p, popIds)
            );
          }
        } else if (source === 'recommended' && userId) {
          if (pageIndex === 0) {
            const { data: recData } = await supabase
              .rpc('get_recommendations', { p_customer_id: userId, p_section_id: sectionId });
            recIdsRef.current = (recData || []).map((r) => r.product_id);
          }
          const recIds = recIdsRef.current.slice(from, from + PAGE_SIZE);
          if (recIds.length > 0) {
            data = await fetchCatalogProducts({ storeContext: activeStore, productIds: recIds }).then((p) =>
              sortByIdOrder(p, recIds)
            );
          }
        }
        serverHasMore = data.length === PAGE_SIZE;
      } else if (data.length === 0 && (source === 'category' || source === 'latest')) {
        // Fallback to fetchCatalogProducts
        data = await fetchCatalogProducts({
          storeContext: activeStore,
          categoryId: currentCategoryId,
          sectionId,
          from,
          to,
          sortBy,
        });
        serverHasMore = data.length === PAGE_SIZE;
      }

      if (currentRequestId !== requestIdRef.current) return;

      if (isInitial) {
        setProducts(data);
      } else {
        setProducts((prev) => [...prev, ...data]);
      }

      setHasMore(serverHasMore);
      setPage(pageIndex);
    } catch (err) {
      console.error('Fetch products error:', err);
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

  const wishlistIdSetRef = useRef(wishlistIdSet);
  wishlistIdSetRef.current = wishlistIdSet;

  const handleToggleWishlist = useCallback(
    async (productId) => {
      requireAuth('Sign in to save products to your wishlist.', { type: 'wishlist', productId }, () => {
        const wasWishlisted = wishlistIdSetRef.current.has(productId);
        dispatch(toggleWishlist({ userId, productId, wasWishlisted }));
      });
    },
    [dispatch, userId, requireAuth]
  );

  const handleProductPress = useCallback(
    (item) => {
      navigation.navigate('ProductDetail', {
        product: item,
        sectionId: item.section_id || sectionId,
        storeId: item.store_id || null,
        storeName: item.store_name || null,
      });
    },
    [navigation, sectionId]
  );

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

  const accent = COLORS.brand;
  const wide = isDesktop || isTablet;

  // L3 section grouping when viewing full L2 (l3Id is null and we have L3 subcategories)
  const isL2Overview = !l3Id && l3List.length > 0;
  const l3Sections = isL2Overview
    ? l3List.map((l3) => {
        const matchingProds = products.filter((p) => p.category_id === l3.id);
        return { ...l3, items: matchingProds };
      }).filter((sec) => sec.items.length > 0)
    : [];

  // Remaining products not assigned to any specific L3 in the list
  const unassignedProds = isL2Overview
    ? products.filter((p) => !l3List.some((l3) => l3.id === p.category_id))
    : [];

  return (
    <View style={styles.container}>
      <ActiveStoreBanner />

      {/* Sticky header: back + title + breadcrumbs */}
      <View style={[styles.topBar, { paddingTop: showDesktopHeader ? 12 : insets.top + 8 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} accessibilityLabel="Back">
          <ChevronLeft size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.topTitle} numberOfLines={1}>{currentTitle}</Text>
          {(currentGroup || currentSection) && (
            <Text style={styles.topSub} numberOfLines={1}>
              {[currentSection?.name, l2Title !== currentTitle ? l2Title : null, l3Id ? currentTitle : null].filter(Boolean).join(' › ')}
            </Text>
          )}
        </View>
      </View>

      {/* Mobile Horizontal L3 Selector Bar */}
      {!wide && showSidebar && (
        <View style={styles.mobileL3Container}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mobileL3Scroll}>
            {[{ id: null, name: 'All' }, ...l3List].map((c) => {
              const on = (c.id || null) === (l3Id || null);
              return (
                <TouchableOpacity
                  key={c.id || 'all'}
                  onPress={() => handleSelectL3(c.id ? c : null)}
                  activeOpacity={0.75}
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
        onFilterChange={handleFilterChange}
      />

      <View style={{ flex: 1, flexDirection: 'row' }}>
        {wide && showSidebar && (
          <ScrollView style={[styles.sidebar, { width: SIDEBAR_W }]} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 8 }}>
            {[{ id: null, name: 'All', image_url: null }, ...l3List].map((c) => {
              const on = (c.id || null) === (l3Id || null);
              const Icon = c.id ? getCategoryIcon(c.name) : LayoutGrid;
              return (
                <TouchableOpacity key={c.id || 'all'} onPress={() => handleSelectL3(c.id ? c : null)} activeOpacity={0.75}
                  accessibilityRole="button" accessibilityState={{ selected: on }}
                  style={[styles.sideItem, styles.sideItemWide, on && { backgroundColor: '#E8F5EA', borderLeftColor: accent }]}>
                  <View style={[styles.sideIcon, on && { backgroundColor: '#fff', borderColor: accent }]}>
                    {c.image_url
                      ? <ImageWithFallback uri={thumbnailUrl(c.image_url, 80, 80)} style={{ width: 26, height: 26 }} />
                      : <Icon size={20} color={on ? accent : COLORS.textSecondary} strokeWidth={2} />}
                  </View>
                  <Text style={[styles.sideText, { textAlign: 'left', flex: 1 }, on && { color: accent, ...FONTS.bold }]} numberOfLines={3}>{c.name}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {isL2Overview && l3Sections.length > 0 ? (
          // Requirement 5: Display products organized into clearly labelled L3 sections
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: GP, paddingVertical: SPACING.md, paddingBottom: 140 }}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={accent} />}
          >
            {l3Sections.map((sec) => (
              <View key={sec.id} style={styles.l3SectionWrapper}>
                <View style={styles.l3SectionHeader}>
                  <View style={styles.l3HeaderTitleRow}>
                    <Text style={styles.l3SectionTitle}>{sec.name}</Text>
                    <Text style={styles.l3SectionCount}>({sec.items.length})</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleSelectL3(sec)}
                    style={styles.l3ViewAllBtn}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.l3ViewAllText, { color: accent }]}>View All</Text>
                    <ChevronRight size={14} color={accent} strokeWidth={2.4} />
                  </TouchableOpacity>
                </View>

                <View style={[styles.l3ProductGrid, { gap: CG }]}>
                  {sec.items.slice(0, cols * 2).map((item, idx) => (
                    <View key={item.id} style={{ width: CARD_W }}>
                      <ProductCard
                        product={item}
                        themeColor={accent}
                        index={idx}
                        isWishlisted={wishlistIdSet.has(item.id)}
                        onToggleWishlist={handleToggleWishlist}
                        onPress={handleProductPress}
                      />
                    </View>
                  ))}
                </View>
              </View>
            ))}

            {unassignedProds.length > 0 && (
              <View style={styles.l3SectionWrapper}>
                <View style={styles.l3SectionHeader}>
                  <Text style={styles.l3SectionTitle}>More in {l2Title}</Text>
                </View>
                <View style={[styles.l3ProductGrid, { gap: CG }]}>
                  {unassignedProds.map((item, idx) => (
                    <View key={item.id} style={{ width: CARD_W }}>
                      <ProductCard
                        product={item}
                        themeColor={accent}
                        index={idx}
                        isWishlisted={wishlistIdSet.has(item.id)}
                        onToggleWishlist={handleToggleWishlist}
                        onPress={handleProductPress}
                      />
                    </View>
                  ))}
                </View>
              </View>
            )}
          </ScrollView>
        ) : (
          // Dedicated Single L3 / Standard Product Grid
          <FlatList
            style={{ flex: 1 }}
            data={products}
            key={`grid-${cols}-${showSidebar && wide}`}
            numColumns={cols}
            contentContainerStyle={{ paddingHorizontal: GP, paddingVertical: SPACING.md, paddingBottom: 140 }}
            columnWrapperStyle={{ gap: CG, marginBottom: CG, justifyContent: 'flex-start' }}
            keyExtractor={(item) => item.id}
            initialNumToRender={8}
            maxToRenderPerBatch={6}
            windowSize={5}
            ListEmptyComponent={<Text style={styles.empty}>No products found in this category</Text>}
            refreshing={refreshing}
            onRefresh={onRefresh}
            onEndReached={onLoadMore}
            onEndReachedThreshold={0.5}
            ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color={accent} style={{ margin: SPACING.md }} /> : null}
            renderItem={({ item, index }) => (
              <View style={{ width: CARD_W }}>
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
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.bg },
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: SPACING.lg, paddingBottom: 8, backgroundColor: '#fff' },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.borderLight, alignItems: 'center', justifyContent: 'center' },
  topTitle: { ...FONTS.bold, fontSize: 18, color: COLORS.textPrimary },
  topSub: { ...FONTS.medium, fontSize: 11, color: COLORS.textMuted, marginTop: 1 },
  sidebar: { flexGrow: 0, flexShrink: 0, backgroundColor: '#F7FAF8', borderRightWidth: 1, borderRightColor: COLORS.borderLight },
  sideItem: { paddingVertical: 12, paddingHorizontal: 6, borderLeftWidth: 3, borderLeftColor: 'transparent', alignItems: 'center', gap: 6 },
  sideItemWide: { flexDirection: 'row', paddingHorizontal: 12, gap: 10 },
  sideIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.borderLight, alignItems: 'center', justifyContent: 'center' },
  sideText: { ...FONTS.medium, fontSize: 11, color: COLORS.textSecondary, lineHeight: 14, textAlign: 'center' },
  breadcrumbBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    flexWrap: 'wrap',
    gap: 6,
  },
  breadcrumbItem: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.textSecondary,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  breadcrumbActive: {
    ...FONTS.bold,
  },
  siblingRow: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xs,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    gap: SPACING.sm,
    alignItems: 'center',
  },
  siblingChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  siblingChipText: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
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
  l3SectionWrapper: {
    marginBottom: 28,
  },
  l3SectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  l3HeaderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  l3SectionTitle: {
    fontFamily: 'PlusJakartaSans_800ExtraBold',
    fontSize: 17,
    letterSpacing: -0.3,
    color: COLORS.textPrimary,
  },
  l3SectionCount: {
    ...FONTS.regular,
    fontSize: 13,
    color: COLORS.textMuted,
  },
  l3ViewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
    paddingHorizontal: 6,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  l3ViewAllText: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 13,
  },
  l3ProductGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});

