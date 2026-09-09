import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import ImageWithFallback from './ImageWithFallback';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';
import { Star, ArrowRight } from 'lucide-react-native';

export default function ServiceTile({ service, onPress }) {
  // Mock data for UI aesthetics since these aren't in DB yet
  const rating = (4 + Math.random()).toFixed(1);
  const jobs = Math.floor(Math.random() * 200) + 50;
  const price = Math.floor(Math.random() * 50) + 30;

  return (
    <View style={styles.card}>
      <View style={styles.imageContainer}>
        <ImageWithFallback
          uri={service.image_url}
          style={styles.image}
        />
      </View>
      
      <View style={styles.content}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>{service.name}</Text>
            <View style={styles.ratingRow}>
              <Star size={14} color={COLORS.warning} fill={COLORS.warning} />
              <Text style={styles.ratingText}>
                {rating} ({jobs}+ Jobs) • Starts at ${price}
              </Text>
            </View>
          </View>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>Available</Text>
          </View>
        </View>

        {service.description ? (
          <Text style={styles.description} numberOfLines={2}>
            {service.description}
          </Text>
        ) : null}

        <TouchableOpacity style={styles.actionBtn} onPress={onPress}>
          <Text style={styles.actionBtnText}>Request Callback</Text>
          <ArrowRight size={18} color={COLORS.white} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
    marginBottom: SPACING.lg,
  },
  imageContainer: {
    width: '100%',
    height: 180,
    backgroundColor: COLORS.surfaceLighter,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  content: {
    padding: SPACING.lg,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.sm,
  },
  title: {
    ...FONTS.h3,
    color: COLORS.textPrimary,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  ratingText: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  badge: {
    backgroundColor: COLORS.brandLight + '20',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  badgeText: {
    ...FONTS.bold,
    fontSize: 10,
    color: COLORS.brand,
    textTransform: 'uppercase',
  },
  description: {
    ...FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
    lineHeight: 20,
    marginBottom: SPACING.lg,
  },
  actionBtn: {
    backgroundColor: COLORS.brand,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
  },
  actionBtnText: {
    ...FONTS.bold,
    fontSize: 14,
    color: COLORS.white,
  },
});
