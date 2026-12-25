import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useEffect } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, Image, useWindowDimensions } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
  Easing,
} from 'react-native-reanimated';
import { COLORS, FONTS } from '../../constants/theme';

export default function SplashScreen() {
  useCustomerLanguage();
  const { width } = useWindowDimensions();
  const halfWidth = width > 0 ? width / 2 : 200;

  const leftDoorX = useSharedValue(0);
  const rightDoorX = useSharedValue(0);
  const doorOpacity = useSharedValue(1);

  const contentScale = useSharedValue(0.85);
  const contentOpacity = useSharedValue(0);

  useEffect(() => {
    // Door slide apart animation (~700ms after 300ms delay)
    leftDoorX.value = withDelay(
      300,
      withTiming(-halfWidth, {
        duration: 700,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
      })
    );

    rightDoorX.value = withDelay(
      300,
      withTiming(halfWidth, {
        duration: 700,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
      })
    );

    doorOpacity.value = withDelay(
      500,
      withTiming(0, {
        duration: 500,
        easing: Easing.out(Easing.ease),
      })
    );

    // Behind doors: logo and text fade and scale in
    contentScale.value = withDelay(
      300,
      withTiming(1, {
        duration: 700,
        easing: Easing.out(Easing.cubic),
      })
    );

    contentOpacity.value = withDelay(
      300,
      withTiming(1, {
        duration: 600,
        easing: Easing.out(Easing.ease),
      })
    );
  }, [halfWidth]);

  const leftDoorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: leftDoorX.value }],
    opacity: doorOpacity.value,
  }));

  const rightDoorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: rightDoorX.value }],
    opacity: doorOpacity.value,
  }));

  const contentStyle = useAnimatedStyle(() => ({
    transform: [{ scale: contentScale.value }],
    opacity: contentOpacity.value,
  }));

  return (
    <View style={styles.container}>
      {/* Left door panel */}
      <Animated.View style={[styles.doorLeft, leftDoorStyle, { pointerEvents: 'none' }]}>
        <View style={styles.doorHandleLeft} />
      </Animated.View>

      {/* Right door panel */}
      <Animated.View style={[styles.doorRight, rightDoorStyle, { pointerEvents: 'none' }]}>
        <View style={styles.doorHandleRight} />
      </Animated.View>

      {/* Revealed content */}
      <Animated.View style={[styles.contentContainer, contentStyle]}>
        <Image
          source={require('../../../assets/icon.png')}
          style={styles.logo}
          resizeMode="contain"
        />
        <Text style={styles.title}>Door to Life</Text>
        <Text style={styles.subtitle}>{translate("Your local market, delivered")}</Text>
      </Animated.View>

      {/* Bottom spinner */}
      <ActivityIndicator size="small" color={COLORS.brand} style={styles.loader} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  doorLeft: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: '50%',
    backgroundColor: COLORS.brand,
    zIndex: 10,
    borderRightWidth: 1,
    borderRightColor: 'rgba(255, 255, 255, 0.15)',
    justifyContent: 'center',
  },
  doorRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: '50%',
    backgroundColor: COLORS.brand,
    zIndex: 10,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255, 255, 255, 0.15)',
    justifyContent: 'center',
  },
  doorHandleLeft: {
    position: 'absolute',
    right: 12,
    top: '50%',
    width: 6,
    height: 48,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    marginTop: -24,
  },
  doorHandleRight: {
    position: 'absolute',
    left: 12,
    top: '50%',
    width: 6,
    height: 48,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    marginTop: -24,
  },
  contentContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: 96,
    height: 96,
    borderRadius: 24,
    marginBottom: 20,
  },
  title: {
    ...FONTS.h1,
    fontSize: 32,
    color: COLORS.textPrimary,
    letterSpacing: -0.5,
  },
  subtitle: {
    ...FONTS.caption,
    fontSize: 15,
    color: COLORS.textSecondary,
    marginTop: 6,
  },
  loader: {
    position: 'absolute',
    bottom: 50,
  },
});
