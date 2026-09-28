import React, { useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet, Text } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, withDelay, Easing } from 'react-native-reanimated';
import { Truck } from '../../constants/icons';
import { COLORS, FONTS } from '../../constants/theme';

export default function SplashScreen() {
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.8);

  useEffect(() => {
    opacity.value = withTiming(1, { duration: 800, easing: Easing.out(Easing.cubic) });
    scale.value = withTiming(1, { duration: 800, easing: Easing.out(Easing.cubic) });
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.content, animatedStyle]}>
        <View style={styles.iconContainer}>
          <Truck color={COLORS.brand} size={60} strokeWidth={2.5} />
        </View>
        <Text style={styles.title}>Doorly Delivery</Text>
        <ActivityIndicator color={COLORS.brand} size="large" style={styles.loader} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    alignItems: 'center',
  },
  iconContainer: { 
    marginBottom: 16,
    padding: 20,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  title: { ...FONTS.h1, fontSize: 28, marginBottom: 32 },
  loader: { marginTop: 16 },
});
