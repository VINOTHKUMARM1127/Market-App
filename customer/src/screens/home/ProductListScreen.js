import React, { useEffect, useState, useRef, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator, TouchableOpacity, ScrollView, Platform } from 'react-native';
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
import { ChevronRight } from 'lucide-react-native';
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

  const { profile, user } = useSelector((state) => state.auth);
  const userId = user?.id || profile?.id;
  const requireAuth = useRequireAuth();
  const wishlistIdSet = useSelector(selectWishlistIdSet);

  const { numColumns, actualContainerWidth, desktopCardWidth, isWeb, isDesktop, isTablet } = useResponsiveLayout();
  const CARD_WIDTH = (isWeb && (isDesktop || isTablet))
    ? desktopCardWidth
    : (actualContainerWidth - GRID_PADDING * 2 - CARD_GAP * (numColumns - 1)) / numColumns;

  // Active Category & Sibling state
  const [currentCategoryId, setCurrentCategoryId] = useState(initialCategoryId || null);
  const [categoryInfo, setCategoryInfo] = useState(null);
  const [parentCategory, setParentCategory] = useState(null);
  const [siblingCategories, setSiblingCategories] = useState([]);

  // Product listing state
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [sortBy, setSortBy] = useState(source === 'popular' ? 'popular' : 'relevance');
  const PAGE_SIZE = 20;

  const recIdsRef = useRef([]);
  const requestIdRef = useRef(0);
  const [error, setError] = useState(null);

  // Hierarchy lookup
  const currentSection = sections.find((s) => s.id === sectionId);
  const currentGroup = groups.find((g) => g.id === currentSection?.group_id);

  // Fetch category hierarchy and sibling chips
  useEffect(() => {
    async function loadCategoryHierarchy() {
      if (!currentCategoryId) {
        setCategoryInfo(null);
        setParentCategory(null);
        setSiblingCategories([]);
        return;
      }
      try {
        const { data: cat } = await supabase
          .from('categories')
          .select('id, name, parent_id, section_id, item_type')
          .eq('id', currentCategoryId)
          .maybeSingle();

        if (!cat) return;
        setCategoryInfo(cat);

        if (cat.parent_id) {
          const [parentRes, sibsRes] = await Promise.all([
            supabase.from('categories').select('id, name').eq('id', cat.parent_id).maybeSingle(),
            supabase.from('categories').select('id, name').eq('parent_id', cat.parent_id).eq('is_active', true).order('sort_order'),
          ]);
          setParentCategory(parentRes.data || null);
          setSiblingCategories(sibsRes.data || []);
        } else {
          setParentCategory(null);
          // If parent is null, get child subcategories or sibling top categories
          const [sibsRes, childrenRes] = await Promise.all([
            supabase.from('categories').select('id, name').eq('section_id', cat.section_id).is('parent_id', null).eq('is_active', true).order('sort_order'),
            supabase.from('categories').select('id, name').eq('parent_id', cat.id).eq('is_active', true).order('sort_order'),
          ]);
          const children = childrenRes.data || [];
          setSiblingCategories(children.length > 0 ? children : (sibsRes.data || []));
        }
      } catch {
        // Safe fallback
      }
    }
    loadCategoryHierarchy();
  }, [currentCategoryId]);

  const handleSwitchCategory = (catId, catName) => {
    setCurrentCategoryId(catId);
    setCurrentTitle(catName);
    setProducts([]);
    setPage(0);
    setHasMore(true);
  };

  useEffect(() => {
    requestIdRef.current++;
    fetchProducts(0, true);
  }, [source, sectionId, currentCategoryId, userId, sortBy]);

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

  return (
    <View style={styles.container}>
      <ActiveStoreBanner />

      {/* ─── Breadcrumb Navigation ─── */}
      <View style={styles.breadcrumbBar}>
        {currentGroup && (
          <>
            <TouchableOpacity onPress={() => navigation.navigate('Home')}>
              <Text style={styles.breadcrumbItem}>{currentGroup.name}</Text>
            </TouchableOpacity>
            <ChevronRight size={12} color={COLORS.textMuted} />
          </>
        )}
        {currentSection && (
          <>
            <Text style={styles.breadcrumbItem}>{currentSection.name}</Text>
            {(parentCategory || categoryInfo) && <ChevronRight size={12} color={COLORS.textMuted} />}
          </>
        )}
        {parentCategory && (
          <>
            <TouchableOpacity onPress={() => handleSwitchCategory(parentCategory.id, parentCategory.name)}>
              <Text style={styles.breadcrumbItem}>{parentCategory.name}</Text>
            </TouchableOpacity>
            <ChevronRight size={12} color={COLORS.textMuted} />
          </>
        )}
        {categoryInfo ? (
          <Text style={[styles.breadcrumbItem, styles.breadcrumbActive, { color: activeColor }]}>
            {categoryInfo.name}
          </Text>
        ) : (
          <Text style={[styles.breadcrumbItem, styles.breadcrumbActive, { color: activeColor }]}>
            {initialTitle}
          </Text>
        )}
      </View>

      {/* ─── Sibling Subcategory Chips Row ─── */}
      {siblingCategories.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.siblingRow}
        >
          {siblingCategories.map((sib) => {
            const isCurrent = sib.id === currentCategoryId;
            return (
              <TouchableOpacity
                key={sib.id}
                onPress={() => handleSwitchCategory(sib.id, sib.name)}
                style={[
                  styles.siblingChip,
                  isCurrent && { backgroundColor: activeColor, borderColor: activeColor },
                ]}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.siblingChipText,
                    isCurrent && { color: COLORS.white, ...FONTS.bold },
                  ]}
                >
                  {sib.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* ─── Sort and Filter Bar ─── */}
      <SortFilterBar sortBy={sortBy} onSortChange={setSortBy} themeColor={activeColor} />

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
        ListEmptyComponent={<Text style={styles.empty}>No products found in this category</Text>}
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
});

