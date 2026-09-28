import React, { useEffect } from 'react';
import { View, StyleSheet, Dimensions } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
  Easing,
  withSequence,
} from 'react-native-reanimated';

const { width, height } = Dimensions.get('window');
const NUM_CONFETTI = 40;
const COLORS = ['#F59E0B', '#16A34A', '#4C6FFF', '#DC2626', '#FBBF24'];

const ConfettiPiece = ({ index }) => {
  const translateY = useSharedValue(-50);
  const translateX = useSharedValue(width / 2);
  const rotate = useSharedValue(0);
  const opacity = useSharedValue(1);

  const startX = width / 2;
  const endX = startX + (Math.random() - 0.5) * width;
  const endY = height;
  
  useEffect(() => {
    const delay = Math.random() * 500;
    
    translateY.value = withDelay(
      delay,
      withTiming(endY, { duration: 2500 + Math.random() * 1000, easing: Easing.bezier(0.25, 1, 0.5, 1) })
    );
    
    translateX.value = withDelay(
      delay,
      withTiming(endX, { duration: 2500 + Math.random() * 1000, easing: Easing.bezier(0.25, 1, 0.5, 1) })
    );

    rotate.value = withDelay(
      delay,
      withTiming(Math.random() * 720, { duration: 2500 + Math.random() * 1000 })
    );

    opacity.value = withDelay(
      delay + 1500,
      withTiming(0, { duration: 1000 })
    );
  }, []);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
        { rotate: `${rotate.value}deg` },
        { rotateX: `${rotate.value}deg` },
        { rotateY: `${rotate.value}deg` },
      ],
      opacity: opacity.value,
    };
  });

  const color = COLORS[index % COLORS.length];
  const size = 6 + Math.random() * 6;

  return (
    <Animated.View
      style={[
        styles.piece,
        {
          backgroundColor: color,
          width: size,
          height: size * 2,
        },
        animatedStyle,
      ]}
    />
  );
};

export default function Confetti() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: NUM_CONFETTI }).map((_, i) => (
        <ConfettiPiece key={i} index={i} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  piece: {
    position: 'absolute',
    top: 0,
    left: 0,
    borderRadius: 2,
  },
});
