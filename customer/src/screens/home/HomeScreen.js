import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, FlatList, StyleSheet, RefreshControl, Image, Dimensions } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectSections, selectActiveSectionId, selectActiveColor } from '../../store/slices/themeSlice';
import { selectCartCount } from '../../store/slices/cartSlice';
import SectionSwitcher from '../../components/SectionSwitcher';
import ProductCard from '../../components/ProductCard';
import ServiceTile from '../../components/ServiceTile';
import ImageWithFallback from '../../components/ImageWithFallback';
import { Bell, ShoppingCart, Search, ArrowRight, Heart } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { fetchHouseStockProducts, mergeWithStoreProducts } from '../../lib/productHelpers';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function HomeScreen({ navigation }) {
  const dispatch = useDispatch();
  const sections = useSelector(selectSections);
  const activeSectionId = useSelector(selectActiveSectionId);
  const activeColor = useSelector(selectActiveColor);
  const cartCount = useSelector(selectCartCount);
  const { profile } = useSelector((state) => state.auth);

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [banners, setBanners] = useState([]);
  const [popularProducts, setPopularProducts] = useState([]);
  const [recommendedProducts, setRecommendedProducts] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  const activeSection = sections.find((s) => s.id === activeSectionId);
  const sectionName = activeSection?.name?.toLowerCase() || '';
  
  const isGroceries = sectionName === 'groceries';
  const isMeat = sectionName === 'meat';
  const isClothing = sectionName === 'clothing';
  const isServices = sectionName === 'services';

  useEffect(() => {
    if (activeSectionId) fetchData();
  }, [activeSectionId]);

  async function fetchData() {
    const [catRes, prodRes, bannerRes, popRes] = await Promise.all([
      supabase.from('categories').select('*').eq('section_id', activeSectionId).eq('is_active', true).is('parent_id', null).order('sort_order'),
      supabase.from('store_products')
        .select('*, product:products!inner(*, variants:product_variants(*))')
        .eq('product.section_id', activeSectionId)
        .eq('product.is_active', true)
        .eq('is_available', true)
        .order('created_at', { ascending: false })
        .limit(10),
      supabase.from('banners')
        .select('*')
        .eq('is_active', true)
        .or(`section_id.is.null,section_id.eq.${activeSectionId}`)
        .order('sort_order'),
      supabase.from('popular_products')
        .select('product_id')
        .eq('section_id', activeSectionId)
        .limit(10)
    ]);
    setCategories(catRes.data || []);
    setBanners(bannerRes.data || []);
    
    const mappedProducts = (prodRes.data || []).map(sp => ({
      ...sp.product,
      store_id: sp.store_id,
      price: sp.price,
      mrp: sp.mrp,
      is_available: sp.is_available,
    }));
    
    // Fetch house stock products
    const houseProducts = await fetchHouseStockProducts({ sectionId: activeSectionId, limit: 10 });
    setProducts(mergeWithStoreProducts(mappedProducts, houseProducts));

    // Fetch popular full details
    const popIds = (popRes.data || []).map(r => r.product_id);
    if (popIds.length > 0) {
      const { data: popFull } = await supabase.from('store_products')
        .select('*, product:products!inner(*, variants:product_variants(*))')
        .in('product_id', popIds)
        .eq('is_available', true);
      
      const popMapped = (popFull || []).map(sp => ({
        ...sp.product,
        store_id: sp.store_id,
        price: sp.price,
        mrp: sp.mrp,
        is_available: sp.is_available,
      }));
      
      const housePopProducts = await fetchHouseStockProducts({ productIds: popIds });
      setPopularProducts(mergeWithStoreProducts(popMapped, housePopProducts));
    } else {
      setPopularProducts([]);
    }

    // Fetch recommendations if user is logged in
    if (profile?.id) {
      const { data: recData } = await supabase.rpc('get_recommendations', { p_customer_id: profile.id, p_section_id: activeSectionId });
      const recIds = (recData || []).map(r => r.product_id);
      if (recIds.length > 0) {
        const { data: recFull } = await supabase.from('store_products')
          .select('*, product:products!inner(*, variants:product_variants(*))')
          .in('product_id', recIds)
          .eq('is_available', true);
        
        const recMapped = (recFull || []).map(sp => ({
          ...sp.product,
          store_id: sp.store_id,
          price: sp.price,
          mrp: sp.mrp,
          is_available: sp.is_available,
        }));
        
        const houseRecProducts = await fetchHouseStockProducts({ productIds: recIds });
        setRecommendedProducts(mergeWithStoreProducts(recMapped, houseRecProducts));
      } else {
        setRecommendedProducts([]);
      }
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }

  const renderBannerRail = () => {
    if (!banners || banners.length === 0) return null;
    return (
      <View style={styles.carouselContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={SCREEN_WIDTH - (SPACING.lg * 2) + SPACING.md} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: SPACING.lg, gap: SPACING.md }}>
          {banners.map((banner, idx) => (
            <TouchableOpacity 
              key={banner.id || idx} 
              style={styles.heroCard}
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
              <Image source={{ uri: banner.image_url }} style={styles.heroImg} />
              {(banner.title || banner.subtitle) && (
                <View style={[styles.heroOverlay, { justifyContent: 'flex-end', paddingBottom: SPACING.lg }]}>
                  {banner.subtitle && <Text style={styles.heroLabel}>{banner.subtitle}</Text>}
                  <Text style={styles.heroTitle}>{banner.title}</Text>
                </View>
              )}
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
              <ProductCard product={item} themeColor={activeColor} onPress={() => navigation.navigate('ProductDetail', { product: item, sectionId: activeSectionId })} />
            </View>
          ))}
        </ScrollView>
      </View>
    );
  };

  const renderGroceriesLayout = () => (
    <>
      {/* Quick Links / Categories Box (Negative margin to overlap header) */}
      {categories.length > 0 && (
        <View style={[styles.section, { paddingTop: SPACING.lg }]}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Categories</Text>
            <TouchableOpacity onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories' })}>
              <Text style={[styles.viewAllText, { color: activeColor }]}>View All</Text>
            </TouchableOpacity>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: SPACING.lg, gap: SPACING.lg }}>
            {categories.map((cat) => (
              <TouchableOpacity key={cat.id} style={styles.groceryCatItem} onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories', params: { preselectCategoryId: cat.id } })}>
                <View style={styles.groceryCatIcon}>
                  {cat.image_url ? (
                    <Image source={{ uri: cat.image_url }} style={{ width: '100%', height: '100%', borderRadius: RADIUS.md }} />
                  ) : (
                    <Text style={{ fontSize: 24, fontWeight: 'bold', color: activeColor }}>{cat.name.charAt(0)}</Text>
                  )}
                </View>
                <Text style={styles.groceryCatText} numberOfLines={2}>{cat.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {renderBannerRail()}

      {renderProductRail('Popular Right Now', popularProducts, 'popular')}
      {renderProductRail('Recommended For You', recommendedProducts.length > 0 ? recommendedProducts : popularProducts, 'recommended')}

      {/* Suggested For You (Recent/All) */}
      {products.length > 0 && (
        <View style={styles.suggestedContainer}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Suggested For You</Text>
            <TouchableOpacity style={styles.arrowBtn} onPress={() => navigation.navigate('ProductList', { title: 'Suggested For You', source: 'latest', sectionId: activeSectionId })}>
              <ArrowRight size={20} color={COLORS.textPrimary} />
            </TouchableOpacity>
          </View>
          <View style={styles.productGrid}>
            {products.map(item => (
              <View key={item.id} style={{ width: '50%', padding: SPACING.xs }}>
                <ProductCard product={item} themeColor={activeColor} onPress={() => navigation.navigate('ProductDetail', { product: item, sectionId: activeSectionId })} />
              </View>
            ))}
          </View>
        </View>
      )}
    </>
  );

  const renderMeatLayout = () => (
    <>
      {/* Hero Section */}
      {renderBannerRail()}

      {/* Category Items */}
      {categories.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Categories</Text>
            <TouchableOpacity onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories' })}>
              <Text style={[styles.viewAllText, { color: activeColor }]}>View All</Text>
            </TouchableOpacity>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: SPACING.lg, gap: SPACING.lg }}>
            {categories.map((cat) => (
              <TouchableOpacity key={cat.id} style={styles.groceryCatItem} onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories', params: { preselectCategoryId: cat.id } })}>
                <View style={styles.groceryCatIcon}>
                  {cat.image_url ? (
                    <Image source={{ uri: cat.image_url }} style={{ width: '100%', height: '100%', borderRadius: RADIUS.md }} />
                  ) : (
                    <Text style={{ fontSize: 24, fontWeight: 'bold', color: activeColor }}>{cat.name.charAt(0)}</Text>
                  )}
                </View>
                <Text style={styles.groceryCatText} numberOfLines={2}>{cat.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {renderProductRail('Recommended For You', recommendedProducts.length > 0 ? recommendedProducts : popularProducts, 'recommended')}

      {/* Featured Products */}
      {products.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Suggested For You</Text>
            <TouchableOpacity style={styles.viewAllBtn} onPress={() => navigation.navigate('ProductList', { title: 'Suggested For You', source: 'latest', sectionId: activeSectionId })}>
              <Text style={styles.viewAllText}>View All</Text>
              <ArrowRight size={16} color={COLORS.warning} />
            </TouchableOpacity>
          </View>
          <View style={styles.productGrid}>
            {products.map(item => (
              <View key={item.id} style={{ width: '50%', padding: SPACING.xs }}>
                <ProductCard product={item} themeColor={activeColor} onPress={() => navigation.navigate('ProductDetail', { product: item, sectionId: activeSectionId })} />
              </View>
            ))}
          </View>
        </View>
      )}
    </>
  );

  const renderClothingLayout = () => (
    <>
      {/* Bento Banners */}
      {renderBannerRail()}

      {/* Shop by Category */}
      {categories.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Shop by Category</Text>
            <TouchableOpacity onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories' })}>
              <Text style={[styles.viewAllText, { color: activeColor }]}>View All</Text>
            </TouchableOpacity>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: SPACING.lg, gap: SPACING.lg }}>
            {categories.map((cat) => (
              <TouchableOpacity key={cat.id} style={styles.clothingCatItem} onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories', params: { preselectCategoryId: cat.id } })}>
                <View style={styles.clothingCatIconBox}>
                  {cat.image_url ? (
                    <Image source={{ uri: cat.image_url }} style={styles.clothingCatImg} />
                  ) : (
                    <Text style={{ fontSize: 24, fontWeight: 'bold', color: activeColor }}>{cat.name.charAt(0)}</Text>
                  )}
                </View>
                <Text style={styles.clothingCatText} numberOfLines={2}>{cat.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {renderProductRail('Recommended For You', recommendedProducts.length > 0 ? recommendedProducts : popularProducts, 'recommended')}

      {/* Trending Fits */}
      {products.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Suggested For You</Text>
            <TouchableOpacity onPress={() => navigation.navigate('ProductList', { title: 'Suggested For You', source: 'latest', sectionId: activeSectionId })}>
              <Text style={[styles.viewAllText, { color: activeColor }]}>See All</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.productGrid}>
            {products.map(item => (
              <View key={item.id} style={{ width: '50%', padding: SPACING.xs }}>
                <ProductCard product={item} themeColor={activeColor} onPress={() => navigation.navigate('ProductDetail', { product: item, sectionId: activeSectionId })} />
              </View>
            ))}
          </View>
        </View>
      )}
    </>
  );

  const renderLegacyCategoriesAndProducts = () => (
    <>
      {renderBannerRail()}
      {categories.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Categories</Text>
            <TouchableOpacity onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories' })}>
              <Text style={[styles.viewAllText, { color: activeColor }]}>View All</Text>
            </TouchableOpacity>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: SPACING.lg, gap: SPACING.lg }}>
            {categories.map((cat) => (
              <TouchableOpacity key={cat.id} style={styles.groceryCatItem} onPress={() => navigation.navigate('CategoriesTab', { screen: 'AllCategories', params: { preselectCategoryId: cat.id } })}>
                <View style={styles.groceryCatIcon}>
                  {cat.image_url ? (
                    <Image source={{ uri: cat.image_url }} style={{ width: '100%', height: '100%', borderRadius: RADIUS.md }} />
                  ) : (
                    <Text style={{ fontSize: 24, fontWeight: 'bold', color: activeColor }}>{cat.name.charAt(0)}</Text>
                  )}
                </View>
                <Text style={styles.groceryCatText} numberOfLines={2}>{cat.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
      {renderProductRail('Recommended For You', recommendedProducts.length > 0 ? recommendedProducts : popularProducts, 'recommended')}
      {products.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Suggested For You</Text>
            <TouchableOpacity style={styles.arrowBtn} onPress={() => navigation.navigate('ProductList', { title: 'Suggested For You', source: 'latest', sectionId: activeSectionId })}>
              <ArrowRight size={20} color={COLORS.textPrimary} />
            </TouchableOpacity>
          </View>
          <FlatList data={products} numColumns={2} scrollEnabled={false} contentContainerStyle={{ paddingHorizontal: SPACING.xs }} keyExtractor={(item) => item.id} renderItem={({ item }) => (
              <View style={{ width: '50%', padding: SPACING.xs }}>
                <ProductCard product={item} themeColor={activeColor} onPress={() => navigation.navigate('ProductDetail', { product: item, sectionId: activeSectionId })} />
              </View>
            )} />
        </View>
      )}
    </>
  );

  return (
    <View style={styles.container}>
      {/* Dark Header */}
      <View style={[styles.header, { backgroundColor: activeColor }]}>
        <SectionSwitcher />
        <View style={styles.searchRow}>
          <TouchableOpacity style={styles.searchBar} onPress={() => navigation.navigate('Search', { sectionId: activeSectionId })} activeOpacity={0.7}>
            <Search size={18} color={COLORS.textMuted} style={{ marginRight: 8 }} />
            <Text style={styles.searchText}>Search for {sectionName || 'products'}...</Text>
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

      <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={activeColor} />}>
        {isGroceries ? renderGroceriesLayout() :
         isMeat ? renderMeatLayout() :
         isClothing ? renderClothingLayout() :
         isServices ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Available Services</Text>
              {categories.length > 4 && (
                <TouchableOpacity onPress={() => navigation.navigate('ServiceCategories')}>
                  <Text style={[styles.viewAllText, { color: activeColor }]}>View all</Text>
                </TouchableOpacity>
              )}
            </View>
            <View style={styles.serviceList}>
              {categories.slice(0, 4).map((svc) => (
                <View key={svc.id}>
                  <ServiceTile service={svc} onPress={() => navigation.navigate('ServiceRequest', { service: svc })} />
                </View>
              ))}
            </View>
            {categories.length === 0 && <Text style={styles.empty}>No services available in this section</Text>}
          </View>
         ) : renderLegacyCategoriesAndProducts()}
        
        <View style={{ height: 100 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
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
  
  groceryCatsContainer: {
    marginTop: -20,
    zIndex: 20,
    paddingHorizontal: SPACING.lg,
  },
  groceryCatsScroll: {
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    flexDirection: 'row',
    gap: SPACING.lg,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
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
    width: SCREEN_WIDTH - (SPACING.lg * 2),
    height: 192,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
  },
  heroImg: {
    width: '100%',
    height: '100%',
  },
  heroOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  heroLabel: {
    ...FONTS.bold,
    fontSize: 12,
    color: COLORS.brandLight,
    marginBottom: SPACING.xs,
    textTransform: 'uppercase',
  },
  heroTitle: {
    ...FONTS.h1,
    color: COLORS.white,
    marginBottom: SPACING.sm,
  },
  heroBtn: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    alignSelf: 'flex-start',
  },
  heroBtnText: {
    ...FONTS.bold,
    color: COLORS.white,
  },
  paginationDots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.xs,
    marginTop: SPACING.sm,
  },
  dot: {
    width: 8,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.surfaceDim,
  },

  section: { marginTop: SPACING.xl },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: SPACING.lg, marginBottom: SPACING.md },
  sectionTitle: { ...FONTS.h3, paddingHorizontal: SPACING.lg, marginBottom: SPACING.md },
  
  restockItem: {
    alignItems: 'center',
    gap: SPACING.sm,
    width: 96,
  },
  restockImgBox: {
    width: 80,
    height: 80,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surfaceLighter,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.sm,
  },
  restockImg: {
    width: '100%',
    height: '100%',
    resizeMode: 'contain',
  },
  restockText: {
    ...FONTS.bold,
    fontSize: 12,
    textAlign: 'center',
  },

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
  productGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: SPACING.sm,
  },

  brandCard: {
    width: 160,
    height: 192,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
  },
  brandImg: {
    width: '100%',
    height: '100%',
  },
  brandOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
    padding: SPACING.sm,
  },
  brandBadge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    alignSelf: 'flex-start',
    marginBottom: SPACING.xs,
  },
  brandBadgeText: {
    ...FONTS.bold,
    fontSize: 10,
    color: COLORS.white,
  },
  brandTitle: {
    ...FONTS.bold,
    color: COLORS.white,
  },

  categoryChip: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, borderRadius: RADIUS.full, borderWidth: 1, backgroundColor: COLORS.surfaceLight },
  categoryText: { ...FONTS.medium, fontSize: 13 },
  serviceList: { paddingHorizontal: SPACING.lg },
  empty: { ...FONTS.caption, textAlign: 'center', padding: SPACING.xxl },

  meatHeroContainer: {
    paddingHorizontal: SPACING.lg,
    marginTop: SPACING.md,
  },
  meatHeroCard: {
    width: '100%',
    height: 200,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
  },
  meatHeroImg: {
    width: '100%',
    height: '100%',
  },
  meatHeroOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
    padding: SPACING.lg,
  },
  meatHeroBadge: {
    backgroundColor: COLORS.warning,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    alignSelf: 'flex-start',
    marginBottom: SPACING.sm,
  },
  meatHeroBadgeText: {
    ...FONTS.bold,
    fontSize: 10,
    color: COLORS.white,
    textTransform: 'uppercase',
  },
  meatHeroTitle: {
    ...FONTS.h1,
    color: COLORS.white,
    marginBottom: 4,
  },
  meatHeroSubtitle: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.surfaceLighter,
  },
  meatCategoriesContainer: {
    marginTop: SPACING.xl,
    marginBottom: SPACING.md,
  },
  meatCategoryChip: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  meatCategoryText: {
    ...FONTS.bold,
    color: COLORS.textSecondary,
  },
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

  clothingBentoContainer: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xl,
    gap: SPACING.md,
  },
  clothingBentoMain: {
    width: '100%',
    height: 160,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  clothingBentoImg: {
    width: '100%',
    height: '100%',
  },
  clothingBentoMainOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  clothingBentoBadge: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    alignSelf: 'flex-start',
    marginBottom: SPACING.sm,
  },
  clothingBentoBadgeText: {
    ...FONTS.bold,
    fontSize: 10,
    color: COLORS.white,
    textTransform: 'uppercase',
  },
  clothingBentoMainTitle: {
    ...FONTS.h1,
    color: COLORS.white,
  },
  clothingBentoMainSub: {
    ...FONTS.medium,
    color: 'rgba(255,255,255,0.9)',
    marginTop: 4,
  },
  clothingBentoRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  clothingBentoSmall: {
    flex: 1,
    height: 128,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  clothingBentoSmallOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'flex-end',
    padding: SPACING.md,
  },
  clothingBentoSmallTitle: {
    ...FONTS.h3,
    color: COLORS.white,
    lineHeight: 20,
  },
  clothingBentoSmallSub: {
    ...FONTS.bold,
    fontSize: 12,
    color: COLORS.brandLight,
    marginTop: 2,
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
});
