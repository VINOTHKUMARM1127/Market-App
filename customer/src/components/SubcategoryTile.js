import React from 'react';
import { TouchableOpacity, Text, View, StyleSheet } from 'react-native';
import ImageWithFallback from './ImageWithFallback';
import { getSectionIcon } from '../lib/sectionIcons';
import { LayoutGrid } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';
import { thumbnailUrl } from '../lib/imageUtils';

export default function SubcategoryTile({ category, onPress, themeColor, isAllTile = false, sectionIcon = null }) {
  return (
    <TouchableOpacity 
      style={[styles.container, isAllTile && { borderColor: (themeColor || COLORS.brand) + '40', backgroundColor: (themeColor || COLORS.brand) + '08' }]} 
      activeOpacity={0.7}
      onPress={() => onPress(category)}
    >
      <View style={styles.imageContainer}>
        {isAllTile ? (
          <View style={[styles.avatarFallback, { backgroundColor: (themeColor || COLORS.brand) + '20' }]}>
            <LayoutGrid size={26} color={themeColor || COLORS.brand} />
          </View>
        ) : category.image_url ? (
          <ImageWithFallback uri={thumbnailUrl(category.image_url, 150, 80)} style={styles.image} />
        ) : sectionIcon ? (
          <View style={[styles.avatarFallback, { backgroundColor: (themeColor || COLORS.brand) + '15' }]}>
            {getSectionIcon(sectionIcon, { size: 26, color: themeColor || COLORS.brand })}
          </View>
        ) : (
          <View style={[styles.avatarFallback, { backgroundColor: (themeColor || COLORS.brand) + '20' }]}>
            <Text style={[styles.avatarText, { color: themeColor || COLORS.brand }]}>
              {category.name?.charAt(0) || '•'}
            </Text>
          </View>
        )}
      </View>
      <Text
        style={[
          styles.name,
          isAllTile && { ...FONTS.bold, color: themeColor || COLORS.brand },
        ]}
        numberOfLines={2}
      >
        {isAllTile ? `All ${category.name}` : category.name}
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
