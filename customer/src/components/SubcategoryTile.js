import React from 'react';
import { TouchableOpacity, Text, View, StyleSheet, Dimensions } from 'react-native';
import ImageWithFallback from './ImageWithFallback';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';
import { thumbnailUrl } from '../lib/imageUtils';

export default function SubcategoryTile({ category, onPress, themeColor }) {
  return (
    <TouchableOpacity 
      style={styles.container} 
      activeOpacity={0.7}
      onPress={() => onPress(category)}
    >
      <View style={styles.imageContainer}>
        {category.image_url ? (
          <ImageWithFallback uri={thumbnailUrl(category.image_url, 150, 80)} style={styles.image} />
        ) : (
          <View style={[styles.avatarFallback, { backgroundColor: themeColor + '20' }]}>
            <Text style={[styles.avatarText, { color: themeColor }]}>
              {category.name.charAt(0)}
            </Text>
          </View>
        )}
      </View>
      <Text style={styles.name} numberOfLines={2}>
        {category.name}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    padding: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  imageContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    overflow: 'hidden',
    marginBottom: SPACING.sm,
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
    fontSize: 24,
  },
  name: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.textPrimary,
    textAlign: 'center',
  }
});
