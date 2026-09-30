import React from 'react';
import { View, Text, StyleSheet, ScrollView, Platform } from 'react-native';
import DesktopCategorySidebarItem from './DesktopCategorySidebarItem';
import { COLORS, SPACING, FONTS } from '../constants/theme';

export default function DesktopCategorySidebar({ categories, activeColor, onCategoryPress, currentCategoryId }) {
  if (!categories || categories.length === 0) return null;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Categories</Text>
      </View>
      <View style={styles.divider} />
      <View style={styles.content}>
        {categories.map((category) => (
          <DesktopCategorySidebarItem
            key={category.id}
            category={category}
            themeColor={activeColor}
            onPress={onCategoryPress}
            isActive={currentCategoryId === category.id}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    ...(Platform.OS === 'web' ? {
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      overflow: 'hidden',
    } : {}),
  },
  header: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  title: {
    ...FONTS.bold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  content: {
    paddingBottom: SPACING.xl,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.borderLight || '#E0E0E0',
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
  },
});
