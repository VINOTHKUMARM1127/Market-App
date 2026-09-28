import React from 'react';
import { TouchableOpacity, Text, View, StyleSheet } from 'react-native';
import ImageWithFallback from './ImageWithFallback';
import { COLORS, SPACING, FONTS } from '../constants/theme';
import { thumbnailUrl } from '../lib/imageUtils';

export default function CategorySidebarItem({ category, isActive, onPress, themeColor }) {
  return (
    <TouchableOpacity 
      style={[
        styles.container, 
        isActive && { backgroundColor: themeColor + '15', borderLeftColor: themeColor }
      ]} 
      onPress={() => onPress(category)}
    >
      <View style={styles.imageContainer}>
        {category.image_url ? (
          <ImageWithFallback uri={thumbnailUrl(category.image_url, 100, 80)} style={styles.image} />
        ) : (
          <View style={[styles.avatarFallback, { backgroundColor: themeColor + '20' }]}>
            <Text style={[styles.avatarText, { color: themeColor }]}>
              {category.name.charAt(0)}
            </Text>
          </View>
        )}
      </View>
      <Text 
        style={[styles.name, isActive && { color: themeColor, ...FONTS.bold }]} 
        numberOfLines={2}
      >
        {category.name}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.sm,
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  imageContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'hidden',
    marginBottom: SPACING.xs,
    backgroundColor: COLORS.surfaceLight,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  avatarFallback: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    ...FONTS.bold,
    fontSize: 20,
  },
  name: {
    ...FONTS.medium,
    fontSize: 11,
    color: COLORS.textSecondary,
    textAlign: 'center',
  }
});
