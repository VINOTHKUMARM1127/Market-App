import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import { COLORS } from '../constants/theme';

// Animate the region as a single layer; individual blocks have no animation state.
export function SkeletonRegion({ label, style, contentStyle, children }) {
  const opacity = useSharedValue(1);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) return;
    opacity.value = withRepeat(withTiming(0.76, {
      duration: 1050,
      easing: Easing.inOut(Easing.ease),
    }), -1, true);
    return () => cancelAnimation(opacity);
  }, [opacity, reducedMotion]);

  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View style={[style, pulse]} pointerEvents="none" accessibilityRole="progressbar"
      accessibilityLabel={label} accessibilityState={{ busy: true }}>
      <View style={contentStyle} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {children}
      </View>
    </Animated.View>
  );
}

export function SkeletonBlock({ width, height, radius = 4, style }) {
  return <View style={[{ width, height, borderRadius: radius, backgroundColor: COLORS.surfaceLighter }, style]} />;
}

// Reserve the full line box while drawing a shorter bar.
export function SkeletonLine({ width = '65%', height = 10, lineHeight = 20, style }) {
  return (
    <View style={[{ height: lineHeight, justifyContent: 'center' }, style]}>
      <SkeletonBlock width={width} height={height} />
    </View>
  );
}

export function SkeletonRows({ count, renderRow }) {
  return Array.from({ length: count }, (_, index) => (
    <React.Fragment key={index}>{renderRow(index)}</React.Fragment>
  ));
}
