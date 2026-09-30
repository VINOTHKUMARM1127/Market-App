import React, { useEffect } from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
  interpolate,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, SPACING, RADIUS } from '../constants/theme';

const AnimatedLinearGradient = Animated.createAnimatedComponent(LinearGradient);

const GRID_PADDING = SPACING.lg;
const CARD_GAP = SPACING.sm;
const NUM_COLUMNS = 2;

/**
 * A shimmer block used inside skeleton cards.
 * Animates a gradient sweep to indicate loading.
 */
function ShimmerBlock({ style, shimmerProgress }) {
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = (screenWidth - GRID_PADDING * 2 - CARD_GAP * (NUM_COLUMNS - 1)) / NUM_COLUMNS;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(
          shimmerProgress.value,
          [0, 1],
          [-cardWidth, cardWidth]
        ),
      },
    ],
  }));

  return (
    <View style={[styles.shimmerBlockOuter, style]}>
      <AnimatedLinearGradient
        colors={[
          COLORS.surfaceLighter,
          COLORS.surfaceLight,
          COLORS.surfaceLighter,
        ]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[StyleSheet.absoluteFill, animatedStyle]}
      />
    </View>
  );
}

/**
 * A single skeleton card that mimics the ProductCard layout.
 */
function SkeletonCard({ shimmerProgress }) {
  return (
    <View style={styles.card}>
      {/* Image area */}
      <ShimmerBlock style={styles.skeletonImage} shimmerProgress={shimmerProgress} />

      {/* Info area */}
      <View style={styles.skeletonInfo}>
        {/* Brand line */}
        <ShimmerBlock
          style={[styles.skeletonLine, { width: '40%', height: 8 }]}
          shimmerProgress={shimmerProgress}
        />
        {/* Name line 1 */}
        <ShimmerBlock
          style={[styles.skeletonLine, { width: '90%', height: 10, marginTop: 6 }]}
          shimmerProgress={shimmerProgress}
        />
        {/* Name line 2 */}
        <ShimmerBlock
          style={[styles.skeletonLine, { width: '60%', height: 10, marginTop: 4 }]}
          shimmerProgress={shimmerProgress}
        />
        {/* Price line */}
        <ShimmerBlock
          style={[styles.skeletonLine, { width: '50%', height: 12, marginTop: 8 }]}
          shimmerProgress={shimmerProgress}
        />
        {/* Tag badge */}
        <ShimmerBlock
          style={[styles.skeletonLine, { width: '35%', height: 10, marginTop: 6 }]}
          shimmerProgress={shimmerProgress}
        />
        {/* Delivery row */}
        <View style={styles.skeletonDeliveryRow}>
          <ShimmerBlock
            style={[styles.skeletonLine, { width: '70%', height: 8 }]}
            shimmerProgress={shimmerProgress}
          />
        </View>
      </View>

      {/* Add button placeholder */}
      <ShimmerBlock
        style={styles.skeletonAddBtn}
        shimmerProgress={shimmerProgress}
      />
    </View>
  );
}

/**
 * Renders a skeleton for the horizontal product rail.
 */
export function ProductRailSkeleton({ count = 4 }) {
  const shimmerProgress = useSharedValue(0);

  useEffect(() => {
    shimmerProgress.value = withRepeat(
      withTiming(1, { duration: 1200, easing: Easing.linear }),
      -1,
      false
    );
  }, []);

  return (
    <View style={styles.railContainer}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={styles.railCard}>
          <SkeletonCard shimmerProgress={shimmerProgress} />
        </View>
      ))}
    </View>
  );
}

/**
 * Renders a skeleton for the category rail.
 */
