import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { addToCart, selectCartStoreId } from '../../store/slices/cartSlice';
import { selectActiveColor } from '../../store/slices/themeSlice';
import ImageWithFallback from '../../components/ImageWithFallback';
import supabase from '../../lib/supabase';
import { MapPin, Package, AlertTriangle, Heart, Share2, Star, Info, ChevronDown, ChevronUp, Home, Truck, ShieldCheck, CreditCard, ArrowRight } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import ProductCard from '../../components/ProductCard';

const { width } = Dimensions.get('window');



export default function ProductDetailScreen({ route, navigation }) {
  const { product, sectionId, storeId = null, storeName = null } = route.params;
  const dispatch = useDispatch();
  const activeColor = useSelector(selectActiveColor);
  const cartStoreId = useSelector(selectCartStoreId);
  const [quantity, setQuantity] = useState(1);
  const [selectedPackIndex, setSelectedPackIndex] = useState(0);
  const [highlightsOpen, setHighlightsOpen] = useState(false);
  const [ratingData, setRatingData] = useState({ avg_rating: 0, review_count: 0 });
  const [reviews, setReviews] = useState([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [similarProducts, setSimilarProducts] = useState([]);
  const [isWishlisted, setIsWishlisted] = useState(false);
  const [variants, setVariants] = useState([]);
  const [variantsLoading, setVariantsLoading] = useState(true);
  const { profile } = useSelector((state) => state.auth);

  useEffect(() => {
    async function fetchRating() {
      const { data } = await supabase.rpc('get_product_rating', { p_product_id: product.id });
      if (data && data.length > 0) {
        setRatingData({ avg_rating: data[0].avg_rating, review_count: data[0].review_count });
      }
    }
    async function fetchReviews() {
      setReviewsLoading(true);
      const { data } = await supabase
        .from('reviews')
        .select('id, rating, comment, created_at, customer:users!reviews_customer_id_fkey(name)')
        .eq('product_id', product.id)
        .eq('is_hidden', false)
        .order('created_at', { ascending: false });
      setReviews(data || []);
      setReviewsLoading(false);
    }
    async function checkWishlist() {
      if (!profile?.id) return;
      const { data } = await supabase
        .from('wishlists')
        .select('id')
        .eq('customer_id', profile.id)
        .eq('product_id', product.id);
      setIsWishlisted(data && data.length > 0);
    }
    fetchRating();
    fetchReviews();
    checkWishlist();
  }, [product.id, profile?.id]);

  const images = product.images || [];
  
  useEffect(() => {
    let cancelled = false;
    async function fetchVariants() {
      // MVP: If it's a partner store, they don't have variants
      if (storeId) {
        if (!cancelled) {
          setVariants([{ id: null, label: product.unit || '1 Pack', price: product.price, mrp: product.mrp }]);
          setVariantsLoading(false);
        }
        return;
      }
      const { data } = await supabase.from('product_variants').select('*').eq('product_id', product.id).eq('is_active', true).order('sort_order');
      if (!cancelled) {
        if (data && data.length > 0) {
          setVariants(data);
          const defaultIdx = data.findIndex(v => v.is_default);
          if (defaultIdx !== -1) setSelectedPackIndex(defaultIdx);
        } else {
          setVariants([{ id: null, label: product.unit || '1 Pack', price: product.price, mrp: product.mrp }]);
        }
        setVariantsLoading(false);
      }
    }
    fetchVariants();
    return () => { cancelled = true; };
  }, [product.id, storeId]);

  const selectedPack = variants[selectedPackIndex] || variants[0] || {};
  const currentPriceNum = selectedPack.price != null ? parseFloat(selectedPack.price) : (product.price != null ? parseFloat(product.price) : 0);
  const mrpNum = selectedPack.mrp ? parseFloat(selectedPack.mrp) : (product.mrp ? parseFloat(product.mrp) : null);
  
  const hasDiscount = mrpNum && mrpNum > currentPriceNum;
  const discountPercent = hasDiscount ? Math.round(((mrpNum - currentPriceNum) / mrpNum) * 100) : 0;
  const originalPrice = hasDiscount ? `₹${Math.round(mrpNum).toLocaleString('en-IN')}` : null;
  const price = `₹${currentPriceNum.toLocaleString('en-IN')}`;

  // Use the product's real expiry date if the catalog has one; otherwise fall back
  // to a rolling placeholder (30 days out) instead of a hardcoded past date.
  const expiryDate = product.expiry_date
    ? new Date(product.expiry_date)
    : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const expiryLabel = expiryDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  function handleSelectPack(index) {
    setSelectedPackIndex(index);
    setQuantity(1); // Variants are separate line items, so we just add 1 of that variant
  }

  // Fetch real "similar" products from the same section/store, excluding this one
  React.useEffect(() => {
    let cancelled = false;
    async function fetchSimilar() {
      if (storeId) {
        // Store/partner products live in store_products, not products
        const { data, error } = await supabase
          .from('store_products')
          .select('*, product:products!inner(*)')
          .eq('store_id', storeId)
          .neq('product_id', product.id)
          .eq('is_available', true)
          .limit(6);
        if (error) { console.error('fetchSimilar (store) error:', error); return; }
        if (!cancelled) {
          const mapped = (data || []).map(sp => ({
            ...sp.product,
            store_id: sp.store_id,
            price: sp.price,
            mrp: sp.mrp,
          }));
          setSimilarProducts(mapped);
        }
      } else if (sectionId) {
        const { data, error } = await supabase
          .from('products')
          .select('*')
          .neq('id', product.id)
          .eq('is_active', true)
          .eq('section_id', sectionId)
          .limit(6);
        if (error) { console.error('fetchSimilar (section) error:', error); return; }
        if (!cancelled) setSimilarProducts(data || []);
      }
    }
    fetchSimilar();
    return () => { cancelled = true; };
  }, [product.id, sectionId, storeId]);

  function handleAddToCart() {
    dispatch(addToCart({
      productId: product.id,
      productName: product.name,
      quantity,
      unitPrice: currentPriceNum,
      images: product.images,
      unit: selectedPack.label,
      storeId,
      storeName,
      sectionId,
      variantId: selectedPack.id,
    }));
    navigation.navigate('CartTab', { screen: 'Cart' });
  }

  function handleSelectSimilarProduct(item) {
    navigation.push('ProductDetail', { product: item, sectionId, storeId, storeName });
  }

  const handleToggleWishlist = async () => {
    if (!profile?.id) return;
    const newState = !isWishlisted;
    setIsWishlisted(newState);
    try {
      if (newState) {
        await supabase.from('wishlists').insert({ customer_id: profile.id, product_id: product.id });
      } else {
        await supabase.from('wishlists').delete().eq('customer_id', profile.id).eq('product_id', product.id);
      }
    } catch (err) {
      console.error(err);
      setIsWishlisted(!newState);
    }
  };

  // Warn if switching paths
  const switchingPaths = cartStoreId !== null && cartStoreId !== storeId;

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
        
        {/* Product Image Gallery */}
        <View style={styles.heroSection}>
          <View style={styles.badgeTopLeft}>
            <Text style={styles.bestsellerText}>Bestseller</Text>
          </View>
          <View style={styles.actionTopRight}>
            <TouchableOpacity style={styles.iconBtn} onPress={handleToggleWishlist}>
              <Heart size={20} color={isWishlisted ? COLORS.danger : COLORS.textPrimary} fill={isWishlisted ? COLORS.danger : 'transparent'} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconBtn}>
              <Share2 size={20} color={COLORS.textPrimary} />
            </TouchableOpacity>
          </View>

          <View style={styles.imageContainer}>
            <ImageWithFallback
              uri={images[0]}
              style={styles.heroImage}
            />
          </View>
          <View style={styles.titlePriceSection}>
            <Text style={styles.title}>{product.name}</Text>
            <Text style={styles.brand}>By GENERIC</Text>

            <View style={styles.priceRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={styles.price}>{price}</Text>
                {hasDiscount && <Text style={styles.originalPrice}>{originalPrice}</Text>}
              </View>
              {hasDiscount && (
                <View style={styles.discountBadge}>
                  <Text style={styles.discountText}>↓ {discountPercent}%</Text>
                </View>
              )}
            </View>
            <Text style={styles.taxText}>(Inclusive of all taxes)</Text>
          </View>

          <View style={styles.ratingRow}>
            <View style={styles.ratingBox}>
              <Text style={styles.ratingText}>{ratingData.avg_rating > 0 ? ratingData.avg_rating : 'New'}</Text>
              <Star size={12} color={activeColor} fill={activeColor} />
              <View style={styles.ratingDivider} />
              <Text style={styles.reviewText}>{ratingData.review_count} reviews</Text>
            </View>
            <View style={styles.expiryBox}>
              <Info size={12} color={COLORS.textSecondary} />
              <Text style={styles.expiryText}>Expiry <Text style={{fontWeight: 'bold'}}>{expiryLabel}</Text></Text>
            </View>
          </View>
        </View>

        {/* Product Details Info */}
        <View style={styles.section}>
          <Text style={styles.name}>{product.name}</Text>
          <Text style={styles.subtitle}>Sourced directly from local farmers</Text>
          
          <View style={styles.specialBadge}>
            <Text style={styles.specialBadgeText}>Special Price</Text>
          </View>
          
          <View style={styles.priceRow}>
            {hasDiscount && <Text style={styles.originalPrice}>{originalPrice}</Text>}
            <Text style={styles.price}>{price}</Text>
            {hasDiscount && <Text style={[styles.discountText, { color: activeColor }]}>{discountPercent}% OFF</Text>}
          </View>

          {/* Variants Selector */}
          {!variantsLoading && variants.length > 0 && (
            <View style={styles.weightSection}>
              <Text style={styles.weightLabel}>Select Size: <Text style={{fontWeight: 'normal'}}>{selectedPack?.label}</Text></Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.weightScroll}>
                {variants.map((pack, index) => {
                  const isSelected = index === selectedPackIndex;
                  return (
                    <TouchableOpacity
                      key={pack.id || index}
                      style={isSelected
                        ? [styles.weightChip, { borderColor: activeColor, backgroundColor: activeColor + '10' }]
                        : styles.weightChipInactive}
                      onPress={() => handleSelectPack(index)}
                    >
                      <Text style={isSelected ? [styles.weightChipText, { color: activeColor }] : styles.weightChipTextInactive}>
                        {pack.label}
                      </Text>
                      <Text style={styles.weightChipSub}>₹{Math.round(pack.price).toLocaleString('en-IN')}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Owner Stock / Store Badge */}
          {storeId ? (
            <View style={styles.guaranteeBox}>
              <MapPin size={20} color={activeColor} style={{ marginTop: 2 }} />
              <View style={styles.guaranteeTextCol}>
                <Text style={styles.guaranteeTitle}>From {storeName || 'Store'}</Text>
                <Text style={styles.guaranteeDesc}>Delivered from local partner store.</Text>
              </View>
            </View>
          ) : (
            <View style={styles.guaranteeBox}>
              <Package size={20} color={activeColor} style={{ marginTop: 2 }} />
              <View style={styles.guaranteeTextCol}>
                <Text style={styles.guaranteeTitle}>Owner Stock Guarantee</Text>
                <Text style={styles.guaranteeDesc}>Verified quality directly from our trusted inventory.</Text>
              </View>
            </View>
          )}

          {switchingPaths && (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: SPACING.md }}>
              <AlertTriangle size={16} color={COLORS.warning} style={{ marginRight: 6 }} />
              <Text style={styles.warning}>Adding this will clear your current cart (different store/path)</Text>
            </View>
          )}
        </View>

        {/* Product Highlights Accordion */}
        <View style={styles.section}>
          <TouchableOpacity 
            style={styles.accordionHeader} 
            onPress={() => setHighlightsOpen(!highlightsOpen)}
            activeOpacity={0.7}
          >
            <Text style={styles.accordionTitle}>Product Highlights</Text>
            {highlightsOpen ? <ChevronUp size={20} color={COLORS.textSecondary} /> : <ChevronDown size={20} color={COLORS.textSecondary} />}
          </TouchableOpacity>
          
          {highlightsOpen && (
            <View style={styles.accordionContent}>
              <View style={styles.highlightsGrid}>
                <View style={styles.highlightItem}>
                  <Text style={styles.highlightLabel}>Type</Text>
                  <Text style={styles.highlightValue}>Groceries</Text>
                </View>
                <View style={styles.highlightItem}>
                  <Text style={styles.highlightLabel}>Dietary Preference</Text>
                  <Text style={styles.highlightValue}>Vegetarian</Text>
                </View>
                <View style={styles.highlightItem}>
                  <Text style={styles.highlightLabel}>Shelf Life</Text>
                  <Text style={styles.highlightValue}>6 Months</Text>
                </View>
                <View style={styles.highlightItem}>
                  <Text style={styles.highlightLabel}>Form Factor</Text>
                  <Text style={styles.highlightValue}>{product.unit || 'Pack'}</Text>
                </View>
              </View>
              
              <View style={styles.descBox}>
                <Text style={styles.highlightLabel}>Description</Text>
                <Text style={styles.descText}>{product.description || 'Premium quality product sourced directly for you. Perfect for everyday use and special occasions.'}</Text>
              </View>
            </View>
          )}
        </View>

        {/* Delivery Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Delivery details</Text>
          <View style={styles.deliveryCard}>
            <View style={styles.deliveryCardHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Home size={18} color={COLORS.textSecondary} />
                <Text style={styles.deliveryAddressType}>Home</Text>
                <Text style={styles.deliveryAddressText} numberOfLines={1}>123, Main Street, Area...</Text>
              </View>
              <ArrowRight size={18} color={COLORS.textSecondary} />
            </View>
            <View style={styles.deliveryCardBody}>
              <Truck size={20} color={activeColor} style={{ marginTop: 2 }} />
              <View>
                <Text style={styles.deliveryETA}><Text style={{ fontStyle: 'italic', fontWeight: 'bold' }}>EXPRESS</Text> Delivery by Tomorrow</Text>
                <Text style={styles.deliverySubtext}>Order within 2 hrs 30 mins</Text>
              </View>
            </View>
          </View>
          
          <View style={styles.trustBadgesRow}>
            <View style={styles.trustBadge}>
              <View style={styles.trustIconBox}>
                <AlertTriangle size={18} color={COLORS.textSecondary} />
              </View>
              <Text style={styles.trustText}>No returns</Text>
            </View>
            <View style={styles.trustBadge}>
              <View style={styles.trustIconBox}>
                <CreditCard size={18} color={COLORS.textSecondary} />
              </View>
              <Text style={styles.trustText}>Cash on Delivery</Text>
            </View>
            <View style={styles.trustBadge}>
              <View style={[styles.trustIconBox, { backgroundColor: activeColor + '20' }]}>
                <ShieldCheck size={18} color={activeColor} />
              </View>
              <Text style={[styles.trustText, { color: activeColor, fontWeight: 'bold' }]}>Quality Assured</Text>
            </View>
          </View>
        </View>

        {/* Reviews Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Reviews</Text>
          {reviewsLoading ? (
            <Text style={styles.reviewsEmpty}>Loading reviews...</Text>
          ) : reviews.length === 0 ? (
            <Text style={styles.reviewsEmpty}>No reviews yet</Text>
          ) : (
            <View style={styles.reviewsList}>
              {reviews.map((r) => {
                const reviewDate = new Date(r.created_at);
                const dateLabel = reviewDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
                return (
                  <View key={r.id} style={styles.reviewCard}>
                    <View style={styles.reviewCardHeader}>
                      <Text style={styles.reviewerName}>{r.customer?.name || 'Anonymous'}</Text>
                      <View style={styles.reviewRatingBadge}>
                        <Text style={styles.reviewRatingText}>{r.rating}</Text>
                        <Star size={10} color={COLORS.white} fill={COLORS.white} />
                      </View>
                    </View>
                    {r.comment ? (
                      <Text style={styles.reviewComment}>{r.comment}</Text>
                    ) : null}
                    <Text style={styles.reviewDate}>{dateLabel}</Text>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* Similar Products Rail */}
        {similarProducts.length > 0 && (
          <View style={styles.section}>
            <View style={styles.similarHeader}>
              <Text style={styles.sectionTitle}>Similar Products</Text>
              <TouchableOpacity style={styles.similarArrowBtn}>
                <ArrowRight size={16} color={COLORS.surface} />
              </TouchableOpacity>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.similarScroll}>
              {similarProducts.map((item, index) => (
                <View key={item.id} style={{ width: width * 0.4, marginRight: SPACING.md }}>
                  <ProductCard
                    product={item}
                    themeColor={activeColor}
                    onPress={() => handleSelectSimilarProduct(item)}
                    index={index}
                  />
                </View>
              ))}
            </ScrollView>
          </View>
        )}

      </ScrollView>

      {/* Sticky Bottom bar */}
      <View style={styles.bottomBar}>
        <View style={styles.bottomPriceCol}>
          <Text style={styles.bottomOriginalPrice}>{originalPrice}</Text>
          <Text style={styles.bottomCurrentPrice}>{price}</Text>
        </View>
        <TouchableOpacity style={[styles.addButton, { backgroundColor: activeColor }]} onPress={handleAddToCart} activeOpacity={0.7}>
          <Package size={20} color={COLORS.white} />
          <Text style={styles.addButtonText}>Add to Cart</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  heroSection: {
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    position: 'relative',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  badgeTopLeft: {
    position: 'absolute',
    top: SPACING.xl,
    left: SPACING.xl,
    zIndex: 10,
    backgroundColor: '#494bd6',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  bestsellerText: {
    ...FONTS.bold,
    fontSize: 10,
    color: COLORS.white,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  actionTopRight: {
    position: 'absolute',
    top: SPACING.xl,
    right: SPACING.xl,
    zIndex: 10,
    gap: SPACING.md,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  imageContainer: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: SPACING.xl,
  },
  heroImage: { width: '100%', height: '100%', resizeMode: 'contain' },
  ratingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.md,
  },
  ratingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.md,
    gap: 4,
  },
  ratingText: { ...FONTS.bold, fontSize: 12 },
  ratingDivider: { width: 1, height: 12, backgroundColor: COLORS.border, marginHorizontal: 2 },
  reviewText: { ...FONTS.medium, fontSize: 12, color: COLORS.textSecondary },
  expiryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceLight,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: RADIUS.md,
    gap: 4,
  },
  expiryText: { ...FONTS.medium, fontSize: 12, color: COLORS.textSecondary },
  section: {
    backgroundColor: COLORS.surface,
    padding: SPACING.lg,
    marginTop: SPACING.sm,
  },
  name: { ...FONTS.h1, fontSize: 20, marginBottom: 4 },
  subtitle: { ...FONTS.medium, fontSize: 14, color: COLORS.textSecondary, marginBottom: SPACING.md },
  specialBadge: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.brand,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    marginBottom: SPACING.sm,
  },
  specialBadgeText: { ...FONTS.bold, fontSize: 10, color: COLORS.white },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACING.sm,
    marginBottom: SPACING.xl,
  },
  price: { ...FONTS.bold, fontSize: 28, lineHeight: 32, color: COLORS.textPrimary },
  originalPrice: { ...FONTS.medium, fontSize: 14, color: COLORS.textSecondary, textDecorationLine: 'line-through', marginBottom: 4 },
  discountText: { ...FONTS.bold, fontSize: 14, marginBottom: 4 },
  weightSection: {
    marginBottom: SPACING.xl,
  },
  weightLabel: { ...FONTS.bold, fontSize: 14, marginBottom: SPACING.md },
  weightScroll: {
    gap: SPACING.md,
    paddingBottom: 8,
  },
  weightChip: {
    minWidth: 80,
    borderWidth: 2,
    borderRadius: RADIUS.lg,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weightChipInactive: {
    minWidth: 80,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weightChipText: { ...FONTS.bold, fontSize: 14 },
  weightChipTextInactive: { ...FONTS.medium, fontSize: 14, color: COLORS.textPrimary },
  weightChipSub: { ...FONTS.medium, fontSize: 10, color: COLORS.textSecondary, marginTop: 2 },
  guaranteeBox: {
    backgroundColor: COLORS.surfaceLight,
    padding: SPACING.md,
    borderRadius: RADIUS.xl,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  guaranteeTextCol: { flex: 1 },
  guaranteeTitle: { ...FONTS.bold, fontSize: 14 },
  guaranteeDesc: { ...FONTS.medium, fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  warning: { ...FONTS.caption, color: COLORS.warning, flex: 1 },
  
  accordionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
  },
  accordionTitle: { ...FONTS.bold, fontSize: 16 },
  accordionContent: {
    marginTop: SPACING.md,
  },
  highlightsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: SPACING.md,
  },
  highlightItem: {
    width: '50%',
  },
  highlightLabel: { ...FONTS.medium, fontSize: 12, color: COLORS.textSecondary, marginBottom: 4 },
  highlightValue: { ...FONTS.medium, fontSize: 14, color: COLORS.textPrimary },
  descBox: {
    marginTop: SPACING.lg,
    paddingTop: SPACING.lg,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  descText: { ...FONTS.medium, fontSize: 14, color: COLORS.textPrimary, lineHeight: 22 },
  
  sectionTitle: { ...FONTS.bold, fontSize: 16, marginBottom: SPACING.md },
  deliveryCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
  },
  deliveryCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    padding: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  deliveryAddressType: { ...FONTS.bold, fontSize: 14 },
  deliveryAddressText: { ...FONTS.medium, fontSize: 12, color: COLORS.textSecondary, maxWidth: 150 },
  deliveryCardBody: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
    backgroundColor: COLORS.surfaceLight,
    padding: SPACING.md,
  },
  deliveryETA: { ...FONTS.bold, fontSize: 14 },
  deliverySubtext: { ...FONTS.medium, fontSize: 12, color: COLORS.textSecondary, marginTop: 4 },
  
  trustBadgesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: SPACING.lg,
    paddingHorizontal: SPACING.sm,
  },
  trustBadge: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  trustIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surfaceLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  trustText: { ...FONTS.medium, fontSize: 10, textAlign: 'center' },
  
  similarHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  similarArrowBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.textPrimary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  reviewsEmpty: {
    ...FONTS.medium,
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingVertical: SPACING.xl,
  },
  reviewsList: {
    gap: SPACING.md,
  },
  reviewCard: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  reviewCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.xs,
  },
  reviewerName: {
    ...FONTS.bold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  reviewRatingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#4CAF50',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  reviewRatingText: {
    ...FONTS.bold,
    fontSize: 11,
    color: COLORS.white,
  },
  reviewComment: {
    ...FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
    lineHeight: 20,
    marginBottom: SPACING.xs,
  },
  reviewDate: {
    ...FONTS.medium,
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  similarScroll: {
    paddingBottom: SPACING.md,
  },

  bottomBar: { 
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    padding: SPACING.lg, 
    backgroundColor: COLORS.surface, 
    borderTopWidth: 1, 
    borderTopColor: COLORS.borderLight,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 10,
  },
  bottomPriceCol: {
    flex: 1,
  },
  bottomOriginalPrice: { ...FONTS.medium, fontSize: 14, color: COLORS.textSecondary, textDecorationLine: 'line-through', lineHeight: 14 },
  bottomCurrentPrice: { ...FONTS.bold, fontSize: 20, color: COLORS.textPrimary, lineHeight: 24 },
  addButton: { 
    flex: 2,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: 14, 
    paddingHorizontal: SPACING.xl,
    borderRadius: RADIUS.lg,
    elevation: 2,
  },
  addButtonText: { ...FONTS.bold, color: COLORS.white, fontSize: 16 },
});
