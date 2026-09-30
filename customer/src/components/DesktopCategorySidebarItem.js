import React, { useState } from 'react';
import { Pressable, Text, View, StyleSheet, Platform, Animated } from 'react-native';
import ImageWithFallback from './ImageWithFallback';
import { COLORS, SPACING, FONTS } from '../constants/theme';
import { thumbnailUrl } from '../lib/imageUtils';

export default function DesktopCategorySidebarItem({ category, isActive, onPress, themeColor }) {
  const [isHovered, setIsHovered] = useState(false);
  
  // For web hover animations, though simple CSS transitions can be used on web,
  // we'll use simple state for styling since we're in React Native Web.
  // A simple scale transform can be applied via style array.

  return (
    <Pressable
      style={[
        styles.container,
        isActive && { backgroundColor: themeColor + '10' },
        isHovered && !isActive && { backgroundColor: COLORS.surfaceLight },
        isActive && { borderLeftColor: themeColor }
      ]}
      onPress={() => onPress(category)}
      onHoverIn={() => setIsHovered(true)}
      onHoverOut={() => setIsHovered(false)}
    >
      <View style={[
        styles.imageContainer,
        { transform: [{ scale: isHovered ? 1.05 : 1 }] }
      ]}>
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
        style={[
          styles.name, 
          isActive && { color: themeColor, ...FONTS.bold }
        ]} 
        numberOfLines={1}
      >
        {category.name}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: SPACING.md,
    minHeight: 48,
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
    marginVertical: 2,
    marginHorizontal: SPACING.xs,
    borderRadius: 8,
    ...(Platform.OS === 'web' ? {
      transitionProperty: 'background-color',
      transitionDuration: '0.2s',
      cursor: 'pointer',
    } : {}),
  },
  imageContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceLight,
    marginRight: SPACING.sm,
    ...(Platform.OS === 'web' ? {
      transitionProperty: 'transform',
      transitionDuration: '0.2s',
      transitionTimingFunction: 'ease-in-out',
    } : {}),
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
    fontSize: 16,
  },
  name: {
    ...FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
    flex: 1,
    ...(Platform.OS === 'web' ? {
      transitionProperty: 'color',
      transitionDuration: '0.2s',
    } : {}),
  }
});
