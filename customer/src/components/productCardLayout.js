import { StyleSheet } from 'react-native';
import { COLORS, SPACING } from '../constants/theme';

export const productCardLayout = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    aspectRatio: 1,
  },
  info: {
    padding: SPACING.sm,
    flex: 1,
  },
  brand: {
    fontSize: 9,
    lineHeight: 13,
    includeFontPadding: false,
  },
  name: {
    fontSize: 13,
    lineHeight: 17,
    minHeight: 34,
    includeFontPadding: false,
  },
  nameRoomy: {
    fontSize: 14,
    lineHeight: 20,
    minHeight: 40,
  },
  unit: {
    fontSize: 11,
    lineHeight: 15,
    includeFontPadding: false,
  },
  price: {
    fontSize: 16,
    lineHeight: 22,
    includeFontPadding: false,
  },
  priceRoomy: {
    fontSize: 20,
    lineHeight: 26,
  },
  originalPrice: {
    fontSize: 12,
    lineHeight: 16,
    includeFontPadding: false,
  },
  actionSlot: {
    minHeight: 42,
    marginHorizontal: SPACING.sm,
    marginBottom: SPACING.sm,
  },
});
