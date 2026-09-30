import React, { useEffect, useState, useRef, useCallback, useReducer } from 'react';
import { View, Text, ScrollView, TouchableOpacity, FlatList, StyleSheet, RefreshControl, Image, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectSections, selectActiveSectionId, selectActiveColor } from '../../store/slices/themeSlice';
import { selectCartCount } from '../../store/slices/cartSlice';
import { selectWishlistIdSet, toggleWishlist } from '../../store/slices/wishlistSlice';
import { selectActiveStore, fetchAdminStoreInfo } from '../../store/slices/storeContextSlice';
import ActiveStoreBanner from '../../components/ActiveStoreBanner';
import SectionSwitcher from '../../components/SectionSwitcher';
import ProductCard from '../../components/ProductCard';
import ServiceTile from '../../components/ServiceTile';
import ImageWithFallback from '../../components/ImageWithFallback';
import ProductGridSkeleton, { ProductRailSkeleton, CategoryRailSkeleton, BannerSkeleton, ServiceListSkeleton } from '../../components/ProductGridSkeleton';
import { Bell, ShoppingCart, Search, ArrowRight, Heart, Store, AlertCircle, PackageOpen } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { fetchCatalogProducts, sortByIdOrder } from '../../lib/productHelpers';
import { thumbnailUrl } from '../../lib/imageUtils';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

/* ─── Grid layout constants ─── */
const GRID_PADDING = SPACING.lg;
const CARD_GAP = SPACING.sm;

const initialSectionState = {
  sectionId: null,
  categories: [],
  products: [],
  banners: [],
  popularProducts: [],
  recommendedProducts: [],
  categoriesReady: false,
  bannersReady: false,
  productsReady: false,
  popularReady: false,
  recommendedReady: false,
  errors: {
    categories: null,
    banners: null,
    products: null,
    popular: null,
    recommended: null,
  },
};

function sectionReducer(state, action) {
  switch (action.type) {
    case 'RESTORE':
      return {
        ...initialSectionState,
        sectionId: action.payload.sectionId,
        categories: action.payload.data.categories,
        banners: action.payload.data.banners,
        products: action.payload.data.products,
        popularProducts: action.payload.data.popularProducts,
        recommendedProducts: action.payload.data.recommendedProducts,
        categoriesReady: true,
        bannersReady: true,
        productsReady: true,
        popularReady: true,
        recommendedReady: true,
      };
    case 'RESET':
      return { ...initialSectionState, sectionId: action.payload };
    case 'SET_CATEGORIES':
      return { ...state, categories: action.payload, categoriesReady: true, errors: { ...state.errors, categories: null } };
    case 'SET_BANNERS':
      return { ...state, banners: action.payload, bannersReady: true, errors: { ...state.errors, banners: null } };
    case 'SET_PRODUCTS':
      return { ...state, products: action.payload, productsReady: true, errors: { ...state.errors, products: null } };
    case 'SET_POPULAR':
      return { ...state, popularProducts: action.payload, popularReady: true, errors: { ...state.errors, popular: null } };
    case 'SET_RECOMMENDED':
      return { ...state, recommendedProducts: action.payload, recommendedReady: true, errors: { ...state.errors, recommended: null } };
    case 'SET_ERROR':
      return { 
        ...state, 
        errors: { ...state.errors, ...action.payload },
      };
    case 'SET_CATEGORIES_READY':
      return { ...state, categoriesReady: action.payload };
    case 'SET_BANNERS_READY':
      return { ...state, bannersReady: action.payload };
    case 'SET_PRODUCTS_READY':
      return { ...state, productsReady: action.payload };
    case 'SET_POPULAR_READY':
      return { ...state, popularReady: action.payload };
    case 'SET_RECOMMENDED_READY':
      return { ...state, recommendedReady: action.payload };
    default:
      return state;
  }
}

