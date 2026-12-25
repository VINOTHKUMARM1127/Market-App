import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
  RefreshControl,
  Image,
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight, ArrowRight, Sparkles, Tag, ShoppingBag, ShieldCheck, Truck } from 'lucide-react-native';
import supabase from '../../lib/supabase';
import { selectSections, selectGroups, setActiveSection } from '../../store/slices/themeSlice';
import { selectWishlistIdSet, toggleWishlist } from '../../store/slices/wishlistSlice';
import ProductCard from '../../components/ProductCard';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import { ProductRailSkeleton } from '../../components/ProductGridSkeleton';
import DesktopFooter from '../../components/DesktopFooter';
import ImageWithFallback from '../../components/ImageWithFallback';
import ActiveStoreBanner from '../../components/ActiveStoreBanner';
import { getCategoryIcon } from '../../lib/categoryIcons';
import { thumbnailUrl } from '../../lib/imageUtils';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import useRequireAuth from '../../hooks/useRequireAuth';

const isWeb = Platform.OS === 'web';
const webCursor = isWeb ? { cursor: 'pointer' } : {};

export default function CategoryScreen({ route, navigation }) {
  useCustomerLanguage();
  const insets = useSafeAreaInsets();
  const dispatch = useDispatch();
  const requireAuth = useRequireAuth();
  const wishlistIdSet = useSelector(selectWishlistIdSet);
  const sections = useSelector(selectSections);
  const groups = useSelector(selectGroups);
  const { isDesktop, isTablet, showDesktopHeader, pagePadding, cardGap, innerWidth, showFooter, actualContainerWidth } = useResponsiveLayout();
  const wide = isDesktop || isTablet;

  const { profile, user } = useSelector((state) => state.auth);
  const userId = user?.id || profile?.id;

  const rawSectionId = route.params?.sectionId || route.params?.id || route.params?.categoryId;
  const initialName = route.params?.name;

  // Resolve active section
  const currentSection = sections.find((s) => s.id === rawSectionId) ||
    sections.find((s) => s.name?.toLowerCase() === initialName?.toLowerCase()) ||
    null;

  const sectionId = currentSection?.id || rawSectionId;
  const sectionName = currentSection?.name || initialName || 'Category';
  const sectionColor = currentSection?.theme_color || '#07843D';

  const [failure, setFailure] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [categoryResult, setCategoryResult] = useState(null);

  // Cache to avoid refetching on every tab switch
  const categoryCacheRef = useRef(new Map());
  const sectionRequestRef = useRef(0);
  const current = categoryResult?.sectionId === sectionId
    ? categoryResult?.data : categoryCacheRef.current.get(sectionId);
  const { l2Categories = [], l3Map = {}, deals = [], l2ProductsMap = {} } = current || {};
  const loadError = failure?.sectionId === sectionId ? failure?.message : null;
  const loading = !current && !loadError;

  const fetchCategoryData = useCallback(async (isRefresh = false) => {
    const requestId = ++sectionRequestRef.current;
    setFailure(null);
    if (!sectionId) {
      setFailure({ sectionId, message: translate("Select a category to browse products.") });
      setRefreshing(false);
      return;
    }

    if (!isRefresh && categoryCacheRef.current.has(sectionId)) {
      const cached = categoryCacheRef.current.get(sectionId);
      setCategoryResult({ sectionId, data: cached });
      return;
    }

    async function loadCategory() {
      // 1. Fetch L2 subcategories for this L1 section
      const { data: l2Data, error: l2Err } = await supabase
        .from('categories')
        .select('id, name, image_url, icon, sort_order')
        .eq('section_id', sectionId)
        .is('parent_id', null)
        .eq('is_active', true)
        .order('sort_order');

      if (l2Err) throw l2Err;
      const l2List = l2Data || [];
      const l2Ids = l2List.map((c) => c.id);

      // 2. Fetch L3 categories for these L2s
      let l3Data = [];
      if (l2Ids.length > 0) {
        const { data: l3Res } = await supabase
          .from('categories')
          .select('id, name, parent_id, image_url, icon, sort_order')
          .in('parent_id', l2Ids)
          .eq('is_active', true)
          .order('sort_order');
        l3Data = l3Res || [];
      }

      const mapL3 = {};
      l3Data.forEach((l3) => {
        if (!mapL3[l3.parent_id]) mapL3[l3.parent_id] = [];
        mapL3[l3.parent_id].push(l3);
      });

      // 3. Fetch Deals for this section (products with mrp > price and discount_price > 0)
      const { data: dealsData } = await supabase
        .from('products')
        .select('id, name, brand, mrp, price, discount_price, section_id, category_id, images, unit, stock_quantity, category:categories(item_type), variants:product_variants(id, price, label, mrp, is_default, is_active)')
        .eq('section_id', sectionId)
        .eq('is_active', true)
        .gt('mrp', 0)
        .gt('discount_price', 0)
        .limit(10);

      // 4. Fetch 6 products for each L2 category (first 6 L2s to keep it snappy)
      const topL2 = l2List.slice(0, 6);
      const prodMap = {};

      await Promise.all(
        topL2.map(async (l2) => {
          // Products directly assigned to L2 or to its child L3s
          const childL3Ids = (mapL3[l2.id] || []).map((c) => c.id);
          const eligibleCatIds = [l2.id, ...childL3Ids];

          const { data: prods } = await supabase
            .from('products')
            .select('id, name, brand, mrp, price, discount_price, section_id, category_id, images, unit, stock_quantity, category:categories(item_type), variants:product_variants(id, price, label, mrp, is_default, is_active)')
            .in('category_id', eligibleCatIds)
            .eq('is_active', true)
            .limit(6);

          if (prods && prods.length > 0) {
            prodMap[l2.id] = prods;
          }
        })
      );

      return { l2Categories: l2List, l3Map: mapL3, deals: dealsData || [], l2ProductsMap: prodMap };
    }

    try {
      const result = await withTimeout(loadCategory());
      if (requestId !== sectionRequestRef.current) return;
      categoryCacheRef.current.set(sectionId, result);
      setCategoryResult({ sectionId, data: result });
    } catch (err) {
      if (requestId === sectionRequestRef.current) setFailure({ sectionId, message: translate("Unable to load this category.") });
    } finally {
      if (requestId === sectionRequestRef.current) {
        setRefreshing(false);
      }
    }
  }, [sectionId]);

  useEffect(() => {
    fetchCategoryData();
    return () => { sectionRequestRef.current++; };
  }, [fetchCategoryData]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchCategoryData(true);
  };

  const handleProductPress = (item) => {
    navigation.navigate('ProductDetail', {
      id: item.id,
      storeId: item.store_id || undefined,
    });
  };

  const handleToggleWishlist = (productId) => {
    requireAuth(translate("Sign in to save items to your wishlist."), { type: 'wishlist', productId }, () => {
      const wasWishlisted = wishlistIdSet.has(productId);
      dispatch(toggleWishlist({ userId, productId, wasWishlisted }));
    });
  };

  const handleL2Press = (l2) => {
    navigation.navigate('ProductList', {
      title: l2.name,
      source: 'category',
      categoryId: l2.id,
      sectionId,
    });
  };

  const handleL3Press = (l3, parentL2) => {
    navigation.navigate('ProductList', {
      title: l3.name,
      source: 'category',
      categoryId: l3.id,
      sectionId,
    });
  };

  // Responsive widths
  const l2CardCols = isDesktop ? 6 : isTablet ? 4 : 3;
  const l2CardWidth = Math.floor((innerWidth - cardGap * (l2CardCols - 1)) / l2CardCols);
  const productCardWidth = isDesktop ? 220 : isTablet ? 190 : 160;

  return (
    <View style={styles.container}>
      {/* Top Header / Breadcrumb */}
      <View style={[styles.topBar, { paddingTop: showDesktopHeader ? 14 : insets.top + 8 }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          accessibilityLabel={translate("Go back")}
        >
          <ChevronLeft size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <View style={styles.breadcrumbCol}>
          <Text style={styles.breadcrumbText}>{translate("Home ›")} <Text style={{ color: sectionColor, ...FONTS.bold }}>{sectionName}</Text></Text>
          <Text style={styles.sectionTitle} numberOfLines={1}>{sectionName}</Text>
        </View>
      </View>

      <ActiveStoreBanner />

      {loadError && !current ? (
        <View style={{ padding: pagePadding, gap: SPACING.sm }}>
          <Text style={styles.sectionTitle}>{loadError}</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => sectionId
            ? fetchCategoryData(true)
            : navigation.navigate('CategoriesTab', { screen: 'AllCategories' })}>
            <Text style={[styles.viewAllText, { color: sectionColor }]}>{sectionId ? translate("Retry") : translate("Browse categories")}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={sectionColor} />}
          contentContainerStyle={{ paddingBottom: showFooter ? 0 : 120 }}
        >
          {/* 1. Category Hero Banner */}
          <View style={[styles.heroWrap, { paddingHorizontal: pagePadding }]}>
            <View style={[styles.heroCard, { backgroundColor: sectionColor }]}>
              <View style={styles.heroDecorCircle} />
              <View style={styles.heroContent}>
                <View style={styles.heroBadge}>
                  <Sparkles size={12} color="#FFDF00" strokeWidth={2.5} />
                  <Text style={styles.heroBadgeText}>{translate("CATEGORY SPOTLIGHT")}</Text>
                </View>
                <Text style={styles.heroTitle}>{sectionName}</Text>
                <Text style={styles.heroSubtitle}>{translate("Explore authentic products, verified local sellers & everyday low prices in")} {sectionName}.
                </Text>
                <TouchableOpacity
                  style={styles.heroCta}
                  onPress={() => {
                    if (l2Categories.length > 0) {
                      handleL2Press(l2Categories[0]);
                    }
                  }}
                  disabled={l2Categories.length === 0}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.heroCtaText, { color: sectionColor }]}>{translate("Browse All Products")}</Text>
                  <ArrowRight size={14} color={sectionColor} strokeWidth={2.5} style={{ marginLeft: 6 }} />
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* 2. Shop by Subcategory (L2) */}
          {loadError && <TouchableOpacity onPress={() => fetchCategoryData(true)} accessibilityRole="button">
            <Text accessibilityRole="alert" style={{ paddingHorizontal: pagePadding, color: COLORS.danger }}>{loadError} {translate("Tap to retry.")}</Text>
          </TouchableOpacity>}
          {(l2Categories.length > 0 || loading) && (
            <View style={[styles.sectionBlock, { paddingHorizontal: pagePadding }]}>
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.blockHeading, isDesktop && styles.blockHeadingDesktop]}>{translate("Shop by Subcategory")} </Text>
                <TouchableOpacity
                  onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories' })}
                  style={styles.viewAllRow}
                >
                  <Text style={[styles.viewAllText, { color: sectionColor }]}>{translate("All Categories")}</Text>
                  <ChevronRight size={15} color={sectionColor} strokeWidth={2.2} />
                </TouchableOpacity>
              </View>

              {loading && l2Categories.length === 0 && (
                <SkeletonRegion label={translate("Loading subcategories")}>
                  <View style={[styles.l2Grid, { gap: cardGap }]}>
                    <SkeletonRows count={l2CardCols} renderRow={() => (
                      <View style={[styles.l2Card, { width: l2CardWidth }]}>
                        <SkeletonBlock style={styles.l2ImageWrapper} />
                        <SkeletonLine width="68%" height={9} lineHeight={16} style={{ width: '100%', alignItems: 'center' }} />
                        <SkeletonLine width="40%" height={7} style={{ width: '100%', alignItems: 'center', marginTop: 2 }} />
                      </View>
                    )} />
                  </View>
                </SkeletonRegion>
              )}
              <View style={[styles.l2Grid, { gap: cardGap }]}>
                {l2Categories.map((l2) => {
                  const Icon = getCategoryIcon(l2.name);
                  return (
                    <TouchableOpacity
                      key={l2.id}
                      onPress={() => handleL2Press(l2)}
                      activeOpacity={0.8}
                      style={[styles.l2Card, { width: l2CardWidth }, webCursor]}
                      accessibilityRole="button"
                      accessibilityLabel={translate("Browse {0}", [l2.name])}
                    >
                      <View style={styles.l2ImageWrapper}>
                        {l2.image_url ? (
                          <ImageWithFallback
                            uri={thumbnailUrl(l2.image_url, 160, 160)}
                            style={styles.l2Image}
                            contentFit="cover"
                          />
                        ) : (
                          <View style={[styles.l2IconBox, { backgroundColor: sectionColor + '14' }]}>
                            <Icon size={28} color={sectionColor} strokeWidth={1.8} />
                          </View>
                        )}
                      </View>
                      <Text style={styles.l2Name} numberOfLines={2}>
                        {l2.name}
                      </Text>
                      {l3Map[l2.id]?.length > 0 && (
                        <Text style={styles.l2SubCount}>
                          {l3Map[l2.id].length} {translate("types")} </Text>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {/* 3. Best Deals in Category */}
          {(deals.length > 0 || (loading && l2Categories.length === 0)) && (
            <View style={styles.sectionBlock}>
              <View style={[styles.sectionHeaderRow, { paddingHorizontal: pagePadding }]}>
                <View>
                  <View style={styles.dealBadgeRow}>
                    <Tag size={13} color="#dc2626" strokeWidth={2.2} />
                    <Text style={styles.dealBadgeText}>{translate("BEST DEALS IN")} {sectionName.toUpperCase()}</Text>
                  </View>
                  <Text style={[styles.blockHeading, isDesktop && styles.blockHeadingDesktop]}>{translate("Discounts You Can't Miss")} </Text>
                </View>
                <TouchableOpacity
                  onPress={() => navigation.navigate('ProductList', { title: translate("Deals in {0}", [sectionName]), source: 'popular', sectionId })}
                  style={styles.viewAllRow}
                >
                  <Text style={[styles.viewAllText, { color: sectionColor }]}>{translate("See All")}</Text>
                  <ChevronRight size={15} color={sectionColor} strokeWidth={2.2} />
                </TouchableOpacity>
              </View>

              {deals.length === 0 && <ProductRailSkeleton cardWidth={productCardWidth} label={translate("Loading category deals")} badge />}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: pagePadding, gap: cardGap }}
              >
                {deals.map((prod) => (
                  <View key={prod.id} style={{ width: productCardWidth }}>
                    <ProductCard
                      product={prod}
                      themeColor={sectionColor}
                      onPress={handleProductPress}
                      isWishlisted={wishlistIdSet.has(prod.id)}
                      onToggleWishlist={handleToggleWishlist}
                    />
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {/* 4. Subcategory Sections with L3 Shortcuts & Products */}
          {l2Categories.map((l2) => {
            const prods = l2ProductsMap[l2.id] || [];
            const l3List = l3Map[l2.id] || [];
            if (prods.length === 0 && l3List.length === 0) return null;

            return (
              <View key={l2.id} style={styles.sectionBlock}>
                {/* L2 Header */}
                <View style={[styles.sectionHeaderRow, { paddingHorizontal: pagePadding }]}>
                  <View>
                    <Text style={[styles.blockHeading, isDesktop && styles.blockHeadingDesktop]}>
                      {l2.name}
                    </Text>
                    <Text style={styles.blockSub}>{translate("Browse top picks in")} {l2.name}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleL2Press(l2)}
                    style={styles.viewAllRow}
                  >
                    <Text style={[styles.viewAllText, { color: sectionColor }]}>{translate("View All")}</Text>
                    <ChevronRight size={15} color={sectionColor} strokeWidth={2.2} />
                  </TouchableOpacity>
                </View>

                {/* L3 Category Shortcut Chips */}
                {l3List.length > 0 && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingHorizontal: pagePadding, gap: 8, paddingBottom: 10 }}
                  >
                    <TouchableOpacity
                      onPress={() => handleL2Press(l2)}
                      style={[styles.l3Chip, { backgroundColor: sectionColor + '12', borderColor: sectionColor + '33' }]}
                    >
                      <Text style={[styles.l3ChipText, { color: sectionColor, ...FONTS.bold }]}>{translate("All")} {l2.name}</Text>
                    </TouchableOpacity>
                    {l3List.map((l3) => (
                      <TouchableOpacity
                        key={l3.id}
                        onPress={() => handleL3Press(l3, l2)}
                        style={styles.l3Chip}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.l3ChipText}>{l3.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}

                {/* L2 Product Rail */}
                {prods.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingHorizontal: pagePadding, gap: cardGap }}
                  >
                    {prods.map((prod) => (
                      <View key={prod.id} style={{ width: productCardWidth }}>
                        <ProductCard
                          product={prod}
                          themeColor={sectionColor}
                          onPress={handleProductPress}
                          isWishlisted={wishlistIdSet.has(prod.id)}
                          onToggleWishlist={handleToggleWishlist}
                        />
                      </View>
                    ))}
                  </ScrollView>
                ) : (
                  <View style={{ paddingHorizontal: pagePadding }}>
                    <Text style={styles.emptyText}>{translate("Tap a subcategory above to explore available items.")}</Text>
                  </View>
                )}
              </View>
            );
          })}

          {/* 5. Trust Guarantee Footer Strip */}
          <View style={[styles.trustStrip, { marginHorizontal: pagePadding }]}>
            <View style={styles.trustItem}>
              <Truck size={20} color={sectionColor} />
              <Text style={styles.trustTitle}>{translate("Fast Doorstep Delivery")}</Text>
            </View>
            <View style={styles.trustItem}>
              <ShieldCheck size={20} color={sectionColor} />
              <Text style={styles.trustTitle}>{translate("100% Quality Guaranteed")}</Text>
            </View>
            <View style={styles.trustItem}>
              <ShoppingBag size={20} color={sectionColor} />
              <Text style={styles.trustTitle}>{translate("Direct from Trusted Stores")}</Text>
            </View>
          </View>

          {showFooter && <DesktopFooter />}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: SPACING.lg,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F3F6F4',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...(isWeb ? { cursor: 'pointer' } : {}),
  },
  breadcrumbCol: {
    flex: 1,
  },
  breadcrumbText: {
    ...FONTS.regular,
    fontSize: 12,
    color: COLORS.textMuted,
  },
  sectionTitle: {
    fontFamily: 'PlusJakartaSans_800ExtraBold',
    fontSize: 18,
    color: COLORS.textPrimary,
    lineHeight: 22,
  },
  heroWrap: {
    marginTop: 16,
    marginBottom: 20,
  },
  heroCard: {
    borderRadius: 20,
    paddingVertical: 24,
    paddingHorizontal: 22,
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  heroDecorCircle: {
    position: 'absolute',
    top: -50,
    right: -40,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  heroContent: {
    maxWidth: 520,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 12,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  heroBadgeText: {
    ...FONTS.bold,
    fontSize: 10,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  heroTitle: {
    fontFamily: 'PlusJakartaSans_800ExtraBold',
    fontSize: 24,
    color: '#FFFFFF',
    marginBottom: 6,
    letterSpacing: -0.4,
  },
  heroSubtitle: {
    ...FONTS.regular,
    fontSize: 13,
    color: 'rgba(255,255,255,0.9)',
    lineHeight: 18,
    marginBottom: 16,
  },
  heroCta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
    alignSelf: 'flex-start',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
    ...(isWeb ? { cursor: 'pointer' } : {}),
  },
  heroCtaText: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 13,
  },
  sectionBlock: {
    marginBottom: 32,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  blockHeading: {
    fontFamily: 'PlusJakartaSans_800ExtraBold',
    fontSize: 19,
    letterSpacing: -0.4,
    color: COLORS.textPrimary,
  },
  blockHeadingDesktop: {
    fontSize: 22,
  },
  blockSub: {
    ...FONTS.regular,
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  viewAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingVertical: 4,
    ...(isWeb ? { cursor: 'pointer' } : {}),
  },
  viewAllText: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 13,
  },
  dealBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 3,
  },
  dealBadgeText: {
    ...FONTS.bold,
    fontSize: 10,
    color: '#dc2626',
    letterSpacing: 0.5,
  },
  l2Grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  l2Card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E7ECE9',
    alignItems: 'center',
    shadowColor: '#14201A',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  l2ImageWrapper: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#F3F6F4',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  l2Image: {
    width: '100%',
    height: '100%',
  },
  l2IconBox: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  l2Name: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 12,
    color: COLORS.textPrimary,
    textAlign: 'center',
    lineHeight: 16,
  },
  l2SubCount: {
    ...FONTS.regular,
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  l3Chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE5E1',
    ...(isWeb ? { cursor: 'pointer' } : {}),
  },
  l3ChipText: {
    ...FONTS.semibold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  emptyText: {
    ...FONTS.regular,
    fontSize: 13,
    color: COLORS.textMuted,
    paddingVertical: 12,
  },
  trustStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    justifyContent: 'space-around',
    paddingVertical: 20,
    paddingHorizontal: 16,
    backgroundColor: '#F4FAF6',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2EFE7',
    marginTop: 10,
    marginBottom: 28,
  },
  trustItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  trustTitle: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 13,
    color: COLORS.textPrimary,
  },
});
