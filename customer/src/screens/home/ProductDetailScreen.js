import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { showAlert } from '../../lib/alert';
import { addToCartWithSync, clearCartWithSync, selectCartStoreId, selectCartGroupId, selectCartGroupName } from '../../store/slices/cartSlice';
import { selectActiveColor, selectSections, selectGroups } from '../../store/slices/themeSlice';
import { selectActiveStore } from '../../store/slices/storeContextSlice';
import { selectWishlistIdSet, selectWishlistSyncing, toggleWishlist } from '../../store/slices/wishlistSlice';
import ImageWithFallback from '../../components/ImageWithFallback';
import supabase from '../../lib/supabase';
import { MapPin, Package, AlertTriangle, Heart, Star, Info, ChevronDown, ChevronUp, Truck, Wrench, Car } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import DesktopFooter from '../../components/DesktopFooter';
import ProductCard from '../../components/ProductCard';
import useRequireAuth from '../../hooks/useRequireAuth';





export default function ProductDetailScreen({ route, navigation }) {
  const { product: initialProduct, sectionId, id } = route.params || {};
  const [product, setProduct] = useState(initialProduct);
  const dispatch = useDispatch();
  const activeColor = useSelector(selectActiveColor);
  const cartStoreId = useSelector(selectCartStoreId);
  const cartGroupId = useSelector(selectCartGroupId);
  const cartGroupName = useSelector(selectCartGroupName);
  const cartItemsCount = useSelector((state) => state.cart.items.length);
  const sections = useSelector(selectSections);
  const groups = useSelector(selectGroups);
  const activeStore = useSelector(selectActiveStore);
  
  const productSectionId = sectionId || product?.section_id;
  const currentSection = sections.find((s) => s.id === productSectionId);
  const currentGroup = groups.find((g) => g.id === currentSection?.group_id);
  
  const [quantity, setQuantity] = useState(1);
  const [selectedPackIndex, setSelectedPackIndex] = useState(0);
  const [highlightsOpen, setHighlightsOpen] = useState(false);
  const [ratingData, setRatingData] = useState({ avg_rating: 0, review_count: 0 });
  const [reviews, setReviews] = useState([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [similarProducts, setSimilarProducts] = useState([]);
  const [variants, setVariants] = useState([]);
  const [variantsLoading, setVariantsLoading] = useState(true);
  const { profile, user } = useSelector((state) => state.auth);
  const userId = user?.id || profile?.id;
  const requireAuth = useRequireAuth();
  
  const wishlistIdSet = useSelector(selectWishlistIdSet);
  const wishlistSyncing = useSelector(selectWishlistSyncing);
  const isWishlisted = product ? wishlistIdSet.has(product.id) : false;
  
  const { isDesktop, isTablet, isLargeDesktop, pagePadding, showFooter } = useResponsiveLayout();

  const [productLoading, setProductLoading] = useState(!initialProduct && !!id);
  const [productError, setProductError] = useState(false);

  const getGridCols = () => {
    if (isLargeDesktop) return 5;
    if (isDesktop) return 4;
    if (isTablet) return 3;
    return 2;
  };
  const gridCols = getGridCols();

  useEffect(() => {
    fetchProduct();
  }, [id, initialProduct?.id]);

  async function fetchProduct() {
    const targetId = id || initialProduct?.id;
    if (!targetId) {
      if (!initialProduct) {
        setProductError(true);
        setProductLoading(false);
      }
      return;
    }
    
    if (!initialProduct) {
      setProductLoading(true);
    }
    setProductError(false);
    
    try {
      if (!activeStore.isAdminStore && activeStore.id) {
        const { data, error } = await supabase
          .from('store_products')
          .select('*, product:products!inner(*)')
          .eq('store_id', activeStore.id)
          .eq('product_id', targetId)
          .eq('is_available', true)
          .maybeSingle();
        
        if (error) throw error;
        if (data) {
          setProduct(prev => ({
            ...prev,
            ...data.product,
            price: data.price,
            mrp: data.mrp,
            store_id: data.store_id,
          }));
        }
      } else {
        const { data, error } = await supabase
          .from('products')
          .select('*')
          .eq('id', targetId)
          .eq('is_active', true)
          .maybeSingle();
          
        if (error) throw error;
        if (data) {
          setProduct(prev => ({
            ...prev,
            ...data,
          }));
        } else if (!initialProduct) {
          throw new Error('Product not found');
        }
      }
    } catch (err) {
      console.error('Failed to load full product:', err);
      if (!initialProduct) setProductError(true);
    } finally {
      setProductLoading(false);
    }
  }

  useEffect(() => {
    if (!product) return;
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
    fetchRating();
    fetchReviews();
  }, [product?.id, profile?.id]);

  const images = product?.images || [];
  
  useEffect(() => {
    if (!product) return;
    let cancelled = false;
    async function fetchVariants() {
      // MVP: If it's a partner store, they don't have variants
      if (!activeStore.isAdminStore) {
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
  }, [product?.id, activeStore, product]);

  // Fetch real "similar" products from the same section/store, excluding this one
  React.useEffect(() => {
    if (!product) return;
    let cancelled = false;
    async function fetchSimilar() {
      if (!activeStore.isAdminStore) {
        // Store/partner products live in store_products, not products
        const { data, error } = await supabase
          .from('store_products')
          .select('*, product:products!inner(*)')
          .eq('store_id', activeStore.id)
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
  }, [product?.id, sectionId, activeStore]);

  if (productLoading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={activeColor} />
      </View>
    );
  }

  if (productError || !product) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', padding: SPACING.xl }]}>
        <AlertTriangle size={48} color={COLORS.textMuted} style={{ marginBottom: SPACING.md }} />
        <Text style={{ ...FONTS.h3, marginBottom: SPACING.sm }}>Product Not Found</Text>
        <Text style={{ ...FONTS.regular, color: COLORS.textMuted, textAlign: 'center', marginBottom: SPACING.xl }}>
          The product you are looking for does not exist or failed to load.
        </Text>
        <TouchableOpacity
          style={{ backgroundColor: activeColor, paddingVertical: 12, paddingHorizontal: 24, borderRadius: RADIUS.md, marginBottom: SPACING.md }}
          onPress={fetchProduct}
        >
          <Text style={{ ...FONTS.semibold, color: COLORS.white }}>Retry</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={{ paddingVertical: 12, paddingHorizontal: 24, borderRadius: RADIUS.md }}
          onPress={() => navigation.navigate('HomeTab', { screen: 'Home' })}
        >
          <Text style={{ ...FONTS.semibold, color: activeColor }}>Back to Home</Text>
        </TouchableOpacity>

      </View>
    );
  }

  const selectedPack = variants[selectedPackIndex] || variants[0] || {};
  const currentPriceNum = selectedPack.price != null ? parseFloat(selectedPack.price) : (product.price != null ? parseFloat(product.price) : 0);
  const mrpNum = selectedPack.mrp ? parseFloat(selectedPack.mrp) : (product.mrp ? parseFloat(product.mrp) : null);
  
  const hasDiscount = mrpNum && mrpNum > currentPriceNum;
  const discountPercent = hasDiscount ? Math.round(((mrpNum - currentPriceNum) / mrpNum) * 100) : 0;
  const originalPrice = hasDiscount ? `₹${Math.round(mrpNum).toLocaleString('en-IN')}` : null;
  const price = `₹${currentPriceNum.toLocaleString('en-IN')}`;

  // Show real expiry date only if the product has one
  const expiryDate = product.expiry_date ? new Date(product.expiry_date) : null;
  const expiryLabel = expiryDate && !isNaN(expiryDate.getTime())
    ? expiryDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  function handleSelectPack(index) {
    setSelectedPackIndex(index);
    setQuantity(1); // Variants are separate line items, so we just add 1 of that variant
  }



  function handleAddToCart() {
    if (product?.item_type === 'service' || product?.item_type === 'vehicle_inquiry') return;

    if (cartItemsCount > 0 && cartGroupId && currentGroup?.id && cartGroupId !== currentGroup.id) {
      showAlert(
        'Replace Cart Items?',
        `Your cart already contains items from ${cartGroupName || 'another category group'}. Would you like to clear your cart and start a new order for ${currentGroup.name}?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Clear & Add',
            style: 'destructive',
            onPress: () => {
              dispatch(clearCartWithSync(userId)).then(() => {
                doAddToCart();
              });
            },
          },
        ]
      );
      return;
    }

    if (switchingPaths) {
      showAlert(
        'Switch Store?',
        'Adding this item will clear your current cart from a different store.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Continue',
            style: 'destructive',
            onPress: () => {
              dispatch(clearCartWithSync(userId)).then(() => {
                doAddToCart();
              });
            },
          },
        ]
      );
      return;
    }
    doAddToCart();
  }

  function doAddToCart() {
    const cartItem = {
      productId: product.id,
      productName: product.name,
      quantity,
      unitPrice: currentPriceNum,
      images: product.images,
      unit: selectedPack.label || product.unit,
      storeId: activeStore.isAdminStore ? null : activeStore.id,
      storeName: activeStore.isAdminStore ? null : activeStore.name,
      sectionId: productSectionId,
      groupId: currentGroup?.id || null,
      groupName: currentGroup?.name || null,
      variantId: selectedPack.id || null,
      itemType: product.item_type || 'physical',
    };
    requireAuth('Sign in to add products to your cart.', { type: 'cart', item: cartItem }, () => {
      dispatch(
        addToCartWithSync({
          userId,
          item: cartItem,
        })
      );
      showAlert(
        'Added to Cart',
        `${product.name} (${quantity}) added to your cart.`,
        [
          { text: 'Keep Shopping', style: 'cancel' },
          { text: 'View Cart', onPress: () => navigation.navigate('CartTab', { screen: 'Cart' }) },
        ]
      );
    });
  }

  function handleSelectSimilarProduct(item) {
    navigation.push('ProductDetail', { product: item, sectionId: sectionId || product?.section_id || item.section_id });
  }

  const handleToggleWishlist = () => {
    if (wishlistSyncing[product.id]) return;
    const wasWishlisted = wishlistIdSet.has(product.id);
    requireAuth('Sign in to save products to your wishlist.', { type: 'wishlist', productId: product.id }, () => {
      dispatch(toggleWishlist({ userId, productId: product.id, wasWishlisted }));
    });
  };

  // Warn if switching paths
  const currentStoreId = activeStore.isAdminStore ? null : activeStore.id;
  const switchingPaths = cartStoreId !== null && cartStoreId !== currentStoreId;

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[{ paddingBottom: 100 }, isDesktop && styles.desktopScrollContainer]}>
        
        <View style={isDesktop ? styles.desktopRow : undefined}>
          {/* Left Column (Image) on Desktop, Top on Mobile */}
          <View style={isDesktop ? styles.desktopColLeft : undefined}>
            <View style={styles.heroSection}>
          {product.is_bestseller && (
            <View style={styles.badgeTopLeft}>
              <Text style={styles.bestsellerText}>Bestseller</Text>
            </View>
          )}
          <View style={styles.actionTopRight}>
            <TouchableOpacity style={styles.iconBtn} onPress={handleToggleWishlist}>
              <Heart size={20} color={isWishlisted ? COLORS.danger : COLORS.textPrimary} fill={isWishlisted ? COLORS.danger : 'transparent'} />
            </TouchableOpacity>
          </View>

          <View style={styles.imageContainer}>
            <ImageWithFallback
              uri={images[0]}
              style={styles.heroImage}
            />
          </View>
          {!isDesktop && (<View style={styles.titlePriceSection}>
            <Text style={styles.title}>{product.name}</Text>
            {product.brand ? <Text style={styles.brand}>By {product.brand}</Text> : null}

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
          </View>)}

          <View style={styles.ratingRow}>
            <View style={styles.ratingBox}>
              <Text style={styles.ratingText}>{ratingData.avg_rating > 0 ? ratingData.avg_rating : 'New'}</Text>
              <Star size={12} color={activeColor} fill={activeColor} />
              <View style={styles.ratingDivider} />
              <Text style={styles.reviewText}>{ratingData.review_count} reviews</Text>
            </View>
            {expiryLabel && (
              <View style={styles.expiryBox}>
                <Info size={12} color={COLORS.textSecondary} />
                <Text style={styles.expiryText}>Expiry <Text style={{fontWeight: 'bold'}}>{expiryLabel}</Text></Text>
              </View>
            )}
          </View>
            </View>
          </View>

          {/* Right Column (Details) on Desktop, Bottom on Mobile */}
          <View style={isDesktop ? styles.desktopColRight : undefined}>
            {/* Product Details Info */}
            <View style={styles.section}>
          {isDesktop && (
            <>
              <Text style={[styles.name, styles.nameDesktop]}>{product.name}</Text>
              {product.brand ? <Text style={styles.subtitle}>{product.brand}</Text> : null}
              {hasDiscount && (
                <View style={[styles.specialBadge, { backgroundColor: activeColor }]}>
                  <Text style={styles.specialBadgeText}>Special Price</Text>
                </View>
              )}
              <View style={styles.priceRow}>
                <Text style={styles.price}>{price}</Text>
                {hasDiscount && <Text style={styles.originalPrice}>{originalPrice}</Text>}
                {hasDiscount && <Text style={[styles.discountText, { color: activeColor }]}>{discountPercent}% OFF</Text>}
              </View>
              <Text style={styles.taxText}>(Inclusive of all taxes)</Text>
            </>
          )}

          {/* Variants Selector */}
          {!variantsLoading && variants.length > 0 && product.item_type !== 'service' && product.item_type !== 'vehicle_inquiry' && (
            <View style={styles.weightSection}>
              <Text style={styles.weightLabel}>
                {product.item_type === 'weighted' ? 'Select Weight / Pack: ' : product.item_type === 'menu' ? 'Select Portion: ' : 'Select Size: '}
                <Text style={{ fontWeight: 'normal' }}>{selectedPack?.label}</Text>
              </Text>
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
          {!activeStore.isAdminStore ? (
            <View style={styles.guaranteeBox}>
              <MapPin size={20} color={activeColor} style={{ marginTop: 2 }} />
              <View style={styles.guaranteeTextCol}>
                <Text style={styles.guaranteeTitle}>From {activeStore.name}</Text>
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
                  <Text style={styles.highlightLabel}>Form Factor</Text>
                  <Text style={styles.highlightValue}>{product.unit || 'Pack'}</Text>
                </View>
              </View>
              
              {product.description ? (
                <View style={styles.descBox}>
                  <Text style={styles.highlightLabel}>Description</Text>
                  <Text style={styles.descText}>{product.description}</Text>
                </View>
              ) : null}
            </View>
          )}
        </View>

        {/* Delivery Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Delivery details</Text>
          <View style={styles.deliveryCard}>
            <View style={styles.deliveryCardBody}>
              <Truck size={20} color={activeColor} style={{ marginTop: 2 }} />
              <View>
                <Text style={styles.deliveryETA}>Delivery details at checkout</Text>
                <Text style={styles.deliverySubtext}>Add items to cart to see delivery estimate</Text>
              </View>
            </View>
          </View>
      </View>
    </View>
        </View>

        {/* Reviews Section - Full Width Below Product */}
        <View style={[styles.section, isDesktop && styles.fullWidthSection]}>
          <Text style={styles.sectionTitle}>Customer Reviews</Text>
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

        {/* Similar Products - Full Width Below Product */}
        {similarProducts.length > 0 && (
          <View style={[styles.section, isDesktop && styles.fullWidthSection]}>
            <View style={styles.similarHeader}>
              <Text style={styles.sectionTitle}>Similar Products</Text>
            </View>
            <View style={styles.productGridWrapper}>
              {similarProducts.map((item, index) => (
                <View key={item.id} style={{ width: `${100 / gridCols}%`, padding: SPACING.sm }}>
                  <ProductCard
                    product={item}
                    themeColor={activeColor}
                    onPress={() => handleSelectSimilarProduct(item)}
                    index={index}
                  />
                </View>
              ))}
            </View>
          </View>
        )}

        {showFooter && <DesktopFooter />}
      </ScrollView>

      {/* Sticky Bottom bar */}
      <View style={[styles.bottomBar, isDesktop && { paddingHorizontal: pagePadding, justifyContent: 'flex-end', gap: 24 }]}>
        <View style={[styles.bottomPriceCol, isDesktop && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', minWidth: 140 }]}>
          {hasDiscount && <Text style={styles.bottomOriginalPrice}>{originalPrice}</Text>}
          <Text style={styles.bottomCurrentPrice}>{price}</Text>
        </View>
        {product.item_type === 'service' ? (
          <TouchableOpacity
            style={[styles.addButton, isDesktop && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', width: 340 }, { backgroundColor: activeColor }]}
            onPress={() =>
              navigation.navigate('ServiceRequest', {
                service: { id: product.category_id || product.id, name: product.name },
              })
            }
            activeOpacity={0.7}
          >
            <Wrench size={20} color={COLORS.white} />
            <Text style={styles.addButtonText}>Book Service</Text>
          </TouchableOpacity>
        ) : product.item_type === 'vehicle_inquiry' ? (
          <TouchableOpacity
            style={[styles.addButton, isDesktop && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', width: 340 }, { backgroundColor: activeColor }]}
            onPress={() =>
              navigation.navigate('ServiceRequest', {
                service: { id: product.category_id || product.id, name: product.name },
              })
            }
            activeOpacity={0.7}
          >
            <Car size={20} color={COLORS.white} />
            <Text style={styles.addButtonText}>Check On-Road Price</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={[styles.addButton, isDesktop && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', width: 340 }, { backgroundColor: activeColor }]} onPress={handleAddToCart} activeOpacity={0.7}>
            <Package size={20} color={COLORS.white} />
            <Text style={styles.addButtonText}>Add to Cart</Text>
          </TouchableOpacity>
        )}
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
    backgroundColor: '#F1F8F3',
    borderRadius: 28,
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
  nameDesktop: { fontSize: 38, lineHeight: 46, fontFamily: 'PlusJakartaSans_800ExtraBold', letterSpacing: -0.8, marginBottom: 8 },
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
  price: { ...FONTS.bold, fontSize: 28, lineHeight: 34, color: COLORS.textPrimary, fontFamily: 'PlusJakartaSans_800ExtraBold' },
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
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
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
  
  /* Desktop Layout Styles */
  desktopScrollContainer: {
    paddingTop: 32,
    paddingHorizontal: 48,
    alignItems: 'center',
    width: '100%',
  },
  desktopRow: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 1344,
    gap: 64,
    alignItems: 'flex-start',
  },
  desktopColLeft: {
    flex: 1,
    position: 'sticky',
    top: SPACING.xl,
  },
  desktopColRight: {
    flex: 1,
  },
  fullWidthSection: {
    width: '100%',
    maxWidth: 1344,
    marginTop: SPACING.xl,
    alignSelf: 'center',
  },
  productGridWrapper: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -SPACING.sm,
  },
});