export default function HomeScreen({ navigation }) {
  const dispatch = useDispatch();
  const sections = useSelector(selectSections);
  const activeSectionId = useSelector(selectActiveSectionId);
  const activeColor = useSelector(selectActiveColor);
  const cartCount = useSelector(selectCartCount);
  const activeStore = useSelector(selectActiveStore);
  const { profile, user } = useSelector((state) => state.auth);
  const userId = user?.id || profile?.id;
  const wishlistIdSet = useSelector(selectWishlistIdSet);
  const { numColumns: responsiveNumColumns, width: screenWidth, isDesktop, isTablet, isWeb, showDesktopHeader, showDesktopSidebar, actualContainerWidth, desktopCardWidth } = useResponsiveLayout();
  const [sidebarExpanded, setSidebarExpanded] = useState(true);

  // Calculate dynamic card width accounting for sidebar
  const dynamicCardWidth = (isWeb && (isDesktop || isTablet)) ? desktopCardWidth : (actualContainerWidth - GRID_PADDING * 2 - CARD_GAP * (responsiveNumColumns - 1)) / responsiveNumColumns;

  let serviceNumColumns = 1;
  if (isWeb) {
    if (screenWidth >= 1600) serviceNumColumns = 4;
    else if (screenWidth >= 1280) serviceNumColumns = 3;
    else if (screenWidth >= 768) serviceNumColumns = 2;
  }
  const serviceCardWidth = isWeb && (isDesktop || isTablet) 
    ? (actualContainerWidth - GRID_PADDING * 2 - CARD_GAP * (serviceNumColumns - 1)) / serviceNumColumns 
    : '100%';

  const [sectionState, dispatchSection] = useReducer(sectionReducer, initialSectionState);
  const {
    categories,
    products,
    banners,
    popularProducts,
    recommendedProducts,
    categoriesReady,
    bannersReady,
    productsReady,
    popularReady,
    recommendedReady,
    sectionError,
  } = sectionState;

  const [refreshing, setRefreshing] = useState(false);

  // Request guard: increments on every fetch so stale responses are discarded
  const requestIdRef = useRef(0);
  const sectionCacheRef = useRef(new Map());
  const recCacheRef = useRef(new Map());
  const [restoredFromCache, setRestoredFromCache] = useState(false);
  
  // Keep a ref that always points to the latest activeStore
  const activeStoreRef = useRef(activeStore);
  activeStoreRef.current = activeStore;

  const activeSectionIdRef = useRef(activeSectionId);
  activeSectionIdRef.current = activeSectionId;
  
  const abortControllerRef = useRef(null);

  const activeSection = sections.find((s) => s.id === activeSectionId);
  const sectionName = activeSection?.name?.toLowerCase() || '';
  
  const isGroceries = sectionName === 'groceries';
  const isMeat = sectionName === 'meat';
  const isClothing = sectionName === 'clothing';
  const isServices = sectionName === 'services';

  useEffect(() => {
    if (!activeStore.id) {
      dispatch(fetchAdminStoreInfo());
    }
  }, [dispatch, activeStore.id]);

  const handleProductPress = useCallback((item) => {
    navigation.navigate('ProductDetail', { product: item, sectionId: activeSectionId });
  }, [navigation, activeSectionId]);

  const wishlistIdSetRef = useRef(wishlistIdSet);
  wishlistIdSetRef.current = wishlistIdSet;

  const handleToggleWishlist = useCallback((productId) => {
    if (userId) {
      const wasWishlisted = wishlistIdSetRef.current.has(productId);
      dispatch(toggleWishlist({ userId, productId, wasWishlisted }));
    }
  }, [dispatch, userId]);

  const fetchData = useCallback(async () => {
    // Increment request counter; capture the current value
    const currentRequestId = ++requestIdRef.current;
    const storeCtx = activeStoreRef.current;
    const currentSectionId = activeSectionIdRef.current;

    try {
      // Batch 1: all independent lookups in parallel
      const [catRes, bannerRes, popRes, latestProducts] = await withTimeout(Promise.all([
        supabase.from('categories').select('*').eq('section_id', currentSectionId).eq('is_active', true).is('parent_id', null).order('sort_order').abortSignal(abortControllerRef.current?.signal),
        supabase.from('banners').select('*').eq('is_active', true).or(`section_id.is.null,section_id.eq.${currentSectionId}`).order('sort_order').abortSignal(abortControllerRef.current?.signal),
        supabase.from('popular_products').select('product_id').eq('section_id', currentSectionId).limit(10).abortSignal(abortControllerRef.current?.signal),
        fetchCatalogProducts({ storeContext: storeCtx, sectionId: currentSectionId, limit: 10 }),
      ]), 15000);

      // Guard: if the user already switched to another section, drop this response
      if (currentRequestId !== requestIdRef.current) return;

      dispatchSection({ type: 'SET_CATEGORIES', payload: catRes.data || [] });
      dispatchSection({ type: 'SET_BANNERS', payload: bannerRes.data || [] });
      dispatchSection({ type: 'SET_PRODUCTS', payload: latestProducts });

      // Batch 2: detail lookups that depend on IDs from batch 1
      const popIds = (popRes.data || []).map(r => r.product_id);

      const [popProds] = await withTimeout(Promise.all([
        popIds.length > 0 ? fetchCatalogProducts({ storeContext: storeCtx, productIds: popIds }).then(p => sortByIdOrder(p, popIds)) : Promise.resolve([]),
      ]), 15000);

      if (currentRequestId !== requestIdRef.current) return;

      dispatchSection({ type: 'SET_POPULAR', payload: popProds });
      
      const cachedRec = recCacheRef.current.get(currentSectionId);
      
      sectionCacheRef.current.set(currentSectionId, {
        categories: catRes.data || [],
        banners: bannerRes.data || [],
        products: latestProducts,
        popularProducts: popProds,
        recommendedProducts: cachedRec ? cachedRec.data : [],
      });

      dispatchSection({ type: 'SET_ERROR', payload: null });
    } catch (err) {
      if (err.name === 'AbortError') return;
      // Only apply error state if this is still the active request
      if (currentRequestId === requestIdRef.current) {
        dispatchSection({ 
          type: 'SET_ERROR', 
          payload: {
            categories: !sectionState.categoriesReady ? 'Failed' : null,
            banners: !sectionState.bannersReady ? 'Failed' : null,
            products: !sectionState.productsReady ? 'Failed' : null,
          } 
        });
      }
    }
  }, [activeSectionId]);

  const fetchRecommendations = useCallback(async () => {
    if (!userId) {
      dispatchSection({ type: 'SET_RECOMMENDED', payload: [] });
      return;
    }
    const currentSectionId = activeSectionIdRef.current;
    const storeCtx = activeStoreRef.current;
    
    const cached = recCacheRef.current.get(currentSectionId);
    if (cached && Date.now() - cached.timestamp < 5 * 60 * 1000) {
      dispatchSection({ type: 'SET_RECOMMENDED', payload: cached.data });
      const mainCache = sectionCacheRef.current.get(currentSectionId);
      if (mainCache) mainCache.recommendedProducts = cached.data;
      return;
    }

    try {
      const { data } = await supabase.rpc('get_recommendations', { p_customer_id: userId, p_section_id: currentSectionId });
      const recIds = (data || []).map(r => r.product_id);
      let recProds = [];
      if (recIds.length > 0) {
        recProds = await fetchCatalogProducts({ storeContext: storeCtx, productIds: recIds });
        recProds = sortByIdOrder(recProds, recIds);
      }
      dispatchSection({ type: 'SET_RECOMMENDED', payload: recProds });
      
      recCacheRef.current.set(currentSectionId, { data: recProds, timestamp: Date.now() });
      const mainCache = sectionCacheRef.current.get(currentSectionId);
      if (mainCache) mainCache.recommendedProducts = recProds;
    } catch {
      dispatchSection({ type: 'SET_RECOMMENDED', payload: [] });
    }
  }, [userId, activeSectionId]);

  // When section changes → immediately clear old data & show skeleton
  useEffect(() => {
    // Don't fetch data if we're still using a fallback section ID
    // (wait for fetchSections to resolve with real DB IDs)
    const isFallbackId = typeof activeSectionId === 'string' && activeSectionId.startsWith('fallback_');
    if (activeSectionId && activeStore.id && !isFallbackId) {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();

      const cached = sectionCacheRef.current.get(activeSectionId);
      if (cached) {
        setRestoredFromCache(true);
        dispatchSection({ type: 'RESTORE', payload: { sectionId: activeSectionId, data: cached } });
        fetchData();
        fetchRecommendations();
      } else {
        setRestoredFromCache(false);
        // Clear previous section data immediately
        dispatchSection({ type: 'RESET', payload: activeSectionId });
        fetchData();
        fetchRecommendations();
      }
    }
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [activeSectionId, activeStore.id, fetchData, fetchRecommendations]);



  async function onRefresh() {
    setRefreshing(true);
    sectionCacheRef.current.delete(activeSectionId);
    recCacheRef.current.delete(activeSectionId);
    setRestoredFromCache(false);
    dispatchSection({ type: 'RESET', payload: activeSectionId });
    dispatchSection({ type: 'SET_ERROR', payload: null });
    await Promise.all([fetchData(), fetchRecommendations()]);
    setRefreshing(false);
  }

  /* ─── Error state ─── */
  const renderErrorState = () => (
    <View style={styles.stateContainer}>
      <AlertCircle size={48} color={COLORS.danger} />
      <Text style={styles.stateTitle}>Something went wrong</Text>
      <Text style={styles.stateSubtitle}>We're having trouble loading this section</Text>
      <TouchableOpacity
        style={[styles.retryBtn, { backgroundColor: activeColor }]}
        onPress={() => {
          dispatchSection({ type: 'RESET', payload: activeSectionId });
          fetchData();
        }}
      >
        <Text style={styles.retryBtnText}>Try Again</Text>
      </TouchableOpacity>
    </View>
  );

  /* ─── Empty state ─── */
  const renderEmptyState = () => (
    <View style={styles.stateContainer}>
      <PackageOpen size={48} color={COLORS.textMuted} />
      <Text style={styles.stateTitle}>No products yet</Text>
      <Text style={styles.stateSubtitle}>
        Check back later — we're stocking up on {sectionName || 'items'}!
      </Text>
    </View>
  );

  /* ─── Section skeleton ─── */
  const renderSectionSkeleton = () => {
    if (isServices) return <ServiceListSkeleton count={3} />;

    // Meat, Clothing, Groceries, and Legacy all now share the same layout shape:
    //   CategoryRail → Banner → Titled ProductRail → Titled ProductRail → Titled ProductGrid
    return (
      <>
        <CategoryRailSkeleton count={5} variant={isClothing ? 'round' : 'square'} />
        <BannerSkeleton />
        <View style={[styles.section, { marginTop: SPACING.xl }]}>
          <View style={styles.sectionHeader}>
            <View style={styles.skeletonTitleBlock} />
          </View>
          <ProductRailSkeleton count={3} />
        </View>
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.skeletonTitleBlock} />
          </View>
          <ProductRailSkeleton count={3} />
        </View>
        <View style={styles.suggestedContainer}>
          <View style={styles.sectionHeader}>
            <View style={styles.skeletonTitleBlock} />
          </View>
          <ProductGridSkeleton count={6} />
        </View>
      </>
    );
  };

  const renderBannerRail = () => {
    if (!banners || banners.length === 0) return null;
    return (
      <View style={styles.carouselContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={actualContainerWidth - (SPACING.lg * 2) + SPACING.md} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: SPACING.lg, gap: SPACING.md }}>
          {banners.map((banner, idx) => (
            <TouchableOpacity 
              key={banner.id || idx} 
              style={[styles.heroCard, { width: actualContainerWidth - (SPACING.lg * 2) }]}
              activeOpacity={0.9}
              onPress={() => {
                if (banner.link_type === 'category') {
                  navigation.navigate('CategoriesTab', { screen: 'AllCategories', params: { preselectCategoryId: banner.link_target } });
                } else if (banner.link_type === 'store') {
                  navigation.navigate('StoreDetail', { storeId: banner.link_target, name: banner.title, sectionId: activeSectionId });
                } else if (banner.link_type === 'product') {
                  // Simplified navigation for pilot, needs product data payload usually
                }
              }}
            >
              <ImageWithFallback uri={thumbnailUrl(banner.image_url)} style={styles.heroImg} contentFit="cover" />
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
    );
  };

  const renderProductRail = (title, data, source) => {
    if (!data || data.length === 0) return null;
    return (
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{title}</Text>
          <TouchableOpacity style={styles.arrowBtn} onPress={() => navigation.navigate('ProductList', { title, source, sectionId: activeSectionId })}>
            <ArrowRight size={20} color={COLORS.textPrimary} />
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: SPACING.lg, gap: SPACING.md }}>
          {data.map(item => (
            <View key={item.id} style={{ width: 160 }}>
              <ProductCard 
                product={item} 
                themeColor={activeColor} 
                onPress={handleProductPress} 
                isWishlisted={wishlistIdSet.has(item.id)}
                onToggleWishlist={handleToggleWishlist}
                skipEntrance={restoredFromCache}
              />
            </View>
          ))}
        </ScrollView>
      </View>
    );
  };

  /* ─── Aligned dynamic product grid ─── */
  const renderProductGrid = (items) => (
    <View style={styles.productGrid}>
      {items.map((item, idx) => (
        <View key={item.id} style={[styles.productGridItem, { width: dynamicCardWidth }]}>
          <ProductCard
            product={item}
            themeColor={activeColor}
            index={idx}
            onPress={handleProductPress}
            isWishlisted={wishlistIdSet.has(item.id)}
            onToggleWishlist={handleToggleWishlist}
            skipEntrance={restoredFromCache}
          />
        </View>
      ))}
    </View>
  );

  /* ─── Category rail (shared) ─── */
  const renderCategoryRail = (title = 'Categories') => {
    if (categories.length === 0) return null;
    return (
      <View style={[styles.section, { paddingTop: SPACING.lg }]}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{title}</Text>
          <TouchableOpacity onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories' })}>
            <Text style={[styles.viewAllText, { color: activeColor }]}>View All</Text>
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: SPACING.lg, gap: SPACING.lg }}>
          {categories.map((cat) => (
            <TouchableOpacity key={cat.id} style={styles.groceryCatItem} onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories', params: { preselectCategoryId: cat.id } })}>
              <View style={isClothing ? styles.clothingCatIconBox : styles.groceryCatIcon}>
                {cat.image_url ? (
                  <ImageWithFallback uri={thumbnailUrl(cat.image_url)} style={isClothing ? styles.clothingCatImg : { width: '100%', height: '100%', borderRadius: RADIUS.md }} />
                ) : (
                  <Text style={{ fontSize: 24, fontWeight: 'bold', color: activeColor }}>{cat.name.charAt(0)}</Text>
                )}
              </View>
              <Text style={isClothing ? styles.clothingCatText : styles.groceryCatText} numberOfLines={2}>{cat.name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
    );
  };

  /* ─── Suggested-for-you grid section ─── */
  const renderSuggestedGrid = (containerStyle) => {
    if (products.length === 0) return null;
    return (
      <View style={containerStyle || styles.suggestedContainer}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Suggested For You</Text>
          <TouchableOpacity style={styles.arrowBtn} onPress={() => navigation.navigate('ProductList', { title: 'Suggested For You', source: 'latest', sectionId: activeSectionId })}>
            <ArrowRight size={20} color={COLORS.textPrimary} />
          </TouchableOpacity>
        </View>
        {renderProductGrid(products)}
      </View>
    );
  };

  const getSectionConfig = (sectionName) => {
    const base = {
      categoryTitle: 'Categories',
      categoryVariant: 'square',
      showPopularRail: false,
      suggestedContainerStyle: styles.section,
    };

    switch (sectionName) {
      case 'groceries':
        return { ...base, showPopularRail: true, suggestedContainerStyle: styles.suggestedContainer };
      case 'clothing':
        return { ...base, categoryVariant: 'round' };
      case 'meat':
      default:
        return base;
    }
  };

  const renderSectionLayout = () => {
    const config = getSectionConfig(sectionName);

    return (
      <>
        {/* 1. Categories — always first */}
        {categoriesReady
          ? renderCategoryRail(config.categoryTitle)
          : <CategoryRailSkeleton count={5} variant={config.categoryVariant} />}

        {/* 2. Banner — always second */}
        {bannersReady ? renderBannerRail() : <BannerSkeleton />}

        {/* 3. Popular rail — Groceries only */}
        {config.showPopularRail && (
          popularReady
            ? renderProductRail('Popular Right Now', popularProducts, 'popular')
            : <View style={styles.section}>
                <View style={styles.sectionHeader}><View style={styles.skeletonTitleBlock} /></View>
                <ProductRailSkeleton count={3} />
              </View>
        )}

        {/* 4. Recommended rail */}
        {recommendedReady
          ? renderProductRail('Recommended For You', recommendedProducts.length > 0 ? recommendedProducts : popularProducts, 'recommended')
          : <View style={styles.section}>
              <View style={styles.sectionHeader}><View style={styles.skeletonTitleBlock} /></View>
              <ProductRailSkeleton count={3} />
            </View>}

        {/* 5. Suggested grid */}
        {productsReady
          ? renderSuggestedGrid(config.suggestedContainerStyle)
          : <View style={config.suggestedContainerStyle}>
              <View style={styles.sectionHeader}><View style={styles.skeletonTitleBlock} /></View>
              <ProductGridSkeleton count={6} />
            </View>}
      </>
    );
  };

  /* ─── Decide what to render for the body ─── */
  const renderBody = () => {
    // If reducer data belongs to a different section, treat as "nothing ready"
    const sectionMismatch = sectionState.sectionId !== activeSectionId;
    const nothingReady = sectionMismatch || (!categoriesReady && !bannersReady && !productsReady && !popularReady && !recommendedReady);
    const hasAnyError = Object.values(sectionState.errors).some(e => e !== null);

    // Show error state if fetch failed and we have nothing to show
    if (hasAnyError && nothingReady) {
      return renderErrorState();
    }

    // Full skeleton only if NOTHING has loaded yet
    if (nothingReady && !hasAnyError) {
      return renderSectionSkeleton();
    }

    // For non-services: show empty state if no products AND no categories
    if (!isServices && products.length === 0 && categories.length === 0 && categoriesReady && productsReady) {
      return renderEmptyState();
    }

    if (isServices) {
      return (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Available Services</Text>
            {categories.length > 4 && (
              <TouchableOpacity onPress={() => navigation.navigate('ServiceCategories')}>
                <Text style={[styles.viewAllText, { color: activeColor }]}>View all</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={[styles.serviceList, isWeb && (isDesktop || isTablet) ? styles.serviceGrid : {}]}>
            {categories.slice(0, 4).map((svc) => (
              <View key={svc.id} style={isWeb && (isDesktop || isTablet) ? { width: serviceCardWidth } : { width: '100%', marginBottom: SPACING.lg }}>
                <ServiceTile service={svc} onPress={() => navigation.navigate('ServiceRequest', { service: svc })} />
              </View>
            ))}
          </View>
          {categories.length === 0 && <Text style={styles.empty}>No services available in this section</Text>}
        </View>
      );
    }

    return renderSectionLayout();
  };

  const renderLayoutContent = () => {
    if (showDesktopHeader) {
      return (
        <View style={styles.tabletLayoutContainer}>
           {renderBody()}
        </View>
      );
    }

    return renderBody();
  };

  return (
    <View style={styles.container}>
      {/* Dynamic Header (Hidden on Desktop) */}
      {!showDesktopHeader && (
        <View style={[
          styles.header, 
          { 
            backgroundColor: activeColor,
            paddingTop: 50,
            paddingBottom: SPACING.xl,
            borderBottomLeftRadius: RADIUS.xl,
            borderBottomRightRadius: RADIUS.xl,
          }
        ]}>
          <SectionSwitcher />
          
          <View style={styles.searchRow}>
            <TouchableOpacity style={styles.searchBar} onPress={() => navigation.navigate('Search', { sectionId: activeSectionId })} activeOpacity={0.7}>
              <Search size={18} color={COLORS.textMuted} style={{ marginRight: 8 }} />
              <Text style={styles.searchText}>Search for {sectionName || 'products'}...</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => navigation.navigate('Search', { sectionId: activeSectionId, initialMode: 'stores' })} style={[styles.iconBtn, { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: RADIUS.md }]}>
              <Store size={20} color={COLORS.white} />
            </TouchableOpacity>
            
            <View style={styles.headerActions}>
              <TouchableOpacity onPress={() => navigation.navigate('Wishlist')} style={styles.iconBtn}>
                <Heart size={24} color={COLORS.white} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => navigation.navigate('OrdersTab', { screen: 'Notifications' })} style={styles.iconBtn}>
                <Bell size={24} color={COLORS.white} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => navigation.navigate('CartTab', { screen: 'Cart' })} style={styles.iconBtn}>
                <ShoppingCart size={24} color={COLORS.white} />
                {cartCount > 0 && (
                  <View style={styles.cartBadge}>
                    <Text style={styles.cartBadgeText}>{cartCount}</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
      
      <ActiveStoreBanner />

      <ScrollView key={activeSectionId} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={activeColor} />}>
        {renderLayoutContent()}
        <View style={{ height: 100 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  tabletLayoutContainer: {
    flex: 1,
    paddingBottom: Platform.OS === 'web' ? SPACING.xl : 0,
  },
  header: {
    paddingTop: 50,
    paddingBottom: SPACING.xl,
    borderBottomLeftRadius: RADIUS.xl,
    borderBottomRightRadius: RADIUS.xl,
    zIndex: 10,
    elevation: 4,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    marginTop: SPACING.lg,
    gap: SPACING.sm,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  searchText: { ...FONTS.medium, color: COLORS.textMuted },
  headerActions: { flexDirection: 'row', gap: SPACING.sm },
  iconBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  cartBadge: { position: 'absolute', top: 0, right: 0, backgroundColor: COLORS.danger, borderRadius: 10, minWidth: 18, height: 18, justifyContent: 'center', alignItems: 'center' },
  cartBadgeText: { ...FONTS.small, color: COLORS.white, fontSize: 10, fontWeight: '700' },
  

  groceryCatItem: {
    alignItems: 'center',
    gap: SPACING.xs,
    width: 60,
  },
  groceryCatIcon: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceLighter,
    justifyContent: 'center',
    alignItems: 'center',
  },
  groceryCatText: {
    ...FONTS.bold,
    fontSize: 10,
    textAlign: 'center',
    color: COLORS.textPrimary,
  },

  carouselContainer: {
    marginTop: SPACING.xl,
  },
  heroCard: {
    aspectRatio: 21 / 9,
    maxHeight: 260,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
  },
  heroImg: {
    width: '100%',
    height: '100%',
  },


  section: { marginTop: SPACING.xl },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: SPACING.lg, marginBottom: SPACING.md },
  sectionTitle: { ...FONTS.h3 },
  


  suggestedContainer: {
    marginTop: SPACING.xl,
    backgroundColor: COLORS.surfaceLighter,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.lg,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.borderLight,
  },
  arrowBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceLighter,
    justifyContent: 'center',
    alignItems: 'center',
  },

  /* ─── Fixed product grid ─── */
  productGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: GRID_PADDING,
    gap: CARD_GAP,
  },
  productGridItem: {
    // Width is now set dynamically in renderProductGrid via inline style
  },


  categoryChip: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, borderRadius: RADIUS.full, borderWidth: 1, backgroundColor: COLORS.surfaceLight },
  categoryText: { ...FONTS.medium, fontSize: 13 },
  serviceList: { paddingHorizontal: SPACING.lg },
  serviceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CARD_GAP,
  },
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },

  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  viewAllText: {
    ...FONTS.bold,
    fontSize: 12,
    color: COLORS.warning,
    textTransform: 'uppercase',
  },

  clothingCatGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
  },
  clothingCatItem: {
    alignItems: 'center',
    gap: SPACING.sm,
  },
  clothingCatIconBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.surfaceLighter,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  clothingCatImg: {
    width: '100%',
    height: '100%',
  },
  clothingCatText: {
    ...FONTS.bold,
    fontSize: 12,
    color: COLORS.textSecondary,
  },

  /* ─── Loading / Error / Empty states ─── */
  stateContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xxxl * 2,
    paddingHorizontal: SPACING.xl,
    gap: SPACING.md,
  },
  stateTitle: {
    ...FONTS.h3,
    textAlign: 'center',
    marginTop: SPACING.sm,
  },
  stateSubtitle: {
    ...FONTS.caption,
    textAlign: 'center',
    maxWidth: 260,
  },
  retryBtn: {
    marginTop: SPACING.md,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.full,
  },
  retryBtnText: {
    ...FONTS.bold,
    color: COLORS.white,
    fontSize: 14,
  },

  /* ─── Skeleton title placeholder ─── */
  skeletonTitleBlock: {
    width: 140,
    height: 18,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceLighter,
  },
});