export function CategoryRailSkeleton({ count = 5, variant = 'square' }) {
  const shimmerProgress = useSharedValue(0);

  useEffect(() => {
    shimmerProgress.value = withRepeat(
      withTiming(1, { duration: 1200, easing: Easing.linear }),
      -1,
      false
    );
  }, []);

  return (
    <View style={{ marginTop: SPACING.lg }}>
      <View style={styles.skelTitleRow}>
        <ShimmerBlock style={{ width: 100, height: 16, borderRadius: 4 }} shimmerProgress={shimmerProgress} />
        <ShimmerBlock style={{ width: 50, height: 12, borderRadius: 4 }} shimmerProgress={shimmerProgress} />
      </View>
      <View style={styles.categoryRailContainer}>
        {Array.from({ length: count }).map((_, i) => (
          <View key={i} style={styles.categorySkelItem}>
            <ShimmerBlock
              style={variant === 'round' ? styles.categorySkelIconRound : styles.categorySkelIcon}
              shimmerProgress={shimmerProgress}
            />
            <ShimmerBlock
              style={[styles.skeletonLine, { width: 40, height: 8 }]}
              shimmerProgress={shimmerProgress}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * Renders a skeleton for the banner rail.
 */
export function BannerSkeleton() {
  const shimmerProgress = useSharedValue(0);

  useEffect(() => {
    shimmerProgress.value = withRepeat(
      withTiming(1, { duration: 1200, easing: Easing.linear }),
      -1,
      false
    );
  }, []);

  return (
    <View style={styles.bannerSkelContainer}>
      <ShimmerBlock
        style={styles.bannerSkelBlock}
        shimmerProgress={shimmerProgress}
      />
    </View>
  );
}

/**
 * Full product grid skeleton — matches the 2-column grid exactly.
 * @param {number} count Number of skeleton cards (default 6).
 */
export default function ProductGridSkeleton({ count = 6 }) {
  const shimmerProgress = useSharedValue(0);
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = (screenWidth - GRID_PADDING * 2 - CARD_GAP * (NUM_COLUMNS - 1)) / NUM_COLUMNS;

  useEffect(() => {
    shimmerProgress.value = withRepeat(
      withTiming(1, { duration: 1200, easing: Easing.linear }),
      -1,
      false
    );
  }, []);

  return (
    <View style={styles.grid}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={{ width: cardWidth }}>
          <SkeletonCard shimmerProgress={shimmerProgress} />
        </View>
      ))}
    </View>
  );
}

/**
 * Service List Skeleton
 */
export function ServiceListSkeleton({ count = 3 }) {
  const shimmerProgress = useSharedValue(0);

  useEffect(() => {
    shimmerProgress.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.linear }), -1, false);
  }, []);

  return (
    <View style={{ paddingHorizontal: SPACING.lg, marginTop: SPACING.xl, gap: SPACING.lg }}>
      <ShimmerBlock style={{ width: 160, height: 20, borderRadius: 6 }} shimmerProgress={shimmerProgress} />
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={styles.serviceSkelCard}>
          <ShimmerBlock style={{ width: '100%', height: 180, borderTopLeftRadius: RADIUS.xl, borderTopRightRadius: RADIUS.xl }} shimmerProgress={shimmerProgress} />
          <View style={{ padding: SPACING.lg, gap: SPACING.sm }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <ShimmerBlock style={{ width: '55%', height: 16, borderRadius: 4 }} shimmerProgress={shimmerProgress} />
              <ShimmerBlock style={{ width: 60, height: 20, borderRadius: RADIUS.sm }} shimmerProgress={shimmerProgress} />
            </View>
            <ShimmerBlock style={{ width: '70%', height: 12, borderRadius: 4 }} shimmerProgress={shimmerProgress} />
            <ShimmerBlock style={{ width: '90%', height: 12, borderRadius: 4 }} shimmerProgress={shimmerProgress} />
            <ShimmerBlock style={{ width: '60%', height: 12, borderRadius: 4 }} shimmerProgress={shimmerProgress} />
            <ShimmerBlock style={{ width: '100%', height: 44, borderRadius: RADIUS.lg, marginTop: SPACING.sm }} shimmerProgress={shimmerProgress} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  skelTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
  },
  serviceSkelCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  /* ─── Grid ────────────────────────────────────────────── */
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: GRID_PADDING,
    gap: CARD_GAP,
  },

  /* ─── Rail ────────────────────────────────────────────── */
  railContainer: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.lg,
    gap: SPACING.md,
  },
  railCard: {
    width: 160,
  },

  /* ─── Category rail ───────────────────────────────────── */
  categoryRailContainer: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.lg,
    gap: SPACING.lg,
  },
  categorySkelItem: {
    alignItems: 'center',
    gap: SPACING.xs,
    width: 60,
  },
  categorySkelIcon: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.md,
  },
  categorySkelIconRound: {
    width: 64,
    height: 64,
    borderRadius: 32,
  },

  /* ─── Banner ──────────────────────────────────────────── */
  bannerSkelContainer: {
    paddingHorizontal: SPACING.lg,
    marginTop: SPACING.xl,
  },
  bannerSkelBlock: {
    width: '100%',
    height: 192,
    borderRadius: RADIUS.lg,
  },

  /* ─── Skeleton card (shared) ──────────────────────────── */
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  skeletonImage: {
    width: '100%',
    aspectRatio: 1,
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
  },
  skeletonInfo: {
    padding: SPACING.sm,
  },
  skeletonLine: {
    height: 10,
    borderRadius: 4,
  },
  skeletonDeliveryRow: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    marginTop: 10,
  },
  skeletonAddBtn: {
    position: 'absolute',
    bottom: SPACING.sm,
    right: SPACING.sm,
    width: 28,
    height: 28,
    borderRadius: 14,
  },

  /* ─── Shimmer ─────────────────────────────────────────── */
  shimmerBlockOuter: {
    backgroundColor: COLORS.surfaceLighter,
    overflow: 'hidden',
    borderRadius: 4,
  },
});
