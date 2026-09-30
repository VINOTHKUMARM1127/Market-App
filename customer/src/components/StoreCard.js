import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Store, Package } from 'lucide-react-native';
import Animated, { FadeInUp, useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import ImageWithFallback from './ImageWithFallback';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';

export default function StoreCard({ store, onPress, index = 0 }) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }]
  }));

  return (
    <Animated.View entering={FadeInUp.delay(index * 80)}>
      <Pressable
        onPress={onPress}
        onPressIn={() => (scale.value = withSpring(0.96))}
        onPressOut={() => (scale.value = withSpring(1))}
        role="button"
        accessibilityLabel={`View store: ${store.name}`}
      >
        <Animated.View style={[styles.card, animatedStyle]}>
          <View style={[styles.badge, { backgroundColor: store.section?.theme_color || COLORS.brand }]}>
            <Text style={styles.badgeText}>{store.section?.name || 'Store'}</Text>
          </View>
          <View style={styles.content}>
            <Text style={styles.name} numberOfLines={1}>{store.name}</Text>
            {store.address ? (
              <Text style={styles.address} numberOfLines={2}>{store.address}</Text>
            ) : null}
            <View style={styles.meta}>
              {store.fulfillment_mode === 'self_fulfilled' ? (
                <><Store size={14} color={COLORS.textSecondary} style={{ marginRight: 4 }} /><Text style={styles.mode}>Self Fulfilled</Text></>
              ) : (
                <><Package size={14} color={COLORS.textSecondary} style={{ marginRight: 4 }} /><Text style={styles.mode}>Commission</Text></>
              )}
            </View>
          </View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    marginBottom: SPACING.md,
  },
  badge: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    alignSelf: 'flex-start',
    borderBottomRightRadius: RADIUS.sm,
  },
  badgeText: {
    ...FONTS.small,
    color: COLORS.white,
    fontWeight: '600',
  },
  content: {
    padding: SPACING.lg,
  },
  name: {
    ...FONTS.h3,
    marginBottom: 4,
  },
  address: {
    ...FONTS.caption,
    marginBottom: SPACING.sm,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  mode: {
    ...FONTS.small,
    color: COLORS.textSecondary,
  },
});
