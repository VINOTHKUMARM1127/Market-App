import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ScrollView,
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor, selectGroups, selectSections } from '../../store/slices/themeSlice';
import { selectActiveStore } from '../../store/slices/storeContextSlice';
import { selectWishlistIdSet, toggleWishlist } from '../../store/slices/wishlistSlice';
import ProductCard from '../../components/ProductCard';
import ProductGridSkeleton from '../../components/ProductGridSkeleton';
import StoreCard, { StoreListSkeleton } from '../../components/StoreCard';
import ActiveStoreBanner from '../../components/ActiveStoreBanner';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { ChevronDown, SlidersHorizontal, X, Layers } from 'lucide-react-native';
import { getSectionIcon } from '../../lib/sectionIcons';
import { fetchCatalogProducts, sortByIdOrder } from '../../lib/productHelpers';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import useRequireAuth from '../../hooks/useRequireAuth';

const pagePadding = SPACING.lg;
const cardGap = SPACING.sm;

export default function SearchScreen({ route, navigation }) {
  useCustomerLanguage();
  const { sectionId: initialSectionId, initialMode } = route.params || {};
  const dispatch = useDispatch();
  const activeColor = useSelector(selectActiveColor);
  const groups = useSelector(selectGroups);
  const sections = useSelector(selectSections);
  const activeStore = useSelector(selectActiveStore);
  const { profile, user } = useSelector((state) => state.auth);
  const userId = user?.id || profile?.id;
  const requireAuth = useRequireAuth();
  const wishlistIdSet = useSelector(selectWishlistIdSet);

  const { numColumns, productGridCardWidth, pagePadding, cardGap, showFooter } = useResponsiveLayout();

  // Scope state (Group and/or Section)
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [selectedSectionId, setSelectedSectionId] = useState(initialSectionId || null);

  // Initialize group if initialSectionId provided
  useEffect(() => {
    if (initialSectionId && sections.length > 0) {
      const match = sections.find((s) => s.id === initialSectionId);
      if (match?.group_id) {
        setSelectedGroupId(match.group_id);
      }
    }
  }, [initialSectionId, sections]);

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
  const [sortBy, setSortBy] = useState('relevance'); // relevance, popular, price_asc, price_desc, newest
  const [showSortModal, setShowSortModal] = useState(false);

  // Trending
  const [trendingResult, setTrendingResult] = useState(null);

  // Debounce & Cancellation
  const debounceTimer = useRef(null);
  const latestRequestId = useRef(0);
  useEffect(() => () => {
    clearTimeout(debounceTimer.current);
    latestRequestId.current++;
  }, []);

  // Derive active group and its sections
  const activeGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) || null,
    [groups, selectedGroupId]
  );
  const groupSections = useMemo(
    () => (selectedGroupId ? sections.filter((s) => s.group_id === selectedGroupId) : []),
    [sections, selectedGroupId]
  );

  // Target section IDs array for querying
  const targetSectionIds = useMemo(() => {
    if (selectedSectionId) return [selectedSectionId];
    if (selectedGroupId && groupSections.length > 0) return groupSections.map((s) => s.id);
    return null; // All sections
  }, [selectedSectionId, selectedGroupId, groupSections]);

  const trendingKey = `${targetSectionIds?.join(',') || ''}:${activeStore?.id || ''}:${activeStore?.isAdminStore}`;
  const currentTrending = trendingResult?.key === trendingKey ? trendingResult : null;
  const trending = currentTrending?.items || [];
  const showTrending = query.trim().length < 2 && mode === 'products';

  // Fetch trending products based on scope
  useEffect(() => {
    if (!showTrending) return;
    let active = true;
    async function fetchTrending() {
      try {
        let q = supabase.from('popular_products').select('product_id').limit(10);
        if (selectedSectionId) {
          q = q.eq('section_id', selectedSectionId);
        } else if (targetSectionIds && targetSectionIds.length > 0) {
          q = q.in('section_id', targetSectionIds);
        }
        const { data: popData, error } = await withTimeout(q, 6000);
        if (error) throw error;
        const popIds = (popData || []).map((r) => r.product_id);
        if (popIds.length > 0) {
          const popProds = await withTimeout(fetchCatalogProducts({
            storeContext: activeStore,
            productIds: popIds,
          }), 6000).then((p) => sortByIdOrder(p, popIds));
          if (active) setTrendingResult({ key: trendingKey, items: popProds });
        } else {
          // Fallback to top products via list_products RPC
          const { data: topData, error } = await withTimeout(supabase.rpc('list_products', {
            p_section_ids: targetSectionIds,
            p_category_id: null,
            p_include_children: true,
            p_store_id: activeStore?.id || null,
            p_search: null,
            p_sort: 'newest',
            p_page: 1,
            p_limit: 10,
          }), 6000);
          if (error) throw error;
          if (active) setTrendingResult({ key: trendingKey, items: topData?.items || [] });
        }
      } catch (err) {
        console.warn('Error fetching trending products:', err);
        if (active) setTrendingResult((current) => current?.key === trendingKey
          ? current : { key: trendingKey, items: [], error: true });
      }
    }

    fetchTrending();
    return () => { active = false; };
  }, [selectedSectionId, targetSectionIds, activeStore, showTrending, trendingKey]);

  // Execute search
  const performSearch = async (
    text,
    pageIndex,
    currentSort,
    currentMode,
    isInitial = false,
    filterSectionIds = targetSectionIds
  ) => {
    clearTimeout(debounceTimer.current);
    const requestId = ++latestRequestId.current;

    if (text.trim().length < 2) {
      setLoading(false);
      setProducts([]);
      setStores([]);
      setHasMore(false);
      return;
    }

    if (isInitial) {
      setSearchError('');
      setLoadingMore(false);
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    const from = pageIndex * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const trimmedQuery = text.trim();

    if (currentMode === 'products') {
      try {
        // Use list_products RPC for full support of sort, search, store context, section groups
        const { data, error } = await withTimeout(supabase.rpc('list_products', {
          p_section_ids: filterSectionIds,
          p_category_id: null,
          p_include_children: true,
          p_store_id: activeStore?.id || null,
          p_search: trimmedQuery,
          p_sort: currentSort,
          p_page: pageIndex + 1,
          p_limit: PAGE_SIZE,
        }), 8000);

        if (error) throw error;

        const items = data?.items || [];

        if (requestId === latestRequestId.current) {
          setSearchError('');
          if (isInitial) {
            setProducts(items);
          } else {
            setProducts((prev) => [...prev, ...items]);
          }
          setHasMore(items.length === PAGE_SIZE);
          setPage(pageIndex);
        }
      } catch (error) {
        if (requestId !== latestRequestId.current) return;
        console.error('Search error:', error);
        // Fallback to fetchCatalogProducts
        try {
          const fallbackData = await withTimeout(fetchCatalogProducts({
            storeContext: activeStore,
            sectionId: filterSectionIds && filterSectionIds.length === 1 ? filterSectionIds[0] : undefined,
            searchQuery: trimmedQuery,
            from,
            to,
            sortBy: currentSort,
            isSearchOrMode: true,
          }), 6000);

          if (requestId === latestRequestId.current) {
            setSearchError('');
            if (isInitial) {
              setProducts(fallbackData || []);
            } else {
              setProducts((prev) => [...prev, ...(fallbackData || [])]);
            }
            setHasMore((fallbackData || []).length === PAGE_SIZE);
            setPage(pageIndex);
          }
        } catch (fbErr) {
          console.error('Fallback search error:', fbErr);
          if (requestId === latestRequestId.current) {
            setSearchError(translate("Something went wrong, try again"));
            if (isInitial) setProducts([]);
          }
        }
      }
    } else {
      // Stores search
      try {
        const escapedQuery = trimmedQuery.replace(/[%_\\]/g, '\\$&');
        let q = supabase
          .from('stores')
          .select('*, section:sections(name, theme_color)')
          .eq('status', 'approved')
          .eq('is_admin_store', false)
          .ilike('name', `%${escapedQuery}%`)
          .range(from, to);

        if (filterSectionIds && filterSectionIds.length === 1) {
          q = q.eq('section_id', filterSectionIds[0]);
        } else if (filterSectionIds && filterSectionIds.length > 1) {
          q = q.in('section_id', filterSectionIds);
        }

        const { data, error } = await withTimeout(q);
        if (error) throw error;

        if (requestId === latestRequestId.current) {
          setSearchError('');
          if (isInitial) {
            setStores(data || []);
          } else {
            setStores((prev) => [...prev, ...(data || [])]);
          }
          setHasMore((data || []).length === PAGE_SIZE);
          setPage(pageIndex);
        }
      } catch (err) {
        console.error('Store search error:', err);
        if (requestId === latestRequestId.current) {
          setSearchError(translate("Something went wrong, try again"));
          if (isInitial) setStores([]);
        }
      }
    }

    if (requestId === latestRequestId.current) {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  const handleSearchChange = (text) => {
    latestRequestId.current++;
    setQuery(text);
    setSearchError('');
    setLoadingMore(false);
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }
    if (text.trim().length < 2) {
      setLoading(false);
      setProducts([]);
      setStores([]);
      setHasMore(false);
      return;
    }
    setLoading(true);
    debounceTimer.current = setTimeout(() => {
      performSearch(text, 0, sortBy, mode, true, targetSectionIds);
    }, 400);
  };

  const handleSortChange = (newSort) => {
    setSortBy(newSort);
    setShowSortModal(false);
    if (query.trim().length >= 2) {
      performSearch(query, 0, newSort, mode, true, targetSectionIds);
    }
  };

  const handleModeChange = (newMode) => {
    setMode(newMode);
    setProducts([]);
    setStores([]);
    setHasMore(false);
    if (query.trim().length >= 2) {
      performSearch(query, 0, sortBy, newMode, true, targetSectionIds);
    }
  };

  const handleScopeGroupSelect = (groupId) => {
    const nextGroupId = selectedGroupId === groupId ? null : groupId;
    setSelectedGroupId(nextGroupId);
    setSelectedSectionId(null);

    // Compute next target section IDs
    let nextSectionIds = null;
    if (nextGroupId) {
      const gSecs = sections.filter((s) => s.group_id === nextGroupId);
      nextSectionIds = gSecs.length > 0 ? gSecs.map((s) => s.id) : null;
    }

    if (query.trim().length >= 2) {
      performSearch(query, 0, sortBy, mode, true, nextSectionIds);
    }
  };

  const handleScopeSectionSelect = (secId) => {
    const nextSecId = selectedSectionId === secId ? null : secId;
    setSelectedSectionId(nextSecId);

    const nextSectionIds = nextSecId
      ? [nextSecId]
      : selectedGroupId
      ? sections.filter((s) => s.group_id === selectedGroupId).map((s) => s.id)
      : null;

    if (query.trim().length >= 2) {
      performSearch(query, 0, sortBy, mode, true, nextSectionIds);
    }
  };

  const handleLoadMore = () => {
    if (!loading && !loadingMore && hasMore) {
      performSearch(query, page + 1, sortBy, mode, false, targetSectionIds);
    }
  };

  const getSortLabel = () => {
    switch (sortBy) {
      case 'popular':
        return 'Popular';
      case 'price_asc':
        return translate("Price: Low to High");
      case 'price_desc':
        return translate("Price: High to Low");
      case 'newest':
        return 'Newest';
      default:
        return 'Relevance';
    }
  };

  const handleProductPress = useCallback(
    (item) => {
      navigation.navigate('ProductDetail', {
        id: item.id,
        storeId: item.store_id || undefined,
      });
    },
    [navigation]
  );

  const wishlistIdSetRef = useRef(wishlistIdSet);
  wishlistIdSetRef.current = wishlistIdSet;

  const handleToggleWishlist = useCallback(
    (productId) => {
      requireAuth(translate("Sign in to save products to your wishlist."), { type: 'wishlist', productId }, () => {
        const wasWishlisted = wishlistIdSetRef.current.has(productId);
        dispatch(toggleWishlist({ userId, productId, wasWishlisted }));
      });
    },
    [dispatch, userId, requireAuth]
  );

  return (
    <View style={styles.container}>
      <View style={styles.centerWrap}>
      <ActiveStoreBanner />

      <View style={[styles.searchContainer, { paddingHorizontal: pagePadding }]}>
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={handleSearchChange}
          placeholder={mode === 'products' ? translate("Search products, categories...") : translate("Search stores...")}
          placeholderTextColor={COLORS.textMuted}
          autoFocus
        />
      </View>

      {/* Scope Pills Row */}
      <View style={styles.scopeWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.scopeScrollView, { paddingHorizontal: pagePadding }]}
        >
          <TouchableOpacity
            style={[
              styles.scopePill,
              selectedGroupId === null && styles.scopePillActive,
            ]}
            onPress={() => handleScopeGroupSelect(null)}
          >
            <Layers
              size={14}
              color={selectedGroupId === null ? COLORS.white : COLORS.textSecondary}
            />
            <Text
              style={[
                styles.scopePillText,
                selectedGroupId === null && styles.scopePillTextActive,
              ]}
            >{translate("All")} </Text>
          </TouchableOpacity>

          {groups.map((group) => {
            const isGroupActive = selectedGroupId === group.id;
            return (
              <TouchableOpacity
                key={group.id}
                style={[
                  styles.scopePill,
                  isGroupActive && {
                    backgroundColor: activeColor || COLORS.textPrimary,
                    borderColor: activeColor || COLORS.textPrimary,
                  },
                ]}
                onPress={() => handleScopeGroupSelect(group.id)}
              >
                {getSectionIcon(group.icon || group.slug, {
                  size: 14,
                  color: isGroupActive ? COLORS.white : COLORS.textSecondary,
                })}
                <Text
                  style={[
                    styles.scopePillText,
                    isGroupActive && styles.scopePillTextActive,
                  ]}
                >
                  {group.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Secondary Sub-sections chips if a group is active */}
        {selectedGroupId && groupSections.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.subSectionScrollView}
          >
            <TouchableOpacity
              style={[
                styles.subSectionChip,
                selectedSectionId === null && {
                  backgroundColor: `${activeColor}20`,
                  borderColor: activeColor,
                },
              ]}
              onPress={() => handleScopeSectionSelect(null)}
            >
              <Text
                style={[
                  styles.subSectionChipText,
                  selectedSectionId === null && { color: activeColor, fontWeight: 'bold' },
                ]}
              >{translate("All")} {activeGroup?.name || translate("Sections")}
              </Text>
            </TouchableOpacity>

            {groupSections.map((sec) => {
              const isSecActive = selectedSectionId === sec.id;
              return (
                <TouchableOpacity
                  key={sec.id}
                  style={[
                    styles.subSectionChip,
                    isSecActive && {
                      backgroundColor: `${sec.theme_color || activeColor}25`,
                      borderColor: sec.theme_color || activeColor,
                    },
                  ]}
                  onPress={() => handleScopeSectionSelect(sec.id)}
                >
                  {getSectionIcon(sec.icon, {
                    size: 12,
                    color: isSecActive ? sec.theme_color || activeColor : COLORS.textSecondary,
                  })}
                  <Text
                    style={[
                      styles.subSectionChipText,
                      isSecActive && {
                        color: sec.theme_color || activeColor,
                        fontWeight: 'bold',
                      },
                    ]}
                  >
                    {sec.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </View>

      <View style={[styles.toggleRow, { paddingHorizontal: pagePadding }]}>
        <TouchableOpacity
          style={[styles.toggle, mode === 'products' && { backgroundColor: activeColor }]}
          onPress={() => handleModeChange('products')}
        >
          <Text style={[styles.toggleText, mode === 'products' && { color: COLORS.white }]}>{translate("Products")} </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.toggle, mode === 'stores' && { backgroundColor: activeColor }]}
          onPress={() => handleModeChange('stores')}
        >
          <Text style={[styles.toggleText, mode === 'stores' && { color: COLORS.white }]}>{translate("Stores")} </Text>
        </TouchableOpacity>
      </View>

      {/* Before you type state: Trending */}
      {query.trim().length < 2 && mode === 'products' && (
        <View style={{ flex: 1 }}>
          <Text style={[styles.trendingTitle, { paddingHorizontal: pagePadding }]}>
            {selectedSectionId
              ? translate("Trending in {0}", [sections.find((s) => s.id === selectedSectionId)?.name || 'Section'])
              : selectedGroupId
              ? translate("Trending in {0}", [activeGroup?.name || 'Group'])
              : translate("Trending Now")}
          </Text>
          {!currentTrending ? (
            <ProductGridSkeleton />
          ) : currentTrending.error ? (
            <Text accessibilityRole="alert" style={styles.errorText}>{translate("Trending products are unavailable. Try searching instead.")}</Text>
          ) : trending.length === 0 ? (
            <Text style={styles.empty}>{translate("No trending items found")}</Text>
          ) : (
            <FlatList
              data={trending}
              key={`grid-${numColumns}`}
              numColumns={numColumns}
              contentContainerStyle={{ paddingHorizontal: pagePadding, paddingVertical: SPACING.md }}
              columnWrapperStyle={{ gap: cardGap, marginBottom: cardGap, justifyContent: 'flex-start' }}
              keyExtractor={(item) => item.id}
              initialNumToRender={8}
              maxToRenderPerBatch={6}
              windowSize={5}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => (
                <View style={{ width: productGridCardWidth }}>
                  <ProductCard
                    product={item}
                    themeColor={item.section_theme_color || activeColor}
                    isWishlisted={wishlistIdSet.has(item.id)}
                    onToggleWishlist={handleToggleWishlist}
                    onPress={handleProductPress}
                  />
                </View>
              )}
            />
          )}
        </View>
      )}

      {searchError ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{searchError}</Text>
        </View>
      ) : (
        query.trim().length >= 2 &&
        mode === 'products' && (
          <>
            <View style={styles.filterContainer}>
              <TouchableOpacity style={styles.filterChip} onPress={() => setShowSortModal(true)}>
                <Text style={styles.filterChipText}>{translate("Sort:")} {getSortLabel()}</Text>
                <ChevronDown size={14} color={COLORS.textPrimary} />
              </TouchableOpacity>
              <View style={styles.filterChip}>
                <Text style={styles.filterChipText}>{translate("Filter")}</Text>
                <SlidersHorizontal size={14} color={COLORS.textPrimary} />
              </View>
            </View>
            {loading ? (
              <ScrollView showsVerticalScrollIndicator={false}><ProductGridSkeleton /></ScrollView>
            ) : <FlatList
              data={products}
              key={`grid-search-${numColumns}`}
              numColumns={numColumns}
              contentContainerStyle={{ paddingHorizontal: pagePadding, paddingVertical: SPACING.md }}
              columnWrapperStyle={{ gap: cardGap, marginBottom: cardGap, justifyContent: 'flex-start' }}
              keyExtractor={(item) => item.id}
              initialNumToRender={8}
              maxToRenderPerBatch={6}
              windowSize={5}
              showsVerticalScrollIndicator={false}
              onEndReached={handleLoadMore}
              onEndReachedThreshold={0.5}
              ListFooterComponent={
                loadingMore ? (
                  <ProductGridSkeleton count={numColumns} horizontalPadding={0} topPadding={0} label={translate("Loading more search results")} />
                ) : null
              }
              ListEmptyComponent={<Text style={styles.empty}>{translate("No products found")}</Text>}
              renderItem={({ item }) => (
                <View style={{ width: productGridCardWidth }}>
                  <ProductCard
                    product={item}
                    themeColor={item.section_theme_color || activeColor}
                    isWishlisted={wishlistIdSet.has(item.id)}
                    onToggleWishlist={handleToggleWishlist}
                    onPress={handleProductPress}
                  />
                </View>
              )}
            />}
          </>
        )
      )}

      {!searchError && query.trim().length >= 2 && mode === 'stores' && (loading ? (
        <ScrollView showsVerticalScrollIndicator={false}><StoreListSkeleton /></ScrollView>
      ) : (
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
          ListFooterComponent={
            loadingMore ? (
              <StoreListSkeleton count={1} padding={0} />
            ) : null
          }
          ListEmptyComponent={<Text style={styles.empty}>{translate("No stores found")}</Text>}
          renderItem={({ item }) => (
            <StoreCard
              store={item}
              onPress={() =>
                navigation.navigate('StoreDetail', {
                  storeId: item.id,
                  name: item.name,
                  sectionId: item.section_id,
                })
              }
            />
          )}
        />
      ))}

      {/* Sort Modal */}
      </View>
      <Modal
        visible={showSortModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowSortModal(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowSortModal(false)}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{translate("Sort By")}</Text>
              <TouchableOpacity onPress={() => setShowSortModal(false)}>
                <X size={24} color={COLORS.textPrimary} />
              </TouchableOpacity>
            </View>
            {['relevance', 'popular', 'price_asc', 'price_desc', 'newest'].map((sortKey) => (
              <TouchableOpacity
                key={sortKey}
                style={styles.sortOption}
                onPress={() => handleSortChange(sortKey)}
              >
                <Text
                  style={[
                    styles.sortOptionText,
                    sortBy === sortKey && { color: activeColor, fontWeight: 'bold' },
                  ]}
                >
                  {sortKey === 'relevance' && translate("Relevance")}
                  {sortKey === 'popular' && translate("Popular")}
                  {sortKey === 'price_asc' && translate("Price: Low to High")}
                  {sortKey === 'price_desc' && translate("Price: High to Low")}
                  {sortKey === 'newest' && translate("Newest")}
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
  centerWrap: { flex: 1, width: '100%', maxWidth: 1440, alignSelf: 'center' },
  searchContainer: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.md },
  searchInput: {
    backgroundColor: '#fff',
    borderRadius: 16,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 14,
    color: COLORS.textPrimary,
    fontSize: 15,
    borderWidth: 1.5,
    borderColor: COLORS.borderLight,
  },
  scopeWrapper: {
    paddingTop: SPACING.sm,
    backgroundColor: COLORS.bg,
  },
  scopeScrollView: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: 4,
    gap: 8,
  },
  scopePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  scopePillActive: {
    backgroundColor: COLORS.textPrimary,
    borderColor: COLORS.textPrimary,
  },
  scopePillText: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  scopePillTextActive: {
    color: COLORS.white,
    fontWeight: 'bold',
  },
  subSectionScrollView: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 6,
    paddingBottom: 2,
    gap: 6,
  },
  subSectionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  subSectionChipText: {
    ...FONTS.medium,
    fontSize: 11,
    color: COLORS.textMuted,
  },
  toggleRow: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    gap: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  toggle: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceLight,
  },
  toggleText: { ...FONTS.medium, fontSize: 13, color: COLORS.textSecondary },
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: SPACING.xl },
  errorText: { ...FONTS.medium, color: COLORS.danger, textAlign: 'center' },
  filterContainer: {
    flexDirection: 'row',
    alignItems: 'center',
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
