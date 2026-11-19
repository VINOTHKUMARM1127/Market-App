import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import {
  selectGroups,
  selectActiveGroupId,
  setActiveGroup,
} from '../store/slices/themeSlice';
import { ShoppingBasket, Shirt, Monitor, Wrench, Package } from 'lucide-react-native';
import { SPACING, FONTS, COLORS } from '../constants/theme';
import { isServiceGroup } from './ProductsServicesToggle';

const ACCENT_INK = COLORS.textPrimary;

const DEFAULT_GROUPS = [
  { id: 'a1111111-1111-4111-a111-111111111111', name: 'Groceries & Food', slug: 'groceries-food', icon: 'shopping-basket' },
  { id: 'a2222222-2222-4222-a222-222222222222', name: 'Fashion & Lifestyle', slug: 'fashion-lifestyle', icon: 'shirt' },
  { id: 'a3333333-3333-4333-a333-333333333333', name: 'Electronics & Home', slug: 'electronics-home', icon: 'monitor' },
  { id: 'a4444444-4444-4444-a444-444444444444', name: 'Services', slug: 'services', icon: 'wrench' },
];

function getGroupIcon(group) {
  const icon = group.icon?.toLowerCase() || '';
  const slug = group.slug?.toLowerCase() || '';
  const name = group.name?.toLowerCase() || '';

  if (icon === 'shopping-basket' || slug.includes('grocer') || name.includes('grocer')) {
    return <ShoppingBasket size={24} color={ACCENT_INK} strokeWidth={1.8} />;
  }
  if (icon === 'shirt' || slug.includes('fashion') || name.includes('fashion') || slug.includes('cloth')) {
    return <Shirt size={24} color={ACCENT_INK} strokeWidth={1.8} />;
  }
  if (icon === 'monitor' || icon === 'tv' || icon === 'laptop' || slug.includes('elect') || name.includes('elect')) {
    return <Monitor size={24} color={ACCENT_INK} strokeWidth={1.8} />;
  }
  if (icon === 'wrench' || slug.includes('service') || name.includes('service')) {
    return <Wrench size={24} color={ACCENT_INK} strokeWidth={1.8} />;
  }
  return <Package size={24} color={ACCENT_INK} strokeWidth={1.8} />;
}

export default function SectionSwitcher() {
  const dispatch = useDispatch();
  const dbGroups = useSelector(selectGroups);
  const activeGroupId = useSelector(selectActiveGroupId);

  const allGroups = dbGroups && dbGroups.length > 0 ? dbGroups : DEFAULT_GROUPS;
  const activeG = allGroups.find((g) => g.id === activeGroupId);
  const servicesMode = isServiceGroup(activeG);
  const filtered = allGroups.filter((g) => isServiceGroup(g) === servicesMode);
  const displayGroups = filtered.length > 0 ? filtered : allGroups;

  return (
    <View style={styles.wrapper}>
      <View style={styles.groupsRow}>
        {displayGroups.slice(0, 4).map((group) => {
          const isActive = group.id === activeGroupId || (!activeGroupId && group.slug === 'groceries-food');
          return (
            <TouchableOpacity
              key={group.id}
              onPress={() => dispatch(setActiveGroup(group.id))}
              activeOpacity={0.75}
              style={styles.groupItem}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
            >
              <View style={[styles.iconCircle, isActive && styles.iconCircleActive]}>
                {getGroupIcon(group)}
              </View>
              <Text
                style={[styles.groupLabel, isActive && styles.groupLabelActive]}
                numberOfLines={2}
              >
                {group.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.xs,
  },
  groupsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: SPACING.lg,
    width: '100%',
  },
  groupItem: {
    alignItems: 'center',
    flex: 1,
    maxWidth: 82,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#E8F5EA',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 1,
  },
  iconCircleActive: {
    backgroundColor: '#D3EEDA',
    borderWidth: 2,
    borderColor: COLORS.brand,
  },
  groupLabel: {
    ...FONTS.semibold,
    fontSize: 11,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 14,
    opacity: 1,
  },
  groupLabelActive: {
    ...FONTS.bold,
    color: COLORS.textPrimary,
  },
});


