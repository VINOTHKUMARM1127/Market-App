import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Platform,
  Linking,
  Image,
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useFocusEffect, useScrollToTop } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Bell,
  ShoppingCart,
  Search,
  ArrowRight,
  ArrowLeftRight,
  ChevronRight,
  ChevronLeft,
  Truck,
  ShieldCheck,
  BadgeCheck,
  Headphones,
  Wrench,
  Sparkles,
  Tag,
  Flame,
  LayoutGrid,
  Clock,
} from 'lucide-react-native';

import supabase from '../../lib/supabase';
import {
  selectSections,
  selectGroups,
  setActiveSection,
} from '../../store/slices/themeSlice';
import { selectCartCount } from '../../store/slices/cartSlice';
import { selectWishlistIdSet, toggleWishlist } from '../../store/slices/wishlistSlice';
import { selectActiveStore, fetchAdminStoreInfo } from '../../store/slices/storeContextSlice';
import ActiveStoreBanner from '../../components/ActiveStoreBanner';
import ProductsServicesToggle, { useCatalogMode } from '../../components/ProductsServicesToggle';
import LocationSelector from '../../components/LocationSelector';
import HomeBanner, { HomeBannerSkeleton } from '../../components/HomeBanner';
import DesktopFooter from '../../components/DesktopFooter';
import ProductCard from '../../components/ProductCard';

import ImageWithFallback from '../../components/ImageWithFallback';
import { ProductCardSkeleton, ProductRailSkeleton } from '../../components/ProductGridSkeleton';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import { COLORS, SPACING, FONTS } from '../../constants/theme';
import { getCategoryIcon } from '../../lib/categoryIcons';
import { fetchCatalogProducts, sortByIdOrder } from '../../lib/productHelpers';
import { thumbnailUrl } from '../../lib/imageUtils';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import useRequireAuth from '../../hooks/useRequireAuth';

const isWeb = Platform.OS === 'web';
const COMPACT_HEADER_HEIGHT = 57;
const HEADER_SCROLL_TOLERANCE = 8;
const webCursor = isWeb ? { cursor: 'pointer' } : {};

// Canonical ordering of 7 L1 product categories
const CANONICAL_L1_ORDER = [
  'Grocery & Essentials',
  'Fashion & Lifestyle',
  'Electronics & Appliances',
  'Home & Living',
  'Food & Dining',
  'Baby & Kids',
  'Automotive',
];

// Rich curated visual metadata for all 7 L1 categories (real R2 images)
const L1_CATEGORY_METADATA = {
  'Grocery & Essentials': {
    image: 'https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/fresh-fruits-03b17e.webp',
    tag: 'Daily Needs',
    itemCountText: '280+ items',
    themeColor: '#07843D',
  },
  'Fashion & Lifestyle': {
    image: 'https://pub-eae42182ccb74220ba2b622136062855.r2.dev/uploads/c7bdd9e2-7bd4-4d74-8602-6e3fa066a286.jpg',
    tag: 'Trending Styles',
    itemCountText: '260+ items',
    themeColor: '#8b5cf6',
  },
  'Electronics & Appliances': {
    image: 'https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/mobiles-accessories-a21742.webp',
    tag: 'Gadgets & More',
    itemCountText: '110+ items',
    themeColor: '#0284c7',
  },
  'Home & Living': {
    image: 'https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/furniture-7fd092.webp',
    tag: 'Living & Decor',
    itemCountText: '95+ items',
    themeColor: '#059669',
  },
  'Food & Dining': {
    image: 'https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/meals-combos-507c15.webp',
    tag: 'Hot & Fresh',
    itemCountText: '90+ items',
    themeColor: '#ea580c',
  },
  'Baby & Kids': {
    image: 'https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/toys-games-192773.webp',
    tag: 'Care & Play',
    itemCountText: '95+ items',
    themeColor: '#ec4899',
  },
  'Automotive': {
    image: 'https://pub-eae42182ccb74220ba2b622136062855.r2.dev/categories/demo/car-accessories-bbd314.webp',
    tag: 'Rides & Care',
    itemCountText: '100+ items',
    themeColor: '#dc2626',
  },
};

// Trust row pillars
const TRUST = [
  { Icon: Truck, title: 'Convenient Shopping', sub: 'From local stores to your door' },
  { Icon: ShieldCheck, title: 'Secure Payments', sub: 'UPI, cards & cash on delivery' },
  { Icon: BadgeCheck, title: 'Trusted Sellers', sub: 'Verified quality partners' },
  { Icon: Headphones, title: 'Customer Support', sub: 'Help whenever you need it' },
];

