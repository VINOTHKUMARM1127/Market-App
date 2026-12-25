import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import { SkeletonBlock, SkeletonLine } from './Skeleton';
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, Pressable } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withTiming } from 'react-native-reanimated';
import ImageWithFallback from './ImageWithFallback';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';
import { ArrowRight } from 'lucide-react-native';

const isWeb = Platform.OS === 'web';

export default function ServiceTile({ service, onPress }) {
  useCustomerLanguage();
  const [isHovered, setIsHovered] = useState(false);

  // Animated values for web hover
  const scale = useSharedValue(1);
  const elevation = useSharedValue(2);
  const buttonTranslateX = useSharedValue(0);

  const handleHoverIn = () => {
    if (!isWeb) return;
    setIsHovered(true);
    scale.value = withTiming(1.02, { duration: 200 });
    elevation.value = withTiming(6, { duration: 200 });
    buttonTranslateX.value = withTiming(4, { duration: 200 });
  };

  const handleHoverOut = () => {
    if (!isWeb) return;
    setIsHovered(false);
    scale.value = withTiming(1, { duration: 200 });
    elevation.value = withTiming(2, { duration: 200 });
    buttonTranslateX.value = withTiming(0, { duration: 200 });
  };

  const handlePressIn = () => {
    if (!isWeb) {
      scale.value = withSpring(0.96);
    }
  };

  const handlePressOut = () => {
    if (!isWeb) {
      scale.value = withSpring(1);
    }
  };

  const animatedCardStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: scale.value }],
      ...(isWeb ? {
        boxShadow: `0px ${elevation.value}px ${elevation.value * 2}px rgba(0, 0, 0, 0.08)`,
      } : {})
    };
  });

  const animatedButtonStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateX: buttonTranslateX.value }]
    };
  });

  return (
    <Pressable
      onPress={onPress}
      onHoverIn={handleHoverIn}
      onHoverOut={handleHoverOut}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={({ hovered }) => [
        styles.cardContainer,
        hovered && isWeb && { cursor: 'pointer' }
      ]}
    >
      <Animated.View 
        style={[
          styles.card, 
          animatedCardStyle,
          isHovered && styles.cardHovered
        ]}
      >
        <View style={styles.imageContainer}>
          <ImageWithFallback
            uri={service.image_url}
            style={styles.image}
            contentFit="cover"
          />
        </View>
        
        <View style={styles.content}>
          <View style={styles.headerRow}>
            <Text style={styles.title} numberOfLines={1}>{service.name}</Text>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{translate("Available")}</Text>
            </View>
          </View>

          {service.description ? (
            <Text style={styles.description} numberOfLines={2}>
              {service.description}
            </Text>
          ) : null}

          <View style={[styles.actionBtn, isHovered && styles.actionBtnHovered]}>
            <Text style={styles.actionBtnText}>{translate("Request Callback")}</Text>
            <Animated.View style={animatedButtonStyle}>
              <ArrowRight size={18} color={COLORS.white} />
            </Animated.View>
          </View>
        </View>
      </Animated.View>
    </Pressable>
  );
}

export function ServiceTileSkeleton() {
  return (
    <View style={styles.card}>
      <SkeletonBlock style={styles.imageContainer} radius={0} />
      <View style={styles.content}>
        <View style={styles.headerRow}>
          <SkeletonLine width="100%" height={13} lineHeight={24} style={{ flex: 0.65 }} />
          <SkeletonBlock width={67} height={28} />
        </View>
        <SkeletonLine width="85%" />
        <SkeletonLine width="61%" style={{ marginBottom: SPACING.lg }} />
        <SkeletonBlock height={44} radius={RADIUS.lg} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    width: '100%',
    height: '100%',
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    elevation: 2,
    flex: 1,
    ...Platform.select({
      web: {
        transition: 'border-color 0.2s ease',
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
  cardHovered: {
    borderColor: COLORS.brand + '40',
  },
  imageContainer: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: COLORS.surfaceLighter,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  content: {
    padding: SPACING.lg,
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  title: {
    ...FONTS.h3,
    color: COLORS.textPrimary,
    flex: 1,
  },
  badge: {
    backgroundColor: COLORS.brandLight + '20',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  badgeText: {
    ...FONTS.bold,
    fontSize: 10,
    color: COLORS.brand,
    textTransform: 'uppercase',
  },
  description: {
    ...FONTS.medium,
    fontSize: 14,
    color: COLORS.textSecondary,
    lineHeight: 20,
    marginBottom: SPACING.lg,
    flex: 1,
  },
  actionBtn: {
    backgroundColor: COLORS.brand,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
    marginTop: 'auto',
    ...Platform.select({
      web: {
        transition: 'background-color 0.2s ease',
      }
    })
  },
  actionBtnHovered: {
    backgroundColor: COLORS.brandDark,
  },
  actionBtnText: {
    ...FONTS.bold,
    fontSize: 14,
    color: COLORS.white,
  },
});
