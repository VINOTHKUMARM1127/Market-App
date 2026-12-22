import React from 'react';
import { View, Text, Pressable, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import Animated, { FadeInUp, useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import ImageWithFallback from './ImageWithFallback';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';
import { Heart, Plus } from 'lucide-react-native';
import { useDispatch, useSelector } from 'react-redux';
import { addToCartWithSync, clearCartWithSync, selectCartGroupId, selectCartGroupName, selectCartStoreId, selectCartStoreName } from '../store/slices/cartSlice';
import { selectSections, selectGroups } from '../store/slices/themeSlice';
import { showAlert } from '../lib/alert';
import { thumbnailUrl } from '../lib/imageUtils';
import useRequireAuth from '../hooks/useRequireAuth';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { productCardLayout } from './productCardLayout';

const ProductCard = ({ product, onPress, themeColor, index = 0, isWishlisted = false, onToggleWishlist, skipEntrance = false, unavailableLabel }) => {
  const isUnavailable = Boolean(unavailableLabel);
  const { isDesktop, isTablet } = useResponsiveLayout();
  const roomy = isDesktop || isTablet;
  const accent = themeColor || COLORS.brand;
  const handlePress = React.useCallback(() => {
    if (isUnavailable) return;
    if (onPress) onPress(product);
  }, [onPress, product, isUnavailable]);
  const rawUri = product.images?.[0] || null;
  const imageUri = thumbnailUrl(rawUri, 300, 80);
  const dispatch = useDispatch();
  const requireAuth = useRequireAuth();
  const { profile } = useSelector((state) => state.auth);
  const sections = useSelector(selectSections);
  const groups = useSelector(selectGroups);
  const cartGroupId = useSelector(selectCartGroupId);
  const cartGroupName = useSelector(selectCartGroupName);
  const cartItemsCount = useSelector((state) => state.cart.items.length);
  const cartStoreId = useSelector(selectCartStoreId);
  const cartStoreName = useSelector(selectCartStoreName);

  const itemSection = sections.find((s) => s.id === product.section_id);
  const itemGroup = groups.find((g) => g.id === itemSection?.group_id);
  
  const itemType = product.item_type || 'physical';
  const isService = itemType === 'service';
  const isVehicle = itemType === 'vehicle_inquiry';
  const isWeighted = itemType === 'weighted';

  const isOwnerStock = !product.store_id; // Owner stock (Path A) doesn't have a specific partner store_id
  const activeVariants = isOwnerStock || product.variant_pricing ? (product.variants || []).filter(v => v.is_active !== false) : [];
  const hasVariants = activeVariants.length > 0;
  const defaultVariant = hasVariants ? (activeVariants.find(v => v.is_default) || activeVariants[0]) : null;

  const inStock = product.is_available !== false && (isOwnerStock || product.stock_quantity !== 0);
  const validPrice = inStock && (hasVariants ? (defaultVariant.price != null && !isNaN(parseFloat(defaultVariant.price))) : (product.price != null && !isNaN(parseFloat(product.price))));
  const currentPriceNum = hasVariants ? parseFloat(defaultVariant.price) : (validPrice ? parseFloat(product.price) : 0);
  
  const mrpNum = hasVariants ? (defaultVariant.mrp ? parseFloat(defaultVariant.mrp) : null) : (product.mrp ? parseFloat(product.mrp) : null);
  const hasDiscount = Boolean(validPrice && mrpNum && mrpNum > currentPriceNum);
  const discountPercent = hasDiscount ? Math.round(((mrpNum - currentPriceNum) / mrpNum) * 100) : 0;
  const originalPrice = hasDiscount ? `₹${Math.round(mrpNum).toLocaleString('en-IN')}` : null;
  
  const hasMultipleVariants = hasVariants && activeVariants.length > 1;
  const minPrice = hasMultipleVariants ? Math.min(...activeVariants.map(v => v.price)) : null;

  let price = inStock ? 'Price unavailable' : 'Out of stock';
  if (isService) {
    price = validPrice && currentPriceNum > 0 ? `From ₹${currentPriceNum.toLocaleString('en-IN')}` : 'Consultation';
  } else if (isVehicle) {
    price = validPrice && currentPriceNum > 0 ? `From ₹${currentPriceNum.toLocaleString('en-IN')}` : 'Price on request';
  } else if (isWeighted) {
    const effPrice = product.min_price || currentPriceNum;
    price = effPrice > 0 ? `From ₹${effPrice.toLocaleString('en-IN')}` : 'Price unavailable';
  } else if (hasMultipleVariants) {
    price = `From ₹${minPrice.toLocaleString('en-IN')}`;
  } else if (validPrice) {
    price = `₹${currentPriceNum.toLocaleString('en-IN')}`;
  }
  
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }]
  }));

  const isWeb = Platform.OS === 'web';
  const CardWrapper = isWeb ? View : Animated.View;
  const CardInner = isWeb ? View : Animated.View;

  return (
    <CardWrapper style={styles.cardWrapper} {...(!skipEntrance && !isWeb ? { entering: FadeInUp.delay(Math.min(index, 6) * 60) } : {})}>
      <Pressable
        onPress={handlePress}
        onPressIn={() => { if (!isWeb) scale.value = withSpring(0.96) }}
        onPressOut={() => { if (!isWeb) scale.value = withSpring(1) }}
        style={{ flex: 1 }}
        accessibilityLabel={`View details for ${product.name}`}
      >
        <CardInner style={[productCardLayout.card, styles.card, !isWeb ? animatedStyle : undefined, isUnavailable && { opacity: 0.55 }]}>
          
          {/* Top Badges & Actions */}
          {hasDiscount && discountPercent > 0 ? (
            <View style={styles.dealRibbonBadge}>
              <Text style={styles.dealRibbonText}>{discountPercent}% OFF</Text>
            </View>
          ) : Boolean(product.is_bestseller) ? (
            <View style={styles.bestsellerBadge}>
              <Text style={styles.bestsellerText}>BESTSELLER</Text>
            </View>
          ) : null}
          
          <TouchableOpacity 
            style={styles.favoriteBtn} 
            onPress={() => onToggleWishlist && onToggleWishlist(product.id)}
            accessibilityLabel={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
          >
            <Heart size={16} color={isWishlisted ? COLORS.danger : COLORS.textSecondary} fill={isWishlisted ? COLORS.danger : 'transparent'} />
          </TouchableOpacity>

          {isUnavailable && (
            <View style={styles.unavailableBadge}>
              <Text style={styles.unavailableBadgeText}>{unavailableLabel}</Text>
            </View>
          )}

          <View style={[productCardLayout.image, styles.imageContainer]}>
            <ImageWithFallback
              uri={imageUri}
              style={styles.image}
              contentFit="contain"
            />
          </View>
          
          <View style={productCardLayout.info}>
            <Text style={[styles.brand, productCardLayout.brand]} numberOfLines={1}>
              {product.brand || '\u00a0'}
            </Text>
            <Text style={[styles.name, productCardLayout.name, roomy && productCardLayout.nameRoomy]} numberOfLines={2}>
              {product.name}
            </Text>
            <Text style={[styles.unitText, productCardLayout.unit]} numberOfLines={1}>
              {(hasVariants ? defaultVariant.label : product.unit) || (isWeighted ? product.unit || 'kg' : '\u00a0')}
            </Text>
            <Text
              style={[styles.currentPrice, productCardLayout.price, roomy && productCardLayout.priceRoomy, !validPrice && styles.mutedPrice]}
              accessibilityLabel={price}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {price}
            </Text>
            <Text style={[styles.originalPrice, productCardLayout.originalPrice]} numberOfLines={1}>
              {originalPrice || '\u00a0'}
            </Text>
          </View>

          <View style={productCardLayout.actionSlot}>
            {!isUnavailable && (
              isService || isVehicle ? (
                <TouchableOpacity
                  style={[
                    styles.serviceBtn,
                    themeColor ? { backgroundColor: themeColor } : { backgroundColor: COLORS.brand }
                  ]}
                  onPress={handlePress}
                  accessibilityLabel={`${isService ? 'Book service' : 'Inquire for'} ${product.name}`}
                >
                  <Text style={styles.serviceBtnText}>{isService ? 'Book' : 'Inquire'}</Text>
                </TouchableOpacity>
              ) : isWeighted || hasMultipleVariants ? (
                <TouchableOpacity
                  style={[
                    styles.addBtn,
                    { borderColor: accent },
                    !validPrice && { borderColor: COLORS.border, backgroundColor: COLORS.surfaceLight }
                  ]}
                  disabled={!validPrice}
                  accessibilityLabel={`Select pack size for ${product.name}`}
                  onPress={handlePress}
                >
                  <Plus size={16} color={validPrice ? accent : COLORS.textMuted} strokeWidth={2.4} />
                  <Text style={[styles.addBtnText, { color: validPrice ? accent : COLORS.textMuted }]}>Add</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[
                    styles.addBtn,
                    { borderColor: accent },
                    !validPrice && { borderColor: COLORS.border, backgroundColor: COLORS.surfaceLight }
                  ]}
                  disabled={!validPrice}
                  accessibilityLabel={`Add ${product.name} to cart`}
                  onPress={() => {
                    if (!validPrice || isService || isVehicle) return;

                    const doAdd = () => {
                      const cartItem = {
                        productId: product.id,
                        productName: product.name,
                        unitPrice: currentPriceNum,
                        images: product.images,
                        storeId: product.store_id || null,
                        storeName: product.store?.name || null,
                        sectionId: product.section_id || null,
                        groupId: itemGroup?.id || null,
                        groupName: itemGroup?.name || null,
                        variantId: hasVariants ? defaultVariant.id : null,
                        unit: hasVariants ? defaultVariant.label : product.unit,
                        itemType,
                      };
                      requireAuth('Sign in to add products to your cart.', { type: 'cart', item: cartItem }, () => {
                        dispatch(
                          addToCartWithSync({
                            userId: profile?.id,
                            item: cartItem,
                          })
                        );
                      });
                    };

                    if (cartItemsCount > 0 && cartGroupId && itemGroup?.id && cartGroupId !== itemGroup.id) {
                      showAlert(
                        'Replace Cart Items?',
                        `Your cart already contains items from ${cartGroupName || 'another category group'}. Clear your cart to add items from ${itemGroup.name}?`,
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Clear & Add',
                            style: 'destructive',
                            onPress: () => {
                              dispatch(clearCartWithSync(profile?.id)).then(() => {
                                doAdd();
                              });
                            },
                          },
                        ]
                      );
                      return;
                    }

                    if (cartItemsCount > 0 && (cartStoreId || null) !== (product.store_id || null)) {
                      showAlert(
                        'Replace Cart Items?',
                        `Your cart already contains items from ${cartStoreName || 'another store'}. Clear your cart to add items from this store?`,
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Clear & Add',
                            style: 'destructive',
                            onPress: () => {
                              dispatch(clearCartWithSync(profile?.id)).then(() => {
                                doAdd();
                              });
                            },
                          },
                        ]
                      );
                      return;
                    }

                    doAdd();
                  }}
                >
                  <Plus size={16} color={validPrice ? accent : COLORS.textMuted} strokeWidth={2.4} />
                  <Text style={[styles.addBtnText, { color: validPrice ? accent : COLORS.textMuted }]}>Add</Text>
                </TouchableOpacity>
              )
            )}
          </View>
        </CardInner>
      </Pressable>
    </CardWrapper>
  );
};

