import { SkeletonBlock, SkeletonLine } from './Skeleton';
import React from 'react';
import { TouchableOpacity, View, Text, StyleSheet, Platform } from 'react-native';
import ImageWithFallback from './ImageWithFallback';
import { thumbnailUrl } from '../lib/imageUtils';
import { getCategoryIcon } from '../lib/categoryIcons';
import { COLORS, FONTS } from '../constants/theme';

export const PASTELS = ['#E8F5EA', '#FCE7EF', '#E5EDFC', '#FDF1DC', '#FDEBDD', '#EDE7FB', '#E0F4F4', '#F3F0E4'];
const INKS = ['#0A7F38', '#C2185B', '#2A5BD7', '#B7791F', '#C94F0E', '#6B46C1', '#0E8A8A', '#8A7A2F'];

/** Pastel rounded card: category image if present, else a keyword icon. Used for L2 cards. */
export default function CategoryTile({ name, imageUrl, index = 0, onPress, width, featured = false }) {
  const Icon = getCategoryIcon(name);
  return (
    <TouchableOpacity activeOpacity={0.8} onPress={onPress} style={[styles.wrap, width ? { width } : null]} accessibilityRole="button" accessibilityLabel={name}>
      <View style={[styles.tile, featured && styles.featured, { backgroundColor: PASTELS[index % PASTELS.length] }]}>
        {imageUrl ? (
          <ImageWithFallback uri={thumbnailUrl(imageUrl, 200, 80)} style={styles.img} />
        ) : (
          <Icon size={Math.max(26, (width || 90) * 0.38)} color={INKS[index % INKS.length]} strokeWidth={1.8} />
        )}
      </View>
      <Text style={styles.label} numberOfLines={2}>{name}</Text>
    </TouchableOpacity>
  );
}

export function CategoryTileSkeleton({ width, featured }) {
  return (
    <View style={[styles.wrap, { width }]}>
      <SkeletonBlock style={[styles.tile, featured && styles.featured]} />
      <View style={{ marginTop: 6, height: 30, width: '100%', alignItems: 'center' }}>
        <SkeletonLine width="70%" height={8} lineHeight={15} style={{ width: '100%', alignItems: 'center' }} />
        <SkeletonBlock width="44%" height={7} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}) },
  tile: { width: '100%', aspectRatio: 1, borderRadius: 20, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(20,32,26,0.05)' },
  featured: { aspectRatio: 1.12, borderRadius: 18 },
  img: { width: '92%', height: '92%', resizeMode: 'contain' },
  label: { ...FONTS.semibold, fontSize: 12, color: COLORS.textPrimary, textAlign: 'center', marginTop: 6, lineHeight: 15, minHeight: 30 },
});
