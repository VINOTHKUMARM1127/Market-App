import React from 'react';
import { Pressable, Platform, StyleSheet, Text } from 'react-native';
import { COLORS, FONTS, RADIUS, SPACING } from '../constants/theme';

export default function RefreshButton({ loading, onPress }) {
  if (Platform.OS !== 'web') return null;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={loading} style={styles.button}>
      <Text style={styles.label}>{loading ? 'Refreshing…' : 'Refresh'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignSelf: 'flex-start', backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  label: { ...FONTS.semibold, color: COLORS.textPrimary },
});
