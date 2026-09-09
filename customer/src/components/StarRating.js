import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Star } from 'lucide-react-native';
import { COLORS, SPACING, FONTS } from '../constants/theme';

export default function StarRating({ rating, onRate, size = 28, readonly = false }) {
  const stars = [1, 2, 3, 4, 5];

  return (
    <View style={styles.container}>
      {stars.map((star) => {
        const isFilled = star <= rating;
        return (
          <TouchableOpacity
            key={star}
            onPress={() => !readonly && onRate && onRate(star)}
            disabled={readonly}
            activeOpacity={0.7}
          >
            <Star
              size={size}
              color={isFilled ? COLORS.warning : COLORS.textMuted}
              fill={isFilled ? COLORS.warning : 'transparent'}
            />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  star: {
    color: COLORS.textMuted,
  },
  filled: {
    color: '#fbbf24',
  },
});