export default function HomeScreen({ navigation }) {
  useCustomerLanguage();
  const dispatch = useDispatch();
  const sections = useSelector(selectSections);
  const groups = useSelector(selectGroups);
  const cartCount = useSelector(selectCartCount);
  const activeStore = useSelector(selectActiveStore);
  const { isServices: servicesMode, setMode, productGroups } = useCatalogMode();
  const openMode = mode => {
    setMode(mode);
    if (mode === 'services') navigation.navigate('ServiceCategories');
  };
  const currentMode = useRef();
  currentMode.current = { servicesMode, setMode };
  useFocusEffect(useCallback(() => {
    // Returning from the service stack restores the product home.
    if (currentMode.current.servicesMode && productGroups.length) currentMode.current.setMode('products');
  }, [navigation, productGroups.length]));
  const { profile, user } = useSelector((state) => state.auth);
  const userId = user?.id || profile?.id;
  const requireAuth = useRequireAuth();
  const wishlistIdSet = useSelector(selectWishlistIdSet);
  const insets = useSafeAreaInsets();
  const scrollRef = useRef(null);
  const expandedHeaderHeight = useRef(0);
  const [compactHeader, setCompactHeader] = useState(false);
  useScrollToTop(scrollRef);

  const {
    isDesktop,
    isTablet,
    showDesktopHeader,
    pagePadding,
    innerWidth,
    cardGap,
    showFooter,
  } = useResponsiveLayout();
  const wide = isDesktop || isTablet;

  useEffect(() => {
    setCompactHeader(false);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [servicesMode, showDesktopHeader]);

  function handleHomeScroll({ nativeEvent }) {
    if (!expandedHeaderHeight.current) return;
    const threshold = expandedHeaderHeight.current - insets.top - COMPACT_HEADER_HEIGHT;
    const offset = nativeEvent.contentOffset.y;
    // Leave a small gap between the two thresholds to avoid flicker on touch scroll.
    setCompactHeader(showing => offset >= Math.max(1, threshold - (showing ? HEADER_SCROLL_TOLERANCE : 0)));
  }

  // Dynamic card widths
  const productCardWidth = isDesktop ? 220 : isTablet ? 190 : 160;

  // Filter 7 L1 product sections in canonical order
  const activeProductSections = useMemo(() => sections
    .filter((s) => s.is_active !== false && s.item_type !== 'service' && s.name !== 'Services')
    .sort((a, b) => {
      const idxA = CANONICAL_L1_ORDER.indexOf(a.name);
      const idxB = CANONICAL_L1_ORDER.indexOf(b.name);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return (a.sort_order || 0) - (b.sort_order || 0);
    }), [sections]);


  // Multi-category homepage state
  const [loading, setLoading] = useState(true);
  const catalogLoading = useSelector((state) => state.theme.loading);
  const [hasMainContent, setHasMainContent] = useState(false);
  const [loadingCategoryProducts, setLoadingCategoryProducts] = useState(true);
  const [loadingBrands, setLoadingBrands] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [banners, setBanners] = useState([]);
  const [activeBannerIndex, setActiveBannerIndex] = useState(0);
  const [bestDeals, setBestDeals] = useState([]);
  const [popularProducts, setPopularProducts] = useState([]);
  const recommendationKey = userId ? `${userId}:${activeStore.id || ''}:${activeStore.isAdminStore}` : null;
  const [recommendationResult, setRecommendationResult] = useState(null);
  const currentRecommendations = recommendationResult?.key === recommendationKey ? recommendationResult : null;
  const recommendations = currentRecommendations?.items || [];
  const [newArrivals, setNewArrivals] = useState([]);
  const [categoryProductsMap, setCategoryProductsMap] = useState({}); // sectionId -> products[]
  const [categorySubcatsMap, setCategorySubcatsMap] = useState({}); // sectionId -> L2 categories[]
  const [popularSubcategories, setPopularSubcategories] = useState([]);
  const [featuredBrands, setFeaturedBrands] = useState([]);
  const [hasUnreadNotification, setHasUnreadNotification] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!userId || servicesMode) return;
    async function loadRecommendations() {
      const { data: orders, error } = await supabase.from('orders')
        .select('section_id').eq('customer_id', userId).eq('status', 'delivered')
        .order('created_at', { ascending: false }).limit(15);
      if (error || !active) return [];
      const sectionIds = [...new Set((orders || []).map(order => order.section_id).filter(Boolean))].slice(0, 3);
      const items = await Promise.all(sectionIds.map(async (sectionId) => {
        const { data, error: recommendationError } = await supabase.rpc('get_recommendations', {
          p_customer_id: userId, p_section_id: sectionId, p_limit: 4,
        });
        if (recommendationError || !data?.length || !active) return [];
        const productIds = data.map(row => row.product_id);
        const products = await fetchCatalogProducts({ storeContext: activeStore, sectionId, productIds });
        return sortByIdOrder(products.filter(product => product.section_id === sectionId), productIds);
      }));
      return items.flat();
    }
    withTimeout(loadRecommendations()).then((items) => {
      if (active) setRecommendationResult({ key: recommendationKey, items });
    }).catch(() => {
      if (active) setRecommendationResult((current) => current?.key === recommendationKey
        ? current : { key: recommendationKey, items: [] });
    });
    return () => { active = false; };
  }, [userId, servicesMode, activeStore, recommendationKey]));

  // In-memory cache to guarantee instant subsequent loads
  const homeCacheRef = useRef(null);
  const homeRequestRef = useRef(0);

  useEffect(() => {
    if (!activeStore.id) {
      dispatch(fetchAdminStoreInfo());
    }
  }, [dispatch, activeStore.id]);

  useEffect(() => {
    if (!userId) return;
    supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('is_read', false)
      .then(({ count }) => {
        if (count !== null && count !== undefined) {
          setHasUnreadNotification(count > 0);
        }
      })
      .catch(() => {});
  }, [userId]);

  // Main data fetch across ALL categories
  const fetchHomepageData = useCallback(async (isRefresh = false) => {
    const requestId = ++homeRequestRef.current;
    const sectionKey = activeProductSections.map((section) => section.id).join(',');
    setLoadError(false);
    if (!isRefresh && homeCacheRef.current?.sectionKey === sectionKey) {
      const cached = homeCacheRef.current;
      setBanners(cached.banners);
      setBestDeals(cached.bestDeals);
      setPopularProducts(cached.popularProducts);
      setNewArrivals(cached.newArrivals);
      setCategoryProductsMap(cached.categoryProductsMap);
      setCategorySubcatsMap(cached.categorySubcatsMap);
      setPopularSubcategories(cached.popularSubcategories);
      setFeaturedBrands(cached.featuredBrands);
      setHasMainContent(true);
      setLoadingCategoryProducts(false);
      setLoadingBrands(false);
      setLoading(false);
      return;
    }

    let mainContentLoaded = false;
    try {
      setLoading(true);
      setLoadingCategoryProducts(true);
      setLoadingBrands(true);

      // Parallel batch 1: general discovery sections
      const [bannersRes, dealsRes, popRes, newRes, subcatsRes] = await withTimeout(
        Promise.all([
          // Banners
          supabase.from('banners').select('*').eq('is_active', true).order('sort_order'),
          // Best deals across multiple categories (mrp > price and discount_price > 0)
          supabase
            .from('products')
            .select('id, name, brand, mrp, price, discount_price, section_id, category_id, images, unit, stock_quantity, category:categories(item_type), variants:product_variants(id, price, label, mrp, is_default, is_active)')
            .eq('is_active', true)
            .gt('mrp', 0)
            .gt('discount_price', 0)
            .limit(20),
          // Popular products across categories (featured)
          supabase
            .from('products')
            .select('id, name, brand, mrp, price, discount_price, section_id, category_id, images, unit, stock_quantity, category:categories(item_type), variants:product_variants(id, price, label, mrp, is_default, is_active)')
            .eq('is_active', true)
            .eq('is_featured', true)
            .limit(16),
          // New arrivals across categories
          supabase
            .from('products')
            .select('id, name, brand, mrp, price, discount_price, section_id, category_id, images, unit, stock_quantity, category:categories(item_type), variants:product_variants(id, price, label, mrp, is_default, is_active), created_at')
            .eq('is_active', true)
            .order('created_at', { ascending: false })
            .limit(12),
          // L2 subcategories across all sections with images
          supabase
            .from('categories')
            .select('id, name, image_url, icon, section_id').neq('item_type', 'service')
            .is('parent_id', null)
            .eq('is_active', true)
            .order('sort_order')
            .limit(28),
        ]),
        12000
      );

      if (requestId !== homeRequestRef.current) return;
      if ([bannersRes, dealsRes, popRes, newRes, subcatsRes].every((result) => result.error)) {
        throw bannersRes.error;
      }
      const loadedBanners = bannersRes.data || [];
      const loadedDeals = dealsRes.data || [];
      const loadedPopular = popRes.data || [];
      const loadedNew = newRes.data || [];
      const allL2Subcats = subcatsRes.data || [];

      // Map subcategories by section
      const subcatsBySec = {};
      allL2Subcats.forEach((sub) => {
        if (!subcatsBySec[sub.section_id]) subcatsBySec[sub.section_id] = [];
        subcatsBySec[sub.section_id].push(sub);
      });

      // Filter popular subcategories for prominent display (categories with images)
      const popSubList = allL2Subcats
        .filter((c) => Boolean(c.image_url))
        .slice(0, 12);

      setBanners(loadedBanners);
      setBestDeals(loadedDeals);
      setPopularProducts(loadedPopular);
      setNewArrivals(loadedNew);
      setCategorySubcatsMap(subcatsBySec);
      setPopularSubcategories(popSubList);
      mainContentLoaded = true;
      setHasMainContent(true);
      setLoading(false);
      setRefreshing(false);

      // Parallel batch 2: products for EACH of the active L1 sections (4-8 per section)
      const secProdMap = {};
      if (activeProductSections.length > 0) {
        await withTimeout(Promise.all(
          activeProductSections.map(async (sec) => {
            const { data: prods } = await supabase
              .from('products')
              .select('id, name, brand, mrp, price, discount_price, section_id, category_id, images, unit, stock_quantity, category:categories(item_type), variants:product_variants(id, price, label, mrp, is_default, is_active)')
              .eq('section_id', sec.id)
              .eq('is_active', true)
              .limit(8);

            if (prods && prods.length > 0) {
              secProdMap[sec.id] = prods;
            }
          })
        ), 10000);
      }
      if (requestId !== homeRequestRef.current) return;
      setCategoryProductsMap(secProdMap);
      setLoadingCategoryProducts(false);

      // Parallel batch 3: Featured Brands from real database records
      const { data: brandProducts } = await withTimeout(supabase
        .from('products')
        .select('brand, section_id')
        .not('brand', 'is', null)
        .eq('is_active', true)
        .limit(200), 8000);

      const brandCounts = {};
      (brandProducts || []).forEach((p) => {
        if (p.brand && p.brand.trim()) {
          const b = p.brand.trim();
          brandCounts[b] = (brandCounts[b] || 0) + 1;
        }
      });

      const topBrands = Object.entries(brandCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([name, count]) => ({ name, count }));

      if (requestId !== homeRequestRef.current) return;
      setFeaturedBrands(topBrands);

      // Save to cache
      homeCacheRef.current = {
        sectionKey,
        banners: loadedBanners,
        bestDeals: loadedDeals,
        popularProducts: loadedPopular,
        newArrivals: loadedNew,
        categoryProductsMap: secProdMap,
        categorySubcatsMap: subcatsBySec,
        popularSubcategories: popSubList,
        featuredBrands: topBrands,
      };
    } catch (err) {
      console.error('Error fetching homepage data:', err);
      if (requestId === homeRequestRef.current && !mainContentLoaded) setLoadError(true);
    } finally {
      if (requestId === homeRequestRef.current) {
        setLoading(false);
        setLoadingCategoryProducts(false);
        setLoadingBrands(false);
        setRefreshing(false);
      }
    }
  }, [activeProductSections]);

  useEffect(() => {
    fetchHomepageData();
    return () => { homeRequestRef.current++; };
  }, [fetchHomepageData]);

  const onRefresh = async () => {
    setRefreshing(true);
    homeCacheRef.current = null;
    await fetchHomepageData(true);
  };

  const handleProductPress = (item) => {
    navigation.navigate('ProductDetail', {
      id: item.id,
      storeId: item.store_id || undefined,
    });
  };

  const handleToggleWishlist = (productId) => {
    requireAuth(translate("Sign in to save products to your wishlist."), { type: 'wishlist', productId }, () => {
      const wasWishlisted = wishlistIdSet.has(productId);
      dispatch(toggleWishlist({ userId, productId, wasWishlisted }));
    });
  };

  const handleL1CategoryPress = (section) => {
    dispatch(setActiveSection(section.id));
    navigation.navigate('Category', {
      sectionId: section.id,
      name: section.name,
      id: section.id,
    });
  };

  const handleL2CategoryPress = (subcat) => {
    navigation.navigate('ProductList', {
      title: subcat.name,
      source: 'category',
      categoryId: subcat.id,
      sectionId: subcat.section_id,
    });
  };

  const handleBrandPress = (brandName) => {
    navigation.navigate('Search', {
      initialQuery: brandName,
    });
  };

  // Section 3: Configurable Hero Banner
  const renderHeroBanner = () => {
    const defaultHeroBanners = [
      {
        id: 'promo-1',
        title: translate("Everything You Need, All in One Place"),
        subtitle: translate("Groceries, Fashion, Electronics, Home & more delivered to your door"),
        cta_text: 'Shop Now',
        target_type: 'category',
      },
      {
        id: 'promo-2',
        title: translate("Discover Great Deals Across Every Category"),
        subtitle: translate("Save up to 40% on fresh produce, daily essentials & household items"),
        cta_text: 'Explore Deals',
        target_type: 'category',
      },
      {
        id: 'promo-3',
        title: translate("Shop Everyday Essentials and More"),
        subtitle: translate("From local verified stores with fast doorstep delivery"),
        cta_text: 'Start Shopping',
        target_type: 'category',
      },
    ];

    const displayBanners = banners && banners.length > 0 ? banners : defaultHeroBanners;
    const showSkeleton = loading && !hasMainContent;
    const heroW = isDesktop && displayBanners.length > 1 ? Math.floor((innerWidth - 20) / 2) : innerWidth;

    if (showSkeleton) {
      return (
        <SkeletonRegion label={translate("Loading promotions")} style={styles.carouselContainer}>
          <View style={{ flexDirection: 'row', overflow: 'hidden', paddingHorizontal: pagePadding, gap: isDesktop ? 20 : SPACING.md }}>
            <HomeBannerSkeleton width={heroW} />
            <HomeBannerSkeleton width={heroW} />
          </View>
          <View style={styles.dotsRow}>
            <SkeletonBlock width={18} height={6} radius={3} />
            <SkeletonBlock width={6} height={6} radius={3} />
          </View>
        </SkeletonRegion>
      );
    }

    return (
      <View style={styles.carouselContainer}>
        <ScrollView
          horizontal
          pagingEnabled={!isDesktop}
          showsHorizontalScrollIndicator={false}
          snapToInterval={heroW + (isDesktop ? 20 : SPACING.md)}
          decelerationRate="fast"
          onScroll={(e) => {
            const offsetX = e.nativeEvent.contentOffset.x;
            const idx = Math.round(offsetX / (heroW + (isDesktop ? 20 : SPACING.md)));
            setActiveBannerIndex(idx);
          }}
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingHorizontal: pagePadding, gap: isDesktop ? 20 : SPACING.md }}
        >
          {displayBanners.map((banner, idx) => (
            <HomeBanner
              key={banner.id || idx}
              banner={banner}
              width={heroW}
              onPress={() => {
                const targetType = banner.target_type || banner.link_type;
                const targetId = banner.target_id || banner.link_target;
                if (targetType === 'category' && targetId) {
                  navigation.navigate('ProductList', { title: banner.title || translate("Products"), source: 'category', categoryId: targetId });
                } else if (targetType === 'product' && targetId) {
                  navigation.navigate('ProductDetail', { id: targetId });
                } else if (targetType === 'external_url' && targetId) {
                  Linking.openURL(targetId).catch(() => {});
                } else {
                  navigation.navigate('CategoriesTab', { screen: 'AllCategories' });
                }
              }}
            />
          ))}
        </ScrollView>
        {displayBanners.length > 1 && (
          <View style={styles.dotsRow}>
            {displayBanners.map((_, i) => (
              <View
                key={i}
                style={[
                  styles.dot,
                  activeBannerIndex === i ? styles.activeDot : null,
                ]}
              />
            ))}
          </View>
        )}
      </View>
    );
  };

  // Section 4: Shop by Category — ALL 7 L1 Categories
  const renderShopByCategoryL1 = () => {
    // 7 cards per row on large desktop, 4 on tablet, 2 on mobile
    const l1Cols = isDesktop ? Math.min(activeProductSections.length || 7, 7) : isTablet ? 4 : 2;
    const l1CardWidth = Math.floor((innerWidth - cardGap * (l1Cols - 1)) / l1Cols);

    return (
      <View style={[styles.sectionBlock, { paddingHorizontal: pagePadding, marginTop: 24 }]}>
        <View style={styles.sectionHeaderRow}>
          <View>
            <Text style={[styles.sectionTitle, isDesktop && styles.sectionTitleDesktop]}>{translate("Shop by Category")} </Text>
          </View>
          <TouchableOpacity
            style={styles.seeAllBtn}
            onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories' })}
            activeOpacity={0.7}
          >
            <Text style={styles.seeAllText}>{translate("All Categories")}</Text>
            <ChevronRight size={15} color="#07843D" strokeWidth={2.5} />
          </TouchableOpacity>
        </View>

        {activeProductSections.length === 0 && catalogLoading && (
          <SkeletonRegion label={translate("Loading departments")}>
            <View style={[styles.l1CategoryGrid, { gap: cardGap }]}>
              <SkeletonRows count={l1Cols} renderRow={() => (
                <View style={[styles.l1Card, { width: l1CardWidth }]}>
                  <SkeletonBlock style={styles.l1ImageContainer} />
                  <View style={styles.l1CardInfo}>
                    <SkeletonLine width="65%" height={9} lineHeight={16} style={{ width: '100%', alignItems: 'center' }} />
                    <SkeletonBlock width={38} height={8} style={{ marginTop: 5, marginBottom: 7 }} />
                  </View>
                </View>
              )} />
            </View>
          </SkeletonRegion>
        )}
        <View style={[styles.l1CategoryGrid, { gap: cardGap }]}>
          {activeProductSections.map((sec) => {
            const meta = L1_CATEGORY_METADATA[sec.name] || {
              image: null,
              tag: 'Shop Now',
              itemCountText: 'Explore',
              themeColor: sec.theme_color || '#07843D',
            };
            const Icon = getCategoryIcon(sec.name);

            return (
              <TouchableOpacity
                key={sec.id}
                onPress={() => handleL1CategoryPress(sec)}
                activeOpacity={0.82}
                style={[styles.l1Card, { width: l1CardWidth }, webCursor]}
                accessibilityRole="button"
                accessibilityLabel={translate("Open {0}", [sec.name])}
              >
                <View style={styles.l1ImageContainer}>
                  {meta.image ? (
                    <ImageWithFallback
                      uri={meta.image}
                      style={styles.l1Image}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={[styles.l1FallbackIcon, { backgroundColor: meta.themeColor + '18' }]}>
                      <Icon size={32} color={meta.themeColor} strokeWidth={1.9} />
                    </View>
                  )}
                  <View style={[styles.l1Badge, { backgroundColor: meta.themeColor }]}>
                    <Text style={styles.l1BadgeText}>{meta.tag}</Text>
                  </View>
                </View>
                <View style={styles.l1CardInfo}>
                  <Text style={styles.l1Name} numberOfLines={2}>
                    {sec.name}
                  </Text>
                  <Text style={styles.l1ItemCount}>
                    {meta.itemCountText}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    );
  };

  // Section 5: Best Deals For You (Cross-category discounted products)
  const renderRailPlaceholder = (title, subtitle, badge = false) => (
    <View style={styles.sectionBlock}>
      <View style={[styles.sectionHeaderRow, { paddingHorizontal: pagePadding }]}>
        <View>
          {badge && <SkeletonLine width={95} lineHeight={20} height={8} style={{ marginBottom: 3 }} />}
          <Text style={[styles.sectionTitle, isDesktop && styles.sectionTitleDesktop]}>{title}</Text>
          {subtitle && <Text style={styles.sectionSub}>{subtitle}</Text>}
        </View>
        <SkeletonBlock width={55} height={13} />
      </View>
      <ProductRailSkeleton cardWidth={productCardWidth} label={translate("Loading {0}", [title.toLowerCase()])} badge={badge} />
    </View>
  );

  const renderBestDealsRail = () => {
    if (loading && !hasMainContent) return renderRailPlaceholder('Best Deals for You', 'Discounted picks across every category', true);
    if (bestDeals.length === 0) return null;

    return (
      <View style={styles.sectionBlock}>
        <View style={[styles.sectionHeaderRow, { paddingHorizontal: pagePadding }]}>
          <View>
            <View style={styles.tagBadgeRow}>
              <Tag size={12} color="#dc2626" strokeWidth={2.4} />
              <Text style={styles.tagBadgeText}>{translate("HANDPICKED DEALS")}</Text>
            </View>
            <Text style={[styles.sectionTitle, isDesktop && styles.sectionTitleDesktop]}>{translate("Best Deals for You")} </Text>
            <Text style={styles.sectionSub}>{translate("Discounted picks across every category")} </Text>
          </View>
          <TouchableOpacity
            style={styles.seeAllBtn}
            onPress={() => navigation.navigate('ProductList', { title: translate("Best Deals"), source: 'popular' })}
            activeOpacity={0.7}
          >
            <Text style={styles.seeAllText}>{translate("See All")}</Text>
            <ChevronRight size={15} color="#07843D" strokeWidth={2.5} />
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: pagePadding, gap: cardGap }}
        >
          {bestDeals.map((item) => (
            <View key={item.id} style={{ width: productCardWidth }}>
              <ProductCard
                product={item}
                themeColor="#07843D"
                onPress={handleProductPress}
                isWishlisted={wishlistIdSet.has(item.id)}
                onToggleWishlist={handleToggleWishlist}
              />
            </View>
          ))}
        </ScrollView>
      </View>
    );
  };

  const renderRecommendations = () => recommendationKey && !currentRecommendations ? (
    <View style={styles.sectionBlock}>
      <Text style={[styles.sectionTitle, isDesktop && styles.sectionTitleDesktop, { paddingHorizontal: pagePadding, marginBottom: SPACING.md }]}>{translate("Recommended for you")} </Text>
      <SkeletonRegion label={translate("Loading recommendations")}>
        <View style={{ flexDirection: 'row', overflow: 'hidden', paddingHorizontal: pagePadding, gap: cardGap }}>
          <SkeletonRows count={Math.ceil(innerWidth / (productCardWidth + cardGap)) + 1} renderRow={() => (
            <View style={{ width: productCardWidth }}>
              <SkeletonLine width="55%" style={styles.sectionSub} />
              <ProductCardSkeleton roomy={wide} />
            </View>
          )} />
        </View>
      </SkeletonRegion>
    </View>
  ) : recommendations.length > 0 && (
    <View style={styles.sectionBlock}>
      <Text style={[styles.sectionTitle, isDesktop && styles.sectionTitleDesktop, { paddingHorizontal: pagePadding, marginBottom: SPACING.md }]}>{translate("Recommended for you")} </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: pagePadding, gap: cardGap }}>
        {recommendations.map(item => (
          <View key={item.id} style={{ width: productCardWidth }}>
            <Text style={styles.sectionSub} numberOfLines={1}>{sections.find(s => s.id === item.section_id)?.name}</Text>
            <ProductCard product={item} onPress={handleProductPress} isWishlisted={wishlistIdSet.has(item.id)}
              onToggleWishlist={handleToggleWishlist} />
          </View>
        ))}
      </ScrollView>
    </View>
  );

  // Section 6: Popular Products Across All Categories
  const renderPopularProducts = () => {
    if (loading && !hasMainContent) return renderRailPlaceholder('Popular Products', 'Trending across all categories', true);
    if (popularProducts.length === 0) return null;

    return (
      <View style={styles.sectionBlock}>
        <View style={[styles.sectionHeaderRow, { paddingHorizontal: pagePadding }]}>
          <View>
            <View style={styles.tagBadgeRow}>
              <Flame size={12} color="#ea580c" strokeWidth={2.4} />
              <Text style={[styles.tagBadgeText, { color: '#ea580c' }]}>{translate("TRENDING NOW")}</Text>
            </View>
            <Text style={[styles.sectionTitle, isDesktop && styles.sectionTitleDesktop]}>{translate("Popular Products")} </Text>
            <Text style={styles.sectionSub}>{translate("Most loved items across Door2Life")} </Text>
          </View>
          <TouchableOpacity
            style={styles.seeAllBtn}
            onPress={() => navigation.navigate('ProductList', { title: translate("Popular Products"), source: 'latest' })}
            activeOpacity={0.7}
          >
            <Text style={styles.seeAllText}>{translate("See All")}</Text>
            <ChevronRight size={15} color="#07843D" strokeWidth={2.5} />
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: pagePadding, gap: cardGap }}
        >
          {popularProducts.map((item) => (
            <View key={item.id} style={{ width: productCardWidth }}>
              <ProductCard
                product={item}
                themeColor="#07843D"
                onPress={handleProductPress}
                isWishlisted={wishlistIdSet.has(item.id)}
                onToggleWishlist={handleToggleWishlist}
              />
            </View>
          ))}
        </ScrollView>
      </View>
    );
  };

  // Section 7: Separate Product Sections for EVERY Active L1 Category
  const renderL1CategorySections = () => {
    return activeProductSections.map((sec) => {
      const prods = categoryProductsMap[sec.id] || [];
      const subcats = categorySubcatsMap[sec.id] || [];
      if (prods.length === 0 && !loadingCategoryProducts) return null;

      const meta = L1_CATEGORY_METADATA[sec.name] || {
        themeColor: sec.theme_color || '#07843D',
      };
      const accent = meta.themeColor;
      const Icon = getCategoryIcon(sec.name);

      return (
        <View key={sec.id} style={styles.sectionBlock}>
          {/* Category Heading & View All */}
          <View style={[styles.sectionHeaderRow, { paddingHorizontal: pagePadding }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={[styles.secIconBox, { backgroundColor: accent + '18' }]}>
                <Icon size={20} color={accent} strokeWidth={2.2} />
              </View>
              <View>
                <Text style={[styles.sectionTitle, isDesktop && styles.sectionTitleDesktop]}>
                  {sec.name}
                </Text>
                <Text style={styles.sectionSub}>{translate("Top picks & essentials from")} {sec.name}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.seeAllBtn}
              onPress={() => handleL1CategoryPress(sec)}
              activeOpacity={0.7}
            >
              <Text style={[styles.seeAllText, { color: accent }]}>{translate("View All")}</Text>
              <ChevronRight size={15} color={accent} strokeWidth={2.5} />
            </TouchableOpacity>
          </View>

          {/* L2 Category Shortcuts / Quick Filter Chips */}
          {subcats.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: pagePadding, gap: 8, paddingBottom: 10 }}
            >
              {subcats.slice(0, 8).map((sub) => (
                <TouchableOpacity
                  key={sub.id}
                  onPress={() => handleL2CategoryPress(sub)}
                  style={[styles.l2ShortcutChip, webCursor]}
                  activeOpacity={0.75}
                >
                  <Text style={styles.l2ShortcutText}>{sub.name}</Text>
                  <ChevronRight size={12} color={COLORS.textMuted} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {/* Product Rail for this L1 Category */}
          {prods.length === 0 ? (
            <ProductRailSkeleton cardWidth={productCardWidth} label={translate("Loading {0}", [sec.name])} />
          ) : <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: pagePadding, gap: cardGap }}
          >
            {prods.map((item) => (
              <View key={item.id} style={{ width: productCardWidth }}>
                <ProductCard
                  product={item}
                  themeColor={accent}
                  onPress={handleProductPress}
                  isWishlisted={wishlistIdSet.has(item.id)}
                  onToggleWishlist={handleToggleWishlist}
                />
              </View>
            ))}
          </ScrollView>}
        </View>
      );
    });
  };

  // Section 8: Popular L2 Subcategories
  const renderPopularSubcategories = () => {
    const subCardWidth = isDesktop ? 120 : isTablet ? 110 : 96;
    if (popularSubcategories.length === 0 && !(loading && !hasMainContent)) return null;

    return (
      <View style={styles.sectionBlock}>
        <View style={[styles.sectionHeaderRow, { paddingHorizontal: pagePadding }]}>
          <View>
            <Text style={[styles.sectionTitle, isDesktop && styles.sectionTitleDesktop]}>{translate("Popular Subcategories")} </Text>
            <Text style={styles.sectionSub}>{translate("Commonly browsed by shoppers")} </Text>
          </View>
          <TouchableOpacity
            style={styles.seeAllBtn}
            onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories' })}
            activeOpacity={0.7}
          >
            <Text style={styles.seeAllText}>{translate("Browse All")}</Text>
            <ChevronRight size={15} color="#07843D" strokeWidth={2.5} />
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: pagePadding, gap: 14 }}
        >
          {popularSubcategories.length === 0 && (
            <SkeletonRegion label={translate("Loading popular subcategories")}>
              <View style={{ flexDirection: 'row', gap: cardGap }}>
                <SkeletonRows count={Math.ceil(innerWidth / (subCardWidth + cardGap)) + 1} renderRow={() => (
                  <View style={[styles.popSubCard, { width: subCardWidth }]}>
                    <SkeletonBlock style={styles.popSubImageWrapper} />
                    <SkeletonLine width="74%" height={9} style={{ width: '100%', alignItems: 'center' }} />
                  </View>
                )} />
              </View>
            </SkeletonRegion>
          )}
          {popularSubcategories.map((sub) => {
            const Icon = getCategoryIcon(sub.name);
            return (
              <TouchableOpacity
                key={sub.id}
                onPress={() => handleL2CategoryPress(sub)}
                activeOpacity={0.8}
                style={[styles.popSubCard, { width: subCardWidth }, webCursor]}
                accessibilityRole="button"
                accessibilityLabel={sub.name}
              >
                <View style={styles.popSubImageWrapper}>
                  {sub.image_url ? (
                    <ImageWithFallback
                      uri={thumbnailUrl(sub.image_url, 120, 120)}
                      style={styles.popSubImage}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={styles.popSubIconBox}>
                      <Icon size={24} color="#07843D" />
                    </View>
                  )}
                </View>
                <Text style={styles.popSubName} numberOfLines={2}>
                  {sub.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
    );
  };

  // Section 9: New Arrivals
  const renderNewArrivals = () => {
    if (loading && !hasMainContent) return renderRailPlaceholder('New Arrivals', 'Freshly added to the catalog', true);
    if (newArrivals.length === 0) return null;

    return (
      <View style={styles.sectionBlock}>
        <View style={[styles.sectionHeaderRow, { paddingHorizontal: pagePadding }]}>
          <View>
            <View style={styles.tagBadgeRow}>
              <Clock size={12} color="#0284c7" strokeWidth={2.4} />
              <Text style={[styles.tagBadgeText, { color: '#0284c7' }]}>{translate("JUST IN")}</Text>
            </View>
            <Text style={[styles.sectionTitle, isDesktop && styles.sectionTitleDesktop]}>{translate("New Arrivals")} </Text>
            <Text style={styles.sectionSub}>{translate("Freshly added to the catalog")} </Text>
          </View>
          <TouchableOpacity
            style={styles.seeAllBtn}
            onPress={() => navigation.navigate('ProductList', { title: translate("New Arrivals"), source: 'latest' })}
            activeOpacity={0.7}
          >
            <Text style={styles.seeAllText}>{translate("See All")}</Text>
            <ChevronRight size={15} color="#07843D" strokeWidth={2.5} />
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: pagePadding, gap: cardGap }}
        >
          {newArrivals.map((item) => (
            <View key={item.id} style={{ width: productCardWidth }}>
              <ProductCard
                product={item}
                themeColor="#07843D"
                onPress={handleProductPress}
                isWishlisted={wishlistIdSet.has(item.id)}
                onToggleWishlist={handleToggleWishlist}
              />
            </View>
          ))}
        </ScrollView>
      </View>
    );
  };

  // Section 10: Featured Brands (real DB brands)
  const renderFeaturedBrands = () => {
    if (featuredBrands.length === 0 && !loadingBrands) return null;

    return (
      <View style={styles.sectionBlock}>
        <View style={[styles.sectionHeaderRow, { paddingHorizontal: pagePadding }]}>
          <View>
            <Text style={[styles.sectionTitle, isDesktop && styles.sectionTitleDesktop]}>{translate("Featured Brands")} </Text>
            <Text style={styles.sectionSub}>{translate("Genuine items from certified manufacturers")} </Text>
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: pagePadding, gap: 12 }}
        >
          {!featuredBrands.length && loadingBrands && (
            <SkeletonRegion label={translate("Loading featured brands")}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <SkeletonRows count={wide ? 6 : 4} renderRow={() => (
                  <View style={styles.brandCard}>
                    <SkeletonBlock style={styles.brandIconCircle} />
                    <SkeletonLine width={58} height={9} style={{ marginTop: 6 }} />
                    <SkeletonLine width={44} height={8} lineHeight={16} />
                  </View>
                )} />
              </View>
            </SkeletonRegion>
          )}
          {featuredBrands.map((b) => (
            <TouchableOpacity
              key={b.name}
              onPress={() => handleBrandPress(b.name)}
              activeOpacity={0.8}
              style={[styles.brandCard, webCursor]}
            >
              <View style={styles.brandIconCircle}>
                <Text style={styles.brandInitial}>{b.name.charAt(0)}</Text>
              </View>
              <Text style={styles.brandName} numberOfLines={1}>
                {b.name}
              </Text>
              <Text style={styles.brandCount}>
                {b.count} {translate("products")} </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
    );
  };

  // Section 11: Trust row
  const renderTrustRow = () => {
    return (
      <View style={[styles.trustRow, { paddingHorizontal: pagePadding }]}>
        {TRUST.map(({ Icon, title, sub }) => (
          <View key={title} style={styles.trustItem}>
            <View style={[styles.trustIcon, { backgroundColor: '#07843D' + '14' }]}>
              <Icon size={22} color="#07843D" strokeWidth={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.trustTitle} numberOfLines={1}>{title}</Text>
              <Text style={styles.trustSub} numberOfLines={1}>{sub}</Text>
            </View>
          </View>
        ))}
      </View>
    );
  };

  const renderServicesMode = () => <TouchableOpacity onPress={() => navigation.navigate('ServiceCategories')}>
    <Text style={styles.sectionTitle}>{translate("Browse Services")}</Text>
  </TouchableOpacity>;

  const searchLabel = servicesMode ? translate("Search services") : translate("Search products");
  const activeModeLabel = servicesMode ? translate("Services") : translate("Products");
  const otherMode = servicesMode ? 'products' : 'services';

  const openSearch = () => navigation.navigate('Search');

  const renderHeaderNotifications = () => (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={hasUnreadNotification ? translate("Notifications, unread") : translate("Notifications")}
      onPress={() =>
        requireAuth(translate("Sign in to view notifications."), null, () =>
          navigation.navigate('OrdersTab', { screen: 'Notifications' })
        )
      }
      style={styles.actionCircleBtn}
      activeOpacity={0.7}
    >
      <Bell size={19} color={COLORS.textPrimary} strokeWidth={2} />
      {hasUnreadNotification && <View style={styles.unreadDot} />}
    </TouchableOpacity>
  );

  const renderHeaderCart = () => (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={cartCount ? translate("Cart, {0} items", [cartCount]) : translate("Cart")}
      onPress={() => navigation.navigate('CartTab', { screen: 'Cart' })}
      style={styles.actionCircleBtn}
      activeOpacity={0.7}
    >
      <ShoppingCart size={19} color={COLORS.textPrimary} strokeWidth={2} />
      {cartCount > 0 && (
        <View style={styles.cartBadge}>
          <Text style={styles.cartBadgeText}>{cartCount > 99 ? '99+' : cartCount}</Text>
        </View>
      )}
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      {!showDesktopHeader && <StatusBar style="dark" />}
      {showDesktopHeader && <ActiveStoreBanner />}
      <ScrollView
        ref={scrollRef}
        onScroll={showDesktopHeader ? undefined : handleHomeScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#07843D" />}
        contentContainerStyle={{ paddingBottom: showFooter ? 0 : 24 }}
      >
        {!showDesktopHeader && (
          <LinearGradient
            colors={servicesMode ? COLORS.gradientServices : ['#E6F6EB', '#F5FAF7', '#FFFFFF']}
            style={[styles.mobileHeader, { paddingTop: insets.top + (isWeb ? 20 : 8) }, compactHeader && styles.hiddenHeader]}
            onLayout={event => { expandedHeaderHeight.current = event.nativeEvent.layout.height; }}
            pointerEvents={compactHeader ? 'none' : 'auto'}
            accessibilityElementsHidden={compactHeader}
            importantForAccessibility={compactHeader ? 'no-hide-descendants' : 'auto'}
          >
            <View style={styles.mobileTitleRow}>
              <View style={styles.brandRow}>
                <Image source={require('../../../assets/icon.png')} style={styles.appLogo} resizeMode="cover" />
                <View style={styles.brandTextCol}>
                  <Text style={styles.appName} numberOfLines={1}>Door2Life</Text>
                  <LocationSelector />
                </View>
              </View>

              <View style={styles.headerActions}>
                {renderHeaderNotifications()}
                {!servicesMode && renderHeaderCart()}
              </View>
            </View>

            <ProductsServicesToggle onMode={mode => { if (mode === 'services') navigation.navigate('ServiceCategories'); }} style={styles.expandedModeToggle} />

            <View style={styles.mobileSearchRow}>
              <TouchableOpacity
                style={styles.searchBar}
                accessibilityRole="button"
                onPress={openSearch}
                activeOpacity={0.85}
              >
                <Search size={18} color="#65736B" />
                <Text style={styles.searchText} numberOfLines={1}>
                  {servicesMode ? searchLabel : translate("Search for products, brands and more…")}
                </Text>
              </TouchableOpacity>
            </View>

            {!servicesMode && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.mobileL1BarScroll}
              >
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={translate("All categories")}
                  style={[styles.mobileL1Chip, styles.mobileL1ChipActive]}
                  onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories' })}
                >
                  <LayoutGrid size={14} color="#FFFFFF" strokeWidth={2.4} />
                  <Text style={[styles.mobileL1ChipText, styles.mobileL1ChipTextActive]}>{translate("All")}</Text>
                </TouchableOpacity>
                {activeProductSections.map(section => (
                  <TouchableOpacity
                    key={section.id}
                    accessibilityRole="button"
                    onPress={() => handleL1CategoryPress(section)}
                    style={styles.mobileL1Chip}
                  >
                    <Text style={styles.mobileL1ChipText}>{section.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
          </LinearGradient>
        )}

        {!showDesktopHeader && <ActiveStoreBanner />}

        {!servicesMode && loadError && (
          <TouchableOpacity accessibilityRole="button" onPress={() => fetchHomepageData(true)}
            style={{ paddingHorizontal: pagePadding, paddingVertical: SPACING.lg }}>
            <Text style={styles.viewAllText}>{translate("Unable to load the catalog. Retry")}</Text>
          </TouchableOpacity>
        )}
        {servicesMode ? (
          renderServicesMode()
        ) : (
          <>
            {/* SECTION 3: Hero Banner */}
            {renderHeroBanner()}

            {renderTrustRow()}

            {/* SECTION 4: Shop by Category — ALL 7 L1 Categories */}
            {renderShopByCategoryL1()}

            {/* SECTION 5: Best Deals for You */}
            {renderBestDealsRail()}

            {/* SECTION 6: Popular Products Across All Categories */}
            {renderPopularProducts()}
            {renderRecommendations()}

            {/* SECTION 7: Shop by Main Category — Separate Sections for EVERY L1 Category */}
            {renderL1CategorySections()}

            {/* SECTION 8: Popular Subcategories */}
            {renderPopularSubcategories()}

            {/* SECTION 9: New Arrivals */}
            {renderNewArrivals()}

            {/* SECTION 10: Featured Brands */}
            {renderFeaturedBrands()}

            {/* Services CTA Banner (Products mode) */}
            <View style={{ paddingHorizontal: pagePadding, marginTop: 16, marginBottom: 20 }}>
              <LinearGradient
                colors={['#FFE8D6', '#FFF6EE']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.svcCta}
              >
                <View style={styles.svcCtaIcon}>
                  <Wrench size={32} color={COLORS.service} strokeWidth={2} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.svcCtaTitle}>{translate("Need Home Repairs or Servicing?")}</Text>
                  <Text style={styles.svcCtaSub}>{translate("Book trusted local professionals for plumbing, electricians, cleaning & appliances.")} </Text>
                </View>
                <TouchableOpacity
                  style={styles.svcCtaBtn}
                  onPress={() => openMode('services')}
                  activeOpacity={0.85}
                >
                  <Text style={styles.svcCtaBtnText}>{translate("Browse Services")}</Text>
                  <ArrowRight size={16} color="#FFFFFF" />
                </TouchableOpacity>
              </LinearGradient>
            </View>
          </>
        )}

        {showFooter && <DesktopFooter />}
      </ScrollView>

      {!showDesktopHeader && compactHeader && (
        <View style={[styles.compactHeader, { paddingTop: insets.top + 6 }]}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={translate("Door2Life, back to top")}
            onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: false })}
            activeOpacity={0.75}
            style={styles.compactLogoButton}
          >
            <Image source={require('../../../assets/icon.png')} style={styles.compactLogo} resizeMode="cover" />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={translate("{0} mode, switch to {1}", [activeModeLabel, otherMode])}
            onPress={() => openMode(otherMode)}
            activeOpacity={0.75}
            style={[styles.compactModeButton, servicesMode && styles.compactServicesMode]}
          >
            <Text style={[styles.compactModeLabel, servicesMode && styles.compactServicesModeLabel]} numberOfLines={1}>
              {activeModeLabel}
            </Text>
            <ArrowLeftRight size={13} color={servicesMode ? '#A6471A' : '#086235'} />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={searchLabel}
            onPress={openSearch}
            style={styles.actionCircleBtn}
            activeOpacity={0.7}
          >
            <Search size={19} color={COLORS.textPrimary} strokeWidth={2} />
          </TouchableOpacity>
          {renderHeaderNotifications()}
          {renderHeaderCart()}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  mobileHeader: {
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E3EBE6',
  },
  mobileTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: SPACING.lg,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  appLogo: {
    width: 38,
    height: 38,
    borderRadius: 10,
  },
  brandTextCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  appName: {
    fontFamily: 'PlusJakartaSans_800ExtraBold',
    fontSize: 20,
    letterSpacing: -0.5,
    color: '#14201A',
    lineHeight: 24,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E3EBE6',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    ...(isWeb ? { cursor: 'pointer' } : {}),
  },
  unreadDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  cartBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    backgroundColor: '#EF4444',
    borderRadius: 9,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  cartBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontFamily: 'PlusJakartaSans_700Bold',
  },
  mobileSearchRow: {
    paddingHorizontal: SPACING.lg,
    marginBottom: 8,
  },
  searchBar: {
    minHeight: 44,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: '#E3EBE6',
    borderRadius: 22,
    paddingHorizontal: 14,
    shadowColor: '#14201A',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
    ...(isWeb ? { cursor: 'pointer' } : {}),
  },
  searchText: {
    ...FONTS.medium,
    fontSize: 13,
    color: '#65736B',
    flex: 1,
  },
  mobileL1BarScroll: {
    paddingHorizontal: SPACING.lg,
    gap: 8,
    paddingTop: 4,
    paddingBottom: 4,
  },
  mobileL1Chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE5E1',
    ...(isWeb ? { cursor: 'pointer' } : {}),
  },
  mobileL1ChipActive: {
    backgroundColor: '#07843D',
    borderColor: '#07843D',
  },
  mobileL1ChipText: {
    ...FONTS.semibold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  mobileL1ChipTextActive: {
    ...FONTS.bold,
    color: COLORS.white,
  },
  expandedModeToggle: {
    marginHorizontal: SPACING.lg,
    marginVertical: 10,
  },
  hiddenHeader: isWeb ? { visibility: 'hidden' } : { opacity: 0 },
  compactHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    elevation: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingBottom: 6,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: '#E3EBE6',
  },
  compactLogoButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    ...(isWeb ? { cursor: 'pointer' } : {}),
  },
  compactLogo: {
    width: 31,
    height: 31,
    borderRadius: 8,
  },
  compactModeButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 6,
    borderRadius: 12,
    backgroundColor: '#EAF7EE',
    ...(isWeb ? { cursor: 'pointer' } : {}),
  },
  compactModeLabel: {
    ...FONTS.bold,
    fontSize: 13,
    color: '#086235',
    flexShrink: 1,
  },
  compactServicesMode: {
    backgroundColor: '#FFF2E8',
  },
  compactServicesModeLabel: {
    color: '#A6471A',
  },
  carouselContainer: {
    marginTop: 14,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#D1E6D9',
  },
  activeDot: {
    width: 18,
    backgroundColor: '#07843D',
  },
  sectionBlock: {
    marginBottom: 30,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sectionTitle: {
    fontFamily: 'PlusJakartaSans_800ExtraBold',
    fontSize: 20,
    letterSpacing: -0.4,
    color: COLORS.textPrimary,
  },
  sectionTitleDesktop: {
    fontSize: 23,
  },
  sectionSub: {
    ...FONTS.regular,
    fontSize: 12.5,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
    paddingHorizontal: 4,
    ...(isWeb ? { cursor: 'pointer' } : {}),
  },
  seeAllText: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 13,
    color: '#07843D',
  },
  tagBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 3,
  },
  tagBadgeText: {
    ...FONTS.bold,
    fontSize: 10,
    color: '#dc2626',
    letterSpacing: 0.5,
  },
  l1CategoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  l1Card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E6ECE8',
    shadowColor: '#14201A',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
    alignItems: 'center',
  },
  l1ImageContainer: {
    width: '100%',
    aspectRatio: 1.1,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#F3F6F4',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  l1Image: {
    width: '100%',
    height: '100%',
  },
  l1FallbackIcon: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  l1Badge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  l1BadgeText: {
    color: '#FFFFFF',
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 9,
    letterSpacing: 0.3,
  },
  l1CardInfo: {
    marginTop: 8,
    alignItems: 'center',
    width: '100%',
  },
  l1Name: {
    fontFamily: 'PlusJakartaSans_800ExtraBold',
    fontSize: 13,
    color: COLORS.textPrimary,
    textAlign: 'center',
    lineHeight: 16,
  },
  l1ItemCount: {
    ...FONTS.medium,
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  secIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  l2ShortcutChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE5E1',
  },
  l2ShortcutText: {
    ...FONTS.semibold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  popSubCard: {
    alignItems: 'center',
    gap: 6,
  },
  popSubImageWrapper: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E6ECE8',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#14201A',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  popSubImage: {
    width: '100%',
    height: '100%',
  },
  popSubIconBox: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  popSubName: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 11.5,
    color: COLORS.textPrimary,
    textAlign: 'center',
    lineHeight: 14,
  },
  brandCard: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E6ECE8',
    alignItems: 'center',
    minWidth: 110,
    shadowColor: '#14201A',
    shadowOpacity: 0.03,
    shadowRadius: 5,
    elevation: 1,
  },
  brandIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F3F6F4',
    borderWidth: 1,
    borderColor: '#E0E7E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  brandInitial: {
    fontFamily: 'PlusJakartaSans_800ExtraBold',
    fontSize: 18,
    color: '#07843D',
  },
  brandName: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 13,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  brandCount: {
    ...FONTS.regular,
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  trustRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    paddingVertical: 18,
    marginVertical: 14,
    backgroundColor: '#F4FAF6',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#DFECE4',
    justifyContent: 'space-between',
  },
  trustItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 150,
  },
  trustIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trustTitle: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  trustSub: {
    ...FONTS.regular,
    fontSize: 11,
    color: COLORS.textMuted,
  },
  svcCta: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 22,
    borderRadius: 20,
    gap: 16,
    flexWrap: 'wrap',
  },
  svcCtaIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFF0E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  svcCtaTitle: {
    fontFamily: 'PlusJakartaSans_800ExtraBold',
    fontSize: 17,
    color: COLORS.textPrimary,
    marginBottom: 3,
  },
  svcCtaSub: {
    ...FONTS.regular,
    fontSize: 12.5,
    color: COLORS.textSecondary,
    lineHeight: 17,
  },
  svcCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.service,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 18,
    marginLeft: 'auto',
    ...(isWeb ? { cursor: 'pointer' } : {}),
  },
  svcCtaBtnText: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 13,
    color: '#FFFFFF',
  },
  servicesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
