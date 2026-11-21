import React from 'react';
import { View, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS } from '../constants/theme';

/** White screen with a soft gradient wash at the top (green for products, warm for services). */
export default function GradientScreen({ services = false, height = 360, style, children }) {
  return (
    <View style={[styles.root, style]}>
      <LinearGradient
        colors={services ? COLORS.gradientServices : COLORS.gradientProducts}
        style={[styles.wash, { height, pointerEvents: 'none' }]}
      />
      {children}
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  wash: { position: 'absolute', top: 0, left: 0, right: 0 },
});
