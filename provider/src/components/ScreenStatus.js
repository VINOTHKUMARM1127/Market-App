import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS, FONTS, RADIUS, SPACING } from '../constants/theme';

export default function ScreenStatus({ loading, message, onRetry, retryLabel = 'Retry' }) {
  return (
    <View style={styles.container} accessibilityRole={loading ? 'progressbar' : 'alert'}>
      {loading && <ActivityIndicator color={COLORS.brand} />}
      <Text style={styles.message}>{message}</Text>
      {onRetry && (
        <Pressable accessibilityRole="button" style={styles.button} onPress={onRetry}>
          <Text style={FONTS.semibold}>{retryLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', gap: SPACING.md, padding: SPACING.xxl },
  message: { ...FONTS.regular, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 21 },
  button: { backgroundColor: COLORS.brand, borderRadius: RADIUS.sm, paddingVertical: SPACING.md, paddingHorizontal: SPACING.lg },
});
