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
  const activeVariants = isOwnerStock ? (product.variants || []).filter(v => v.is_active !== false) : [];
  const hasVariants = activeVariants.length > 0;
  const defaultVariant = hasVariants ? (activeVariants.find(v => v.is_default) || activeVariants[0]) : null;

  const validPrice = hasVariants ? (defaultVariant.price != null && !isNaN(parseFloat(defaultVariant.price))) : (product.price != null && !isNaN(parseFloat(product.price)));
  const currentPriceNum = hasVariants ? parseFloat(defaultVariant.price) : (validPrice ? parseFloat(product.price) : 0);
  
  const mrpNum = hasVariants ? (defaultVariant.mrp ? parseFloat(defaultVariant.mrp) : null) : (product.mrp ? parseFloat(product.mrp) : null);
  const hasDiscount = Boolean(validPrice && mrpNum && mrpNum > currentPriceNum);
  const discountPercent = hasDiscount ? Math.round(((mrpNum - currentPriceNum) / mrpNum) * 100) : 0;
  const originalPrice = hasDiscount ? `₹${Math.round(mrpNum).toLocaleString('en-IN')}` : null;
  
  const hasMultipleVariants = hasVariants && activeVariants.length > 1;
  const minPrice = hasMultipleVariants ? Math.min(...activeVariants.map(v => v.price)) : null;

  let price = 'Price unavailable';
  if (isService) {
    price = validPrice && currentPriceNum > 0 ? `From ₹${currentPriceNum.toLocaleString('en-IN')}` : 'Consultation';
  } else if (isVehicle) {
    price = validPrice && currentPriceNum > 0 ? `From ₹${currentPriceNum.toLocaleString('en-IN')}` : 'Price on request';
  } else if (isWeighted) {
    const effPrice = product.min_price || currentPriceNum;
    price = effPrice > 0 ? `From ₹${effPrice.toLocaleString('en-IN')} / ${product.unit || 'kg'}` : 'Price unavailable';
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
        <CardInner style={[styles.card, !isWeb ? animatedStyle : undefined, isUnavailable && { opacity: 0.55 }]}>
          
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

          <View style={styles.imageContainer}>
            <ImageWithFallback
              uri={imageUri}
              style={styles.image}
              contentFit="contain"
            />
          </View>
          
          <View style={styles.info}>
            {product.brand ? <Text style={styles.brand}>{product.brand}</Text> : null}
            <Text style={[styles.name, roomy && styles.nameRoomy]} numberOfLines={2}>{product.name}</Text>
            {(hasVariants ? defaultVariant?.label : product.unit) ? (
              <Text style={styles.unitText} numberOfLines={1}>
                {hasVariants ? defaultVariant?.label : product.unit}
              </Text>
            ) : null}
            
            <View style={styles.priceRow}>
              <Text style={[styles.currentPrice, roomy && styles.currentPriceRoomy, !validPrice && { fontSize: 12, color: COLORS.textMuted }]}>{price}</Text>
              {hasDiscount && <Text style={styles.originalPrice}>{originalPrice}</Text>}
              {hasDiscount && (
                <View style={[styles.discountBadge, { backgroundColor: accent + '18' }]}>
                  <Text style={[styles.discountText, { color: accent }]}>{discountPercent}% OFF</Text>
                </View>
              )}
            </View>
          </View>

          {/* Action / Add Button */}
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
            ) : isWeighted ? (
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
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    overflow: 'hidden',
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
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
    fontSize: 11,
    color: COLORS.textMuted,
    marginBottom: 2,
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
    width: '100%',
    aspectRatio: 1,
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
  info: {
    padding: SPACING.sm,
    flex: 1,
  },
  brand: {
    ...FONTS.bold,
    fontSize: 9,
    color: COLORS.textMuted,
    marginBottom: 4,
  },
  name: {
    ...FONTS.medium,
    fontSize: 13,
    lineHeight: 17,
    minHeight: 34,
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: 6,
    rowGap: 2,
    marginBottom: 6,
  },
  discountBadge: {
    backgroundColor: COLORS.brandLight + '20',
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 4,
  },
  discountText: {
    ...FONTS.bold,
    fontSize: 10,
    color: COLORS.brand,
  },
  originalPrice: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.textMuted,
    textDecorationLine: 'line-through',
  },
  currentPrice: {
    ...FONTS.bold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  currentPriceRoomy: { fontSize: 20, lineHeight: 26, fontFamily: 'PlusJakartaSans_800ExtraBold' },
  nameRoomy: { fontSize: 14, lineHeight: 20, minHeight: 40 },
  tagsRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  dealBadge: {
    backgroundColor: COLORS.danger + '10',
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 4,
  },
  dealText: {
    ...FONTS.bold,
    fontSize: 9,
    color: COLORS.danger,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginBottom: 6,
  },
  reviewCount: {
    ...FONTS.medium,
    fontSize: 9,
    color: COLORS.textSecondary,
    marginLeft: 2,
  },
  deliveryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 'auto',
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  deliveryText: {
    ...FONTS.medium,
    fontSize: 9,
    color: COLORS.textSecondary,
  },
  addBtn: {
    flexDirection: 'row',
    gap: 6,
    marginHorizontal: SPACING.sm,
    marginBottom: SPACING.sm,
    height: 38,
    borderRadius: 12,
    borderWidth: 1.5,
    backgroundColor: COLORS.white,
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  addBtnText: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 14, lineHeight: 18 },
  serviceBtn: {
    marginHorizontal: SPACING.sm,
    marginBottom: SPACING.sm,
    height: 38,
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
