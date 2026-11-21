import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import { COLORS, SPACING, RADIUS } from '../constants/theme';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { productCardLayout } from './productCardLayout';

function useSkeletonPulse() {
  const opacity = useSharedValue(1);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) return;
    opacity.value = withRepeat(withTiming(0.65, { duration: 900 }), -1, true);
    return () => cancelAnimation(opacity);
  }, [opacity, reduceMotion]);

  return useAnimatedStyle(() => ({ opacity: opacity.value }));
}

function ShimmerBlock({ style }) {
  return <View style={[styles.placeholder, style]} />;
}

function SkeletonCard({ width, roomy }) {
  return (
    <View style={[productCardLayout.card, { width }]}>
      <ShimmerBlock style={[productCardLayout.image, styles.squareImage]} />
      <View style={productCardLayout.info}>
        <View style={[styles.lineSlot, { height: productCardLayout.brand.lineHeight }]}>
          <ShimmerBlock style={{ width: '38%', height: 7 }} />
        </View>
        <View style={[styles.nameSlot, { height: roomy ? productCardLayout.nameRoomy.minHeight : productCardLayout.name.minHeight }]}>
          <ShimmerBlock style={{ width: '85%', height: 10 }} />
          <ShimmerBlock style={{ width: '58%', height: 10 }} />
        </View>
        <View style={[styles.lineSlot, { height: productCardLayout.unit.lineHeight }]}>
          <ShimmerBlock style={{ width: '29%', height: 8 }} />
        </View>
        <View style={[styles.lineSlot, { height: roomy ? productCardLayout.priceRoomy.lineHeight : productCardLayout.price.lineHeight }]}>
          <ShimmerBlock style={{ width: '47%', height: 12 }} />
        </View>
        <View style={[styles.lineSlot, { height: productCardLayout.originalPrice.lineHeight }]}>
          <ShimmerBlock style={{ width: '25%', height: 8 }} />
        </View>
      </View>
      <ShimmerBlock style={[productCardLayout.actionSlot, styles.action]} />
    </View>
  );
}

export function ProductRailSkeleton({ count = 4, cardWidth }) {
  const pulse = useSkeletonPulse();
  const { isDesktop, isTablet, cardGap, pagePadding } = useResponsiveLayout();
  const roomy = isDesktop || isTablet;

  return (
    <Animated.View
      style={[styles.rail, { gap: cardGap, paddingHorizontal: pagePadding }, pulse]}
      accessibilityRole="progressbar"
      accessibilityLabel="Loading products"
    >
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} width={cardWidth} roomy={roomy} />
      ))}
    </Animated.View>
  );
}

export function CategoryRailSkeleton({ count = 5, variant = 'square' }) {
  const pulse = useSkeletonPulse();
  const { pagePadding, cardGap } = useResponsiveLayout();

  return (
    <Animated.View style={[styles.categoryRail, { paddingHorizontal: pagePadding }, pulse]}>
      <View style={styles.titleRow}>
        <ShimmerBlock style={{ width: 100, height: 16 }} />
        <ShimmerBlock style={{ width: 50, height: 12 }} />
      </View>
      <View style={[styles.rail, { gap: cardGap }]}>
        {Array.from({ length: count }, (_, i) => (
          <View key={i} style={styles.categoryItem}>
            <ShimmerBlock style={variant === 'round' ? styles.roundCategoryIcon : styles.categoryIcon} />
            <ShimmerBlock style={{ width: 40, height: 8 }} />
          </View>
        ))}
      </View>
    </Animated.View>
  );
}

export function BannerSkeleton() {
  const pulse = useSkeletonPulse();
  const { pagePadding } = useResponsiveLayout();
  return (
    <Animated.View style={[{ paddingHorizontal: pagePadding }, pulse]}>
      <ShimmerBlock style={{ height: 192, borderRadius: RADIUS.lg }} />
    </Animated.View>
  );
}

export default function ProductGridSkeleton({ count, cardWidth, horizontalPadding }) {
  const pulse = useSkeletonPulse();
  const { numColumns, productGridCardWidth, pagePadding, cardGap, isDesktop, isTablet } = useResponsiveLayout();
  const cardCount = count ?? numColumns * 2;

  return (
    <Animated.View
      style={[styles.grid, { paddingHorizontal: horizontalPadding ?? pagePadding, gap: cardGap }, pulse]}
      accessibilityRole="progressbar"
      accessibilityLabel="Loading products"
    >
      {Array.from({ length: cardCount }, (_, i) => (
        <SkeletonCard key={i} width={cardWidth ?? productGridCardWidth} roomy={isDesktop || isTablet} />
      ))}
    </Animated.View>
  );
}

export function ServiceListSkeleton({ count = 3 }) {
  const pulse = useSkeletonPulse();
  return (
    <Animated.View style={[styles.serviceList, pulse]} accessibilityRole="progressbar" accessibilityLabel="Loading services">
      <ShimmerBlock style={{ width: 160, height: 20, borderRadius: 6 }} />
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={styles.serviceSkelCard}>
          <ShimmerBlock style={{ width: '100%', height: 180, borderTopLeftRadius: RADIUS.xl, borderTopRightRadius: RADIUS.xl }} />
          <View style={{ padding: SPACING.lg, gap: SPACING.sm }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <ShimmerBlock style={{ width: '55%', height: 16, borderRadius: 4 }} />
              <ShimmerBlock style={{ width: 60, height: 20, borderRadius: RADIUS.sm }} />
            </View>
            <ShimmerBlock style={{ width: '70%', height: 12, borderRadius: 4 }} />
            <ShimmerBlock style={{ width: '90%', height: 12, borderRadius: 4 }} />
            <ShimmerBlock style={{ width: '60%', height: 12, borderRadius: 4 }} />
            <ShimmerBlock style={{ width: '100%', height: 44, borderRadius: RADIUS.lg, marginTop: SPACING.sm }} />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    backgroundColor: COLORS.surfaceLighter,
    borderRadius: 4,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingVertical: SPACING.md,
  },
  rail: {
    flexDirection: 'row',
    overflow: 'hidden',
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  categoryRail: {
    marginTop: SPACING.lg,
  },
  categoryItem: {
    alignItems: 'center',
    gap: SPACING.xs,
    width: 82,
  },
  categoryIcon: {
    width: 82,
    height: 56,
    borderRadius: 14,
  },
  roundCategoryIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
  },
  squareImage: {
    borderRadius: 0,
  },
  lineSlot: {
    justifyContent: 'center',
  },
  nameSlot: {
    justifyContent: 'center',
    gap: SPACING.xs,
  },
  action: {
    borderRadius: 12,
  },
  serviceList: {
    paddingHorizontal: SPACING.lg,
    marginTop: SPACING.xl,
    gap: SPACING.lg,
  },
  serviceSkelCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
});
