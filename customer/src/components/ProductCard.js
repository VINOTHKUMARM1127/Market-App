import React from 'react';
import { View, Text, Pressable, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import Animated, { FadeInUp, useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import ImageWithFallback from './ImageWithFallback';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';
import { Heart, Plus, Star, Truck } from 'lucide-react-native';
import { useDispatch, useSelector } from 'react-redux';
import { addToCartWithSync } from '../store/slices/cartSlice';
import { thumbnailUrl } from '../lib/imageUtils';

const ProductCard = ({ product, onPress, themeColor, index = 0, isWishlisted = false, onToggleWishlist, skipEntrance = false, unavailableLabel }) => {
  const isUnavailable = Boolean(unavailableLabel);
  const handlePress = React.useCallback(() => {
    if (isUnavailable) return;
    if (onPress) onPress(product);
  }, [onPress, product, isUnavailable]);
  const rawUri = product.images?.[0] || null;
  const imageUri = thumbnailUrl(rawUri, 300, 80);
  const dispatch = useDispatch();
  const { profile } = useSelector((state) => state.auth);
  
  const isOwnerStock = !product.store_id; // Owner stock (Path A) doesn't have a specific partner store_id
  const activeVariants = isOwnerStock ? (product.variants || []).filter(v => v.is_active) : [];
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
  const price = hasMultipleVariants ? `From ₹${minPrice.toLocaleString('en-IN')}` : (validPrice ? `₹${currentPriceNum.toLocaleString('en-IN')}` : 'Price unavailable');
  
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
          {index % 3 === 0 && (
            <View style={styles.bestsellerBadge}>
              <Text style={styles.bestsellerText}>BESTSELLER</Text>
            </View>
          )}
          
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
            <Text style={styles.brand}>GENERIC</Text>
            <Text style={styles.name} numberOfLines={2}>{product.name}</Text>
            
            <View style={styles.priceRow}>
              {hasDiscount && (
                <View style={styles.discountBadge}>
                  <Text style={styles.discountText}>↓{discountPercent}%</Text>
                </View>
              )}
              {hasDiscount && <Text style={styles.originalPrice}>{originalPrice}</Text>}
              <Text style={[styles.currentPrice, !validPrice && { fontSize: 12, color: COLORS.textMuted }]}>{price}</Text>
            </View>
            
            <View style={styles.tagsRow}>
              <View style={styles.dealBadge}>
                <Text style={styles.dealText}>Value 365</Text>
              </View>
            </View>
            

            
            <View style={styles.deliveryRow}>
              <Truck size={10} color={COLORS.textSecondary} />
              <Text style={styles.deliveryText}>Delivery tomorrow</Text>
            </View>
          </View>

          {/* Add Button */}
          {!isUnavailable && (
            <TouchableOpacity 
              style={[
                styles.addBtn, 
                themeColor ? { backgroundColor: themeColor } : {},
                !validPrice && { backgroundColor: COLORS.border }
              ]}
              disabled={!validPrice}
              accessibilityLabel={`Add ${product.name} to cart`}
              onPress={() => {
                if (!validPrice) return;
                dispatch(addToCartWithSync({
                  userId: profile?.id,
                  item: {
                    productId: product.id,
                    productName: product.name,
                    unitPrice: currentPriceNum,
                    images: product.images,
                    storeId: product.store_id || null,
                    sectionId: product.section_id || null,
                    variantId: hasVariants ? defaultVariant.id : null,
                    unit: hasVariants ? defaultVariant.label : product.unit,
                  }
                }));
              }}
            >
              <Plus size={16} color={COLORS.white} />
            </TouchableOpacity>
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
    borderRadius: RADIUS.lg,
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
    fontSize: 12,
    lineHeight: 16,
    minHeight: 32,
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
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
    fontSize: 9,
    color: COLORS.brand,
  },
  originalPrice: {
    ...FONTS.medium,
    fontSize: 10,
    color: COLORS.textMuted,
    textDecorationLine: 'line-through',
  },
  currentPrice: {
    ...FONTS.bold,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginLeft: 'auto',
  },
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
    position: 'absolute',
    bottom: SPACING.sm,
    right: SPACING.sm,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.brand,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 2,
    ...Platform.select({
      web: {
        boxShadow: '0px 2px 2px rgba(0, 0, 0, 0.1)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 2,
      }
    }),
  },
});
