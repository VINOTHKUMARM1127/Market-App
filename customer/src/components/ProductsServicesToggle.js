import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { ShoppingCart, Wrench } from 'lucide-react-native';
import { selectGroups, selectActiveGroupId, setActiveGroup } from '../store/slices/themeSlice';
import { COLORS, FONTS } from '../constants/theme';

export const isServiceGroup = (g) =>
  !!g && (g.slug === 'services' || (g.name || '').toLowerCase() === 'services');

/** Returns { isServices, productGroups, serviceGroups, setMode } from the DB-driven groups. */
export function useCatalogMode() {
  const dispatch = useDispatch();
  const groups = useSelector(selectGroups);
  const activeGroupId = useSelector(selectActiveGroupId);
  const productGroups = groups.filter((g) => !isServiceGroup(g));
  const serviceGroups = groups.filter(isServiceGroup);
  const active = groups.find((g) => g.id === activeGroupId);
  const isServices = isServiceGroup(active);
  const setMode = (mode) => {
    const target = mode === 'services' ? serviceGroups[0] : productGroups[0];
    if (target) dispatch(setActiveGroup(target.id));
  };
  return { isServices, productGroups, serviceGroups, setMode };
}

/** Pill segmented control: Products | Services (services use the orange accent). */
export default function ProductsServicesToggle({ style, compact = false }) {
  const { isServices, setMode } = useCatalogMode();
  const Item = ({ mode, label, Icon, active, accent }) => (
    <TouchableOpacity
      onPress={() => setMode(mode)}
      activeOpacity={0.85}
      style={[styles.item, compact && styles.compactItem, active && { backgroundColor: accent }]}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
    >
      <Icon size={compact ? 14 : 16} color={active ? '#fff' : COLORS.textMuted} strokeWidth={2.2} />
      <Text style={[styles.label, compact && styles.compactLabel, active && { color: '#fff' }]}>{label}</Text>
    </TouchableOpacity>
  );
  return (
    <View style={[styles.wrap, compact && styles.compactWrap, style]}>
      <Item mode="products" label="Products" Icon={ShoppingCart} active={!isServices} accent="#07843D" />
      <Item mode="services" label="Services" Icon={Wrench} active={isServices} accent={COLORS.service} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 3,
    borderWidth: 1,
    borderColor: '#E3EBE6',
    shadowColor: '#14201A',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  item: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 9,
    borderRadius: 20,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  compactWrap: {
    backgroundColor: '#F0F7F3',
    borderRadius: 13,
    padding: 2,
    shadowOpacity: 0,
    elevation: 0,
  },
  compactItem: {
    minHeight: 44,
    borderRadius: 10,
    gap: 4,
    paddingVertical: 0,
    paddingHorizontal: 3,
  },
  compactLabel: { fontSize: 12 },
  label: { ...FONTS.bold, fontSize: 13, color: '#65736B' },
});
