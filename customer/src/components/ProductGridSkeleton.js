import React from 'react';
import { View } from 'react-native';
import { COLORS, SPACING } from '../constants/theme';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { productCardLayout } from './productCardLayout';
import { SkeletonRegion, SkeletonBlock, SkeletonLine, SkeletonRows } from './Skeleton';

export function ProductCardSkeleton({ width, roomy, wishlist = true, badge = false }) {
  return (
    <View style={[productCardLayout.card, { width }]}>
      <View style={[productCardLayout.image, { justifyContent: 'center', alignItems: 'center', padding: SPACING.md }]}>
        <SkeletonBlock width="100%" style={{ aspectRatio: 1 }} radius={12} />
        {badge && <SkeletonBlock width={54} height={18} style={{ position: 'absolute', left: 8, top: 8 }} />}
        {wishlist && <SkeletonBlock width={28} height={28} radius={16}
          style={{ position: 'absolute', top: SPACING.sm, right: SPACING.sm, backgroundColor: COLORS.surfaceDim }} />}
      </View>
      <View style={productCardLayout.info}>
        <SkeletonLine lineHeight={productCardLayout.brand.lineHeight} width="38%" height={7} />
        <View style={{ height: roomy ? productCardLayout.nameRoomy.minHeight : productCardLayout.name.minHeight }}>
          <SkeletonLine lineHeight={roomy ? productCardLayout.nameRoomy.lineHeight : productCardLayout.name.lineHeight} width="86%" />
          <SkeletonLine lineHeight={roomy ? productCardLayout.nameRoomy.lineHeight : productCardLayout.name.lineHeight} width="58%" />
        </View>
        <SkeletonLine lineHeight={productCardLayout.unit.lineHeight} width="29%" height={8} />
        <SkeletonLine lineHeight={roomy ? productCardLayout.priceRoomy.lineHeight : productCardLayout.price.lineHeight} width="45%" height={12} />
        <SkeletonLine lineHeight={productCardLayout.originalPrice.lineHeight} width="27%" height={8} />
      </View>
      <SkeletonBlock style={productCardLayout.actionSlot} radius={12} />
    </View>
  );
}

export function ProductRailSkeleton({ cardWidth, count, label = 'Loading products', badge, wishlist }) {
  const { isDesktop, isTablet, cardGap, pagePadding, innerWidth } = useResponsiveLayout();
  const visibleCount = count ?? Math.ceil((innerWidth + cardGap) / (cardWidth + cardGap)) + 1;
  return (
    <SkeletonRegion label={label}>
      <View style={{ flexDirection: 'row', overflow: 'hidden', gap: cardGap, paddingHorizontal: pagePadding }}>
        <SkeletonRows count={visibleCount} renderRow={() => (
          <ProductCardSkeleton width={cardWidth} roomy={isDesktop || isTablet} badge={badge} wishlist={wishlist} />
        )} />
      </View>
    </SkeletonRegion>
  );
}

export default function ProductGridSkeleton({
  count, cardWidth, horizontalPadding, topPadding = SPACING.md, bottomPadding = SPACING.md,
  wishlist, label = 'Loading products',
}) {
  const { numColumns, productGridCardWidth, pagePadding, cardGap, isDesktop, isTablet } = useResponsiveLayout();
  return (
    <SkeletonRegion label={label}>
      <View style={{
        flexDirection: 'row', flexWrap: 'wrap', paddingTop: topPadding, paddingBottom: bottomPadding,
        paddingHorizontal: horizontalPadding ?? pagePadding, gap: cardGap,
      }}>
        <SkeletonRows count={count ?? numColumns * 2} renderRow={() => (
          <ProductCardSkeleton width={cardWidth ?? productGridCardWidth} roomy={isDesktop || isTablet} wishlist={wishlist} />
        )} />
      </View>
    </SkeletonRegion>
  );
}
