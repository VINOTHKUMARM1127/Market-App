import React, { useState, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { ImageOff } from 'lucide-react-native';
import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withTiming, withSequence, Easing, FadeIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, RADIUS } from '../constants/theme';

const AnimatedLinearGradient = Animated.createAnimatedComponent(LinearGradient);
const AnimatedImage = Animated.createAnimatedComponent(require('react-native').Image);

export default function ImageWithFallback({ uri, style, ...props }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const hasUri = uri && typeof uri === 'string' && uri.trim() !== '';

  const shimmerTranslate = useSharedValue(-100);
  const imageOpacity = useSharedValue(0);

  useEffect(() => {
    shimmerTranslate.value = withRepeat(
      withTiming(200, { duration: 1500, easing: Easing.linear }),
      -1,
      false
    );
  }, []);

  const shimmerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shimmerTranslate.value + '%' }],
  }));

  const imgStyle = useAnimatedStyle(() => ({
    opacity: imageOpacity.value,
  }));

  if (!hasUri || failed) {
    if (!hasUri) {
      console.warn('[ImageWithFallback] Missing image URL — flagged for admin review');
    }
    return (
      <View style={[styles.placeholder, style]} {...props}>
        <View style={styles.placeholderIcon}>
          <ImageOff size={24} color={COLORS.textMuted} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, style]}>
      {!loaded && (
        <View style={styles.shimmerContainer}>
          <AnimatedLinearGradient
            colors={[COLORS.surfaceLighter, COLORS.surfaceLight, COLORS.surfaceLighter]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={[StyleSheet.absoluteFill, shimmerStyle]}
          />
        </View>
      )}
      <AnimatedImage
        source={{ uri }}
        style={[styles.image, style, imgStyle]}
        onLoad={() => {
          setLoaded(true);
          imageOpacity.value = withTiming(1, { duration: 300 });
        }}
        onError={() => {
          console.warn(`[ImageWithFallback] Failed to load: ${uri}`);
          setFailed(true);
        }}
        {...props}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceLighter,
    borderRadius: RADIUS.md,
  },
  image: {
    borderRadius: RADIUS.md,
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  shimmerContainer: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: COLORS.surfaceLighter,
    overflow: 'hidden',
  },
  placeholder: {
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceLight,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  placeholderIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.surfaceLighter,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
