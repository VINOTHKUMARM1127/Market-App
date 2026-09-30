import React, { useEffect } from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { ShoppingCart } from 'lucide-react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { COLORS, FONTS } from '../../constants/theme';

export default function SplashScreen() {
  const scale = useSharedValue(0);

  useEffect(() => {
    scale.value = withSpring(1, { damping: 12, stiffness: 100 });
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: scale.value, // Simple fade along with scale
  }));

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.iconContainer, animatedStyle]}>
        <ShoppingCart size={56} color={COLORS.brand} style={styles.logo} />
      </Animated.View>
      <Text style={styles.title}>Door2Life</Text>
      <Text style={styles.subtitle}>Your local market, delivered</Text>
      <ActivityIndicator size="large" color={COLORS.brand} style={styles.loader} />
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
  logo: {
    fontSize: 60,
    marginBottom: 16,
  },
  title: {
    ...FONTS.h1,
    fontSize: 32,
  },
  subtitle: {
    ...FONTS.caption,
    fontSize: 14,
    marginTop: 4,
  },
  loader: {
    marginTop: 32,
  },
});
