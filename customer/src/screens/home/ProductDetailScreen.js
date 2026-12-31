import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import { available, variantsFor } from '../../lib/availability';
import { useIsFocused } from '@react-navigation/native';
import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Platform, Linking } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { showAlert } from '../../lib/alert';
import { addToCartWithSync, clearCartWithSync, selectCartStoreId, selectCartGroupId, selectCartGroupName } from '../../store/slices/cartSlice';
import { selectActiveColor, selectSections, selectGroups } from '../../store/slices/themeSlice';
import { fetchCatalogProducts } from '../../lib/productHelpers';
import { selectWishlistIdSet, selectWishlistSyncing, toggleWishlist } from '../../store/slices/wishlistSlice';
import { ProductPhoto, useProductPhotos } from '../../components/ProductPhoto';
import { productPhotoUrls } from '../../lib/imageUtils';
import supabase from '../../lib/supabase';
import { MapPin, Package, AlertTriangle, Heart, Star, Info, ChevronDown, ChevronUp, Truck, Wrench, Car } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import DesktopFooter from '../../components/DesktopFooter';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import { ProductCardSkeleton } from '../../components/ProductGridSkeleton';
import ProductCard from '../../components/ProductCard';
import useRequireAuth from '../../hooks/useRequireAuth';





export default function ProductDetailScreen({ route, navigation }) {
  useCustomerLanguage();
  const focused = useIsFocused();
  const params = route.params || {};
  const productId = params.id || params.product?.id;
  const storeId = params.storeId || params.product?.store_id || null;
  const productKey = `${productId || ''}:${storeId || ''}`;
  const [detail, setDetail] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [selectedPackIndex, setSelectedPackIndex] = useState(0);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [highlightsOpen, setHighlightsOpen] = useState(false);
  const [reviewState, setReviewState] = useState(null);
  const [similar, setSimilar] = useState(null);
  const [adding, setAdding] = useState(false);
  const dispatch = useDispatch();
  const activeColor = useSelector(selectActiveColor);
  const cartStoreId = useSelector(selectCartStoreId);
  const cartGroupId = useSelector(selectCartGroupId);
  const cartGroupName = useSelector(selectCartGroupName);
  const cartItemsCount = useSelector((state) => state.cart.items.length);
  const sections = useSelector(selectSections);
  const groups = useSelector(selectGroups);
  const userId = useSelector((state) => state.auth.user?.id);
  const wishlistIdSet = useSelector(selectWishlistIdSet);
  const wishlistSyncing = useSelector(selectWishlistSyncing);
  const requireAuth = useRequireAuth();
  const { isDesktop, isTablet, isLargeDesktop, pagePadding, showFooter } = useResponsiveLayout();
  const gridCols = isLargeDesktop ? 5 : isDesktop ? 4 : isTablet ? 3 : 2;
  const current = detail?.key === productKey && detail.attempt === attempt ? detail : null;
  const product = current?.product;
  const { photos: images, reject } = useProductPhotos(product?.images);
  const variants = current?.variants || [];
  const productLoading = Boolean(productId && !current);
  const productSectionId = product?.section_id;
  const currentSection = sections.find((section) => section.id === productSectionId);
  const currentGroup = groups.find((group) => group.id === currentSection?.group_id);
  const reviews = reviewState?.key === productKey ? reviewState.rows : [];
  const reviewsLoading = reviewState?.key !== productKey;
  const reviewsFailed = !reviewsLoading && reviewState.error;
  const ratingData = !reviewsLoading ? reviewState.rating : null;
  const similarLoading = Boolean(productSectionId && similar?.key !== productKey);
  const similarProducts = similar?.key === productKey ? similar.items : [];
  const reviewCount = Number(ratingData?.review_count ?? reviews.length);
  const isWishlisted = Boolean(product && wishlistIdSet.has(product.id));

  useEffect(() => {
    if (!productId || !focused) return;

    let active = true;
    const controller = new AbortController();
    const fail = () => setDetail({ key: productKey, attempt, error: true });
    const timer = setTimeout(() => {
      if (!active) return;
      fail();
      controller.abort();
    }, 12000);

    async function load() {
      try {
        const query = storeId
          ? supabase.from('store_catalog')
            .select('price, mrp, stock_quantity, variants, variant_pricing, is_available, store:stores(name), product:products!inner(*, category:categories(item_type))')
            .eq('store_id', storeId).eq('product_id', productId).eq('product.is_active', true)
          : supabase.from('products')
            .select('*, category:categories(item_type), variants:product_variants(id, label, price, mrp, is_default, sort_order)')
            .eq('id', productId).eq('is_active', true).eq('variants.is_active', true);

        const { data, error } = await query.abortSignal(controller.signal).maybeSingle();
        if (!active || controller.signal.aborted) return;
        if (error) throw error;
        const row = storeId ? data?.product : data;
        if (!row) {
          setDetail({ key: productKey, attempt });
          return;
        }

        const packs = variantsFor(data)
          .sort((a, b) => a.sort_order - b.sort_order);
        const storePrice = storeId ? Number(data.price) : Number(row.default_price ?? row.price);
        const options = packs.length ? packs : [{
          id: null,
          label: row.unit || translate("Standard"),
          price: storePrice,
          mrp: storeId ? data.mrp : row.mrp,
        }];
        setSelectedPackIndex(Math.max(0, options.findIndex((pack) => pack.is_default)));
        setPhotoIndex(0);
        setHighlightsOpen(false);
        setDetail({
          key: productKey,
          attempt,
          product: {
            ...row,
            item_type: row.category?.item_type || 'physical',
            storeName: storeId ? data.store?.name : null,
            available: available(data) && (storeId ? !data.variant_pricing || packs.length > 0 : packs.length > 0),
            stock_quantity: data.stock_quantity,
          },
          variants: options,
        });
      } catch {
        if (active && !controller.signal.aborted) fail();
      } finally {
        clearTimeout(timer);
      }
    }

    load();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [productId, storeId, productKey, attempt, focused]);

  useEffect(() => {
    if (!product?.id) return;
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    async function loadReviews() {
      try {
        const [rating, result] = await Promise.all([
          supabase.rpc('get_product_rating', { p_product_id: product.id }).abortSignal(controller.signal),
          supabase.from('reviews')
            .select('id, rating, comment, created_at, customer:users!reviews_customer_id_fkey(name)')
            .eq('product_id', product.id).eq('is_hidden', false)
            .order('created_at', { ascending: false }).limit(12).abortSignal(controller.signal),
        ]);
        if (active) setReviewState({
          key: productKey, rows: result.data || [], rating: rating.data?.[0], error: Boolean(result.error),
        });
      } catch {
        if (active) setReviewState({ key: productKey, rows: [], error: true });
      } finally {
        clearTimeout(timer);
      }
    }

    loadReviews();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [product?.id, productKey, attempt]);

  useEffect(() => {
    if (!product?.id || !productSectionId) return;
    let active = true;
    fetchCatalogProducts({
      storeContext: storeId ? { id: storeId, isAdminStore: false } : null,
      sectionId: productSectionId,
      categoryId: product.category_id ? [product.category_id] : undefined,
      limit: 7,
    }).then((items) => {
      if (active) setSimilar({ key: productKey, items: items.filter((item) => item.id !== product.id).slice(0, 6) });
    }).catch(() => {
      if (active) setSimilar({ key: productKey, items: [] });
    });
    return () => { active = false; };
  }, [product?.id, product?.category_id, productSectionId, productKey, storeId]);

  if (productLoading) {
    return <ProductDetailSkeleton isDesktop={isDesktop} pagePadding={pagePadding} preview={params.product} />;
  }

  if (!product) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', padding: SPACING.xl }]}>
        <AlertTriangle size={48} color={COLORS.textMuted} style={{ marginBottom: SPACING.md }} />
        <Text style={{ ...FONTS.h3, marginBottom: SPACING.sm }}>{current?.error ? translate("Could not load this product") : translate("Product unavailable")}</Text>
        <Text style={{ ...FONTS.regular, color: COLORS.textMuted, textAlign: 'center', marginBottom: SPACING.xl }}>
          {current?.error ? translate("Check your connection and try again.") : translate("This listing may have been removed or is no longer active.")}
        </Text>
        {current?.error && <TouchableOpacity
          accessibilityRole="button"
          style={{ backgroundColor: activeColor, paddingVertical: 12, paddingHorizontal: 24, borderRadius: RADIUS.md, marginBottom: SPACING.md }}
          onPress={() => setAttempt((value) => value + 1)}
        >
          <Text style={{ ...FONTS.semibold, color: COLORS.white }}>{translate("Retry")}</Text>
        </TouchableOpacity>}
        <TouchableOpacity
          style={{ paddingVertical: 12, paddingHorizontal: 24, borderRadius: RADIUS.md }}
          accessibilityRole="button"
          onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('HomeTab', { screen: 'Home' })}
        >
          <Text style={{ ...FONTS.semibold, color: activeColor }}>{translate("Keep shopping")}</Text>
        </TouchableOpacity>

      </View>
    );
  }

  const selectedPack = variants[selectedPackIndex];
  const currentPriceNum = Number(selectedPack?.price);
  const mrpNum = Number(selectedPack?.mrp);
  const isPriced = Number.isFinite(currentPriceNum) && currentPriceNum > 0;
  const isInquiry = ['service', 'vehicle_inquiry'].includes(product.item_type);
  const canAdd = product.available && isPriced && !isInquiry;
  const switchingPaths = cartItemsCount > 0 && cartStoreId !== storeId;
  const hasDiscount = isPriced && mrpNum > currentPriceNum;
  const discountPercent = hasDiscount ? Math.round(((mrpNum - currentPriceNum) / mrpNum) * 100) : 0;
  const originalPrice = hasDiscount ? `₹${mrpNum.toLocaleString('en-IN')}` : null;
  const price = isPriced ? `₹${currentPriceNum.toLocaleString('en-IN')}` : isInquiry ? translate("Price on request") : translate("Price unavailable");
  const selectedPhoto = images[photoIndex] || images[0];
  const credit = product.attributes?.catalog_photo;

  // Show real expiry date only if the product has one
  const expiryDate = product.expiry_date ? new Date(product.expiry_date) : null;
  const expiryLabel = expiryDate && !isNaN(expiryDate.getTime())
    ? expiryDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  function handleAddToCart() {
    if (!canAdd || adding) return;

    const item = {
      productId: product.id,
      productName: product.name,
      quantity: 1,
      unitPrice: currentPriceNum,
      images: product.images,
      unit: selectedPack?.label || product.unit,
      storeId,
      storeName: product.storeName,
      sectionId: productSectionId,
      groupId: currentGroup?.id || null,
      groupName: currentGroup?.name || null,
      variantId: selectedPack?.id || null,
      itemType: product.item_type,
      stock_quantity: selectedPack?.stock_quantity ?? product.stock_quantity,
    };

    async function add(replace = false) {
      setAdding(true);
      try {
        if (replace) await dispatch(clearCartWithSync(userId)).unwrap();
        await dispatch(addToCartWithSync({ userId, item })).unwrap();
        showAlert(translate("Added to cart"), product.name, [
          { text: translate("Keep shopping"), style: 'cancel' },
          { text: translate("View cart"), onPress: () => navigation.navigate('CartTab', { screen: 'Cart' }) },
        ]);
      } catch {
        showAlert(translate("Could not update your cart"), translate("Please try again."));
      } finally {
        setAdding(false);
      }
    }

    requireAuth(translate("Sign in to add products to your cart."), { type: 'cart', item }, () => {
      const switchingGroup = cartItemsCount > 0 && cartGroupId && currentGroup?.id && cartGroupId !== currentGroup.id;
      if (switchingPaths || switchingGroup) {
        showAlert(translate("Replace cart items?"), switchingPaths
          ? translate("This product is sold by a different store.")
          : translate("Your cart contains items from {0}.", [cartGroupName || 'another category group']), [
          { text: translate("Cancel"), style: 'cancel' },
          { text: translate("Clear and add"), style: 'destructive', onPress: () => add(true) },
        ]);
      } else {
        add();
      }
    });
  }

  function handleSelectSimilarProduct(item) {
    navigation.push('ProductDetail', { id: item.id, storeId: item.store_id || undefined });
  }

  const handleToggleWishlist = () => {
    if (wishlistSyncing[product.id]) return;
    const wasWishlisted = wishlistIdSet.has(product.id);
    requireAuth(translate("Sign in to save products to your wishlist."), { type: 'wishlist', productId: product.id }, () => {
      dispatch(toggleWishlist({ userId, productId: product.id, wasWishlisted }));
    });
  };

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[{ paddingBottom: 100 }, isDesktop && styles.desktopScrollContainer]}>
        
        <View style={isDesktop ? styles.desktopRow : undefined}>
          {/* Left Column (Image) on Desktop, Top on Mobile */}
          <View style={isDesktop ? styles.desktopColLeft : undefined}>
            <View style={styles.heroSection}>
          {product.is_bestseller && (
            <View style={styles.badgeTopLeft}>
              <Text style={styles.bestsellerText}>{translate("Bestseller")}</Text>
            </View>
          )}
          <View style={styles.actionTopRight}>
            <TouchableOpacity style={styles.iconBtn} onPress={handleToggleWishlist} accessibilityRole="button"
              accessibilityLabel={isWishlisted ? translate("Remove from wishlist") : translate("Save to wishlist")}
              disabled={Boolean(wishlistSyncing[product.id])}>
              <Heart size={20} color={isWishlisted ? COLORS.danger : COLORS.textPrimary} fill={isWishlisted ? COLORS.danger : 'transparent'} />
            </TouchableOpacity>
          </View>

          <View style={selectedPhoto ? styles.imageContainer : styles.textOnlyHeader}>
            {!isInquiry && !product.available && <Text style={{ position: 'absolute', top: selectedPhoto ? 16 : 50, left: 16, zIndex: 2,
              color: COLORS.white, backgroundColor: COLORS.danger, padding: 8, borderRadius: 8 }}>{translate('Out of Stock')}</Text>}
            <ProductPhoto uri={selectedPhoto} name={product.name} reject={reject} style={styles.heroImage} />
          </View>
          {selectedPhoto && credit?.image_url === selectedPhoto &&
            credit?.license === 'https://creativecommons.org/licenses/by-sa/3.0/' &&
            /^https:\/\/world\.openfoodfacts\.org\/product\/\d{8,14}$/.test(credit.source) && (
              <Text style={styles.credit}>
                {translate("Photo by {0}", [credit.author])} ·{' '}
                <Text accessibilityRole="link" style={styles.creditLink} onPress={() => Linking.openURL(credit.source)}>
                  Open Food Facts
                </Text>{' · '}
                <Text accessibilityRole="link" style={styles.creditLink} onPress={() => Linking.openURL(credit.license)}>
                  CC BY-SA 3.0
                </Text>{' · '}{translate("Resized and compressed")}
              </Text>
          )}
          {images.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
              {images.map((uri, index) => (
                <TouchableOpacity key={`${index}-${uri}`} accessibilityRole="button" accessibilityLabel={translate("Product photo {0}", [index + 1])}
                  aria-pressed={uri === selectedPhoto} onPress={() => setPhotoIndex(index)}
                  style={[styles.photo, uri === selectedPhoto && { borderColor: activeColor }]}>
                  <ProductPhoto uri={uri} reject={reject} style={styles.heroImage} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
          {!isDesktop && (<View style={styles.titlePriceSection}>
            <Text accessibilityRole="header" style={styles.title}>{product.name}</Text>
            {product.brand ? <Text style={styles.brand}>{translate("By")} {product.brand}</Text> : null}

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
            <Text style={styles.taxText}>{translate("(Inclusive of all taxes)")}</Text>
          </View>)}

          <View style={styles.ratingRow}>
            <View style={styles.ratingBox}>
              <Text style={styles.ratingText}>{ratingData?.avg_rating > 0 ? Number(ratingData.avg_rating).toFixed(1) : '—'}</Text>
              <Star size={12} color={activeColor} fill={activeColor} />
              <View style={styles.ratingDivider} />
              <Text style={styles.reviewText}>{reviewCount} {reviewCount === 1 ? translate("review") : translate("reviews")}</Text>
            </View>
            {expiryLabel && (
              <View style={styles.expiryBox}>
                <Info size={12} color={COLORS.textSecondary} />
                <Text style={styles.expiryText}>{translate("Expiry")} <Text style={{fontWeight: 'bold'}}>{expiryLabel}</Text></Text>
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
              <Text accessibilityRole="header" style={[styles.name, styles.nameDesktop]}>{product.name}</Text>
              {product.brand ? <Text style={styles.subtitle}>{product.brand}</Text> : null}
              {hasDiscount && (
                <View style={[styles.specialBadge, { backgroundColor: activeColor }]}>
                  <Text style={styles.specialBadgeText}>{translate("Special Price")}</Text>
                </View>
              )}
              <View style={styles.priceRow}>
                <Text style={styles.price}>{price}</Text>
                {hasDiscount && <Text style={styles.originalPrice}>{originalPrice}</Text>}
                {hasDiscount && <Text style={[styles.discountText, { color: activeColor }]}>{discountPercent}{translate("% OFF")}</Text>}
              </View>
              <Text style={styles.taxText}>{translate("(Inclusive of all taxes)")}</Text>
            </>
          )}

          {/* Variants Selector */}
          {isPriced && !isInquiry && (
            <View style={styles.weightSection}>
              <Text style={styles.weightLabel}>
                {product.item_type === 'weighted' ? translate("Select Weight / Pack:") : product.item_type === 'menu' ? translate("Select Portion:") : translate("Select Size:")}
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
                      accessibilityRole="button"
                      accessibilityLabel={translate("Select {0}", [pack.label])}
                      aria-pressed={isSelected}
                      onPress={() => setSelectedPackIndex(index)}
                    >
                      <Text style={isSelected ? [styles.weightChipText, { color: activeColor }] : styles.weightChipTextInactive}>
                        {pack.label}
                      </Text>
                      <Text style={styles.weightChipSub}>₹{Number(pack.price).toLocaleString('en-IN')}</Text>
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
                <Text style={styles.guaranteeTitle}>{product.storeName ? translate("From {0}", [product.storeName]) : translate("Local partner store")}</Text>
                <Text style={styles.guaranteeDesc}>{translate("Delivered from local partner store.")}</Text>
              </View>
            </View>
          ) : (
            <View style={styles.guaranteeBox}>
              <Package size={20} color={activeColor} style={{ marginTop: 2 }} />
              <View style={styles.guaranteeTextCol}>
                <Text style={styles.guaranteeTitle}>{translate("Owner Stock Guarantee")}</Text>
                <Text style={styles.guaranteeDesc}>{translate("Verified quality directly from our trusted inventory.")}</Text>
              </View>
            </View>
          )}

          {switchingPaths && (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: SPACING.md }}>
              <AlertTriangle size={16} color={COLORS.warning} style={{ marginRight: 6 }} />
              <Text style={styles.warning}>{translate("Adding this will clear your current cart (different store/path)")}</Text>
            </View>
          )}
        </View>

        {/* Product Highlights Accordion */}
        <View style={styles.section}>
          <TouchableOpacity 
            style={styles.accordionHeader} 
            onPress={() => setHighlightsOpen(!highlightsOpen)}
            accessibilityRole="button" accessibilityState={{ expanded: highlightsOpen }}
            activeOpacity={0.7}
          >
            <Text style={styles.accordionTitle}>{translate("Product Highlights")}</Text>
            {highlightsOpen ? <ChevronUp size={20} color={COLORS.textSecondary} /> : <ChevronDown size={20} color={COLORS.textSecondary} />}
          </TouchableOpacity>
          
          {highlightsOpen && (
            <View style={styles.accordionContent}>
              <View style={styles.highlightsGrid}>
                <View style={styles.highlightItem}>
                  <Text style={styles.highlightLabel}>{translate("Form Factor")}</Text>
                  <Text style={styles.highlightValue}>{product.unit || translate("Pack")}</Text>
                </View>
              </View>
              
              {product.description ? (
                <View style={styles.descBox}>
                  <Text style={styles.highlightLabel}>{translate("Description")}</Text>
                  <Text style={styles.descText}>{product.description}</Text>
                </View>
              ) : null}
            </View>
          )}
        </View>

        {/* Delivery Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{translate("Delivery details")}</Text>
          <View style={styles.deliveryCard}>
            <View style={styles.deliveryCardBody}>
              <Truck size={20} color={activeColor} style={{ marginTop: 2 }} />
              <View>
                <Text style={styles.deliveryETA}>{translate("Delivery details at checkout")}</Text>
                <Text style={styles.deliverySubtext}>{translate("Add items to cart to see delivery estimate")}</Text>
              </View>
            </View>
          </View>
      </View>
    </View>
        </View>

        {/* Reviews Section - Full Width Below Product */}
        <View style={[styles.section, isDesktop && styles.fullWidthSection]}>
          <Text style={styles.sectionTitle}>{translate("Customer Reviews")}</Text>
          {reviewsLoading ? (
            <SkeletonRegion label={translate("Loading product reviews")}>
              <View style={styles.reviewCard}>
                <View style={styles.reviewCardHeader}>
                  <SkeletonLine width="40%" />
                  <SkeletonBlock width={40} height={24} />
                </View>
                <SkeletonLine width="83%" />
                <SkeletonLine width="28%" height={8} />
              </View>
            </SkeletonRegion>
          ) : reviewsFailed ? (
            <Text style={styles.reviewsEmpty}>{translate("Reviews are unavailable right now.")}</Text>
          ) : reviews.length === 0 ? (
            <Text style={styles.reviewsEmpty}>{translate("No reviews yet")}</Text>
          ) : (
            <View style={styles.reviewsList}>
              {reviews.map((r) => {
                const reviewDate = new Date(r.created_at);
                const dateLabel = reviewDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
                return (
                  <View key={r.id} style={styles.reviewCard}>
                    <View style={styles.reviewCardHeader}>
                      <Text style={styles.reviewerName}>{r.customer?.name || translate("Anonymous")}</Text>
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
        {(similarLoading || similarProducts.length > 0) && (
          <View style={[styles.section, isDesktop && styles.fullWidthSection]}>
            <View style={styles.similarHeader}>
              <Text style={styles.sectionTitle}>{translate("Similar Products")}</Text>
            </View>
            {similarLoading && (
              <SkeletonRegion label={translate("Loading similar products")}>
                <View style={styles.productGridWrapper}>
                  <SkeletonRows count={gridCols} renderRow={() => (
                    <View style={{ width: `${100 / gridCols}%`, padding: SPACING.sm }}>
                      <ProductCardSkeleton roomy={isDesktop || isTablet} />
                    </View>
                  )} />
                </View>
              </SkeletonRegion>
            )}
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
                serviceId: product.category_id,
              })
            }
            activeOpacity={0.7}
          >
            <Wrench size={20} color={COLORS.white} />
            <Text style={styles.addButtonText}>{translate("Book Service")}</Text>
          </TouchableOpacity>
        ) : product.item_type === 'vehicle_inquiry' ? (
          <TouchableOpacity
            style={[styles.addButton, isDesktop && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', width: 340 }, { backgroundColor: activeColor }]}
            onPress={() =>
              navigation.navigate('ServiceRequest', {
                serviceId: product.category_id,
              })
            }
            activeOpacity={0.7}
          >
            <Car size={20} color={COLORS.white} />
            <Text style={styles.addButtonText}>{translate("Check On-Road Price")}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.addButton, isDesktop && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', width: 340 },
              { backgroundColor: canAdd ? activeColor : COLORS.textMuted }]}
            accessibilityRole="button" disabled={!canAdd || adding} onPress={handleAddToCart} activeOpacity={0.7}>
            <Package size={20} color={COLORS.white} />
            <Text style={styles.addButtonText}>{adding ? translate("Adding…") : canAdd ? translate("Add to Cart") : product.available ? translate("Unavailable") : translate("Out of stock")}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

function ProductDetailSkeleton({ isDesktop, pagePadding, preview }) {
  useCustomerLanguage();
  const photoCount = productPhotoUrls(preview?.images).length;
  const renderTitlePrice = () => (
    <View style={!isDesktop ? styles.titlePriceSection : undefined}>
      <SkeletonLine width="80%" height={isDesktop ? 28 : 16} lineHeight={isDesktop ? 46 : 32}
        style={{ marginBottom: isDesktop ? 8 : 4 }} />
      {(!preview || preview.brand) && <SkeletonLine width="34%" height={9} style={{ marginBottom: isDesktop ? 12 : 0 }} />}
      <View style={styles.priceRow}>
        <SkeletonLine width={85} height={20} lineHeight={34} />
        {Number(preview?.mrp) > Number(preview?.price) && <SkeletonLine width={45} height={9} />}
      </View>
      <SkeletonLine width={120} height={8} />
    </View>
  );

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={[{ paddingBottom: 100 }, isDesktop && styles.desktopScrollContainer]}>
        <SkeletonRegion label={translate("Loading product details")} style={{ width: '100%', maxWidth: isDesktop ? 1344 : undefined }}>
          <View style={isDesktop ? styles.desktopRow : undefined}>
            <View style={isDesktop ? styles.desktopColLeft : undefined}>
              <View style={styles.heroSection}>
                <SkeletonBlock style={styles.imageContainer} />
                <View style={styles.actionTopRight}><SkeletonBlock width={40} height={40} radius={20} /></View>
                {photoCount > 1 && (
                  <View style={[styles.photos, { flexDirection: 'row', overflow: 'hidden' }]}>
                    <SkeletonRows count={Math.min(photoCount, 5)} renderRow={() => <SkeletonBlock style={styles.photo} />} />
                  </View>
                )}
                {!isDesktop && renderTitlePrice()}
                <View style={styles.ratingRow}><SkeletonBlock width={110} height={28} radius={RADIUS.md} /></View>
              </View>
            </View>
            <View style={isDesktop ? styles.desktopColRight : undefined}>
              <View style={styles.section}>
                {isDesktop && renderTitlePrice()}
                <View style={styles.weightSection}>
                  <SkeletonLine width={125} style={{ marginBottom: SPACING.md }} />
                  <View style={[styles.weightScroll, { flexDirection: 'row' }]}>
                    <SkeletonBlock width={80} height={56} radius={RADIUS.lg} />
                  </View>
                </View>
                <View style={styles.guaranteeBox}>
                  <SkeletonBlock width={20} height={20} radius={7} />
                  <View style={styles.guaranteeTextCol}>
                    <SkeletonLine width="55%" />
                    <SkeletonLine width="82%" height={8} />
                  </View>
                </View>
              </View>
              <View style={styles.section}>
                <View style={styles.accordionHeader}>
                  <SkeletonLine width={135} height={12} />
                  <SkeletonBlock width={20} height={20} radius={7} />
                </View>
              </View>
              <View style={styles.section}>
                <SkeletonLine width={110} height={12} style={{ marginBottom: SPACING.md }} />
                <View style={styles.deliveryCard}>
                  <View style={styles.deliveryCardBody}>
                    <SkeletonBlock width={20} height={20} radius={7} />
                    <View style={{ flex: 1 }}>
                      <SkeletonLine width="53%" />
                      <SkeletonLine width="75%" height={8} />
                    </View>
                  </View>
                </View>
              </View>
            </View>
          </View>
        </SkeletonRegion>
      </ScrollView>
      <SkeletonRegion label={translate("Loading product price and actions")}
        style={[styles.bottomBar, isDesktop && { paddingHorizontal: pagePadding }]} contentStyle={{ width: '100%' }}>
        <View style={{
          flexDirection: 'row', alignItems: 'center', width: '100%',
          ...(isDesktop ? { justifyContent: 'flex-end', gap: 24 } : {}),
        }}>
          <View style={isDesktop ? { minWidth: 140 } : styles.bottomPriceCol}>
            <SkeletonLine width={68} height={16} lineHeight={24} />
          </View>
          <SkeletonBlock style={isDesktop ? { width: 340 } : { flex: 2 }} height={48} radius={RADIUS.lg} />
        </View>
      </SkeletonRegion>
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
  textOnlyHeader: { minHeight: 86 },
  credit: { fontSize: 12, lineHeight: 18, color: COLORS.textSecondary, marginTop: SPACING.sm },
  creditLink: { color: COLORS.brandDark, textDecorationLine: 'underline' },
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
  photos: { gap: 8, paddingTop: 12, paddingHorizontal: 4 },
  photo: { width: 52, height: 52, borderWidth: 2, borderColor: COLORS.borderLight, borderRadius: 10, overflow: 'hidden' },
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