export default React.memo(ProductCard);

const styles = StyleSheet.create({
  cardWrapper: {
    flex: 1,
  },
  card: {
    flex: 1,
    elevation: 2,
    ...Platform.select({
      web: {
        boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.05)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 4,
      }
    }),
  },
  dealRibbonBadge: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: '#E03E2D',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderBottomRightRadius: 10,
    zIndex: 10,
  },
  dealRibbonText: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 9,
    color: COLORS.white,
    letterSpacing: 0.2,
  },
  unitText: {
    ...FONTS.medium,
    color: COLORS.textMuted,
  },
  bestsellerBadge: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: COLORS.warning,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderBottomRightRadius: RADIUS.lg,
    zIndex: 10,
  },
  bestsellerText: {
    ...FONTS.bold,
    fontSize: 8,
    color: COLORS.white,
  },
  favoriteBtn: {
    position: 'absolute',
    top: SPACING.sm,
    right: SPACING.sm,
    backgroundColor: 'rgba(255,255,255,0.8)',
    borderRadius: 16,
    padding: 6,
    zIndex: 10,
  },
  unavailableBadge: {
    position: 'absolute',
    top: '40%',
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingVertical: 6,
    paddingHorizontal: 8,
    zIndex: 10,
  },
  unavailableBadgeText: {
    ...FONTS.semibold,
    fontSize: 10,
    color: COLORS.white,
    textAlign: 'center',
  },
  imageContainer: {
    backgroundColor: COLORS.white,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
    resizeMode: 'contain',
  },
  brand: { ...FONTS.bold, color: COLORS.textMuted },
  name: { ...FONTS.medium, color: COLORS.textPrimary },
  currentPrice: { ...FONTS.bold, color: COLORS.textPrimary },
  mutedPrice: { fontSize: 12, color: COLORS.textMuted },
  originalPrice: { ...FONTS.medium, color: COLORS.textMuted, textDecorationLine: 'line-through' },
  addBtn: {
    flexDirection: 'row',
    gap: 6,
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: 12,
    borderWidth: 1.5,
    backgroundColor: COLORS.white,
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  addBtnText: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, lineHeight: 18 },
  serviceBtn: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  serviceBtnText: {
    ...FONTS.bold,
    fontSize: 14,
    color: COLORS.white,
  },
});
