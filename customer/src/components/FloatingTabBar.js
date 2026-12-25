import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { Home, LayoutGrid, Package, Wrench, User } from 'lucide-react-native';
import { showLoginPrompt } from '../store/slices/authSlice';
import { setActiveGroup } from '../store/slices/themeSlice';
import { useCatalogMode } from './ProductsServicesToggle';
import { COLORS } from '../constants/theme';

// Give focused actions and transactional screens the full viewport.
const HIDE_ON = ['Cart', 'ProductDetail', 'Checkout', 'Payment', 'PaymentPending', 'OrderConfirmation', 'ServiceRequest', 'ServiceConfirmation', 'AddAddress', 'Review', 'OrderTracking'];

const ITEMS = [
  { key: 'home', label: 'Home', Icon: Home, route: 'HomeTab' },
  { key: 'categories', label: 'Categories', Icon: LayoutGrid, route: 'CategoriesTab' },
  { key: 'orders', label: 'Orders', Icon: Package, route: 'OrdersTab' },
  { key: 'services', label: 'Services', Icon: Wrench, route: 'HomeTab' },
  { key: 'profile', label: 'Profile', Icon: User, route: 'ProfileTab' },
];

/** Rounded floating pill bottom navigation (design: white pill, filled accent for the active tab). */
export default function FloatingTabBar({ state, navigation }) {
  useCustomerLanguage();
  const dispatch = useDispatch();
  const insets = useSafeAreaInsets();
  const { session } = useSelector((s) => s.auth);
  const { isServices, serviceGroups, productGroups } = useCatalogMode();
  const focusedRoute = state.routes[state.index]?.name;
  const nestedRoute = getFocusedRouteNameFromRoute(state.routes[state.index]);
  if (focusedRoute === 'CartTab' || HIDE_ON.includes(nestedRoute)) return null;

  const isActive = (it) => {
    if (it.key === 'services') return focusedRoute === 'HomeTab' && isServices;
    if (it.key === 'home') return focusedRoute === 'HomeTab' && !isServices;
    return focusedRoute === it.route;
  };

  const onPress = (it) => {
    if (it.key === 'orders' && !session) {
      dispatch(showLoginPrompt({ message: translate("Sign in to view your orders.") }));
      return;
    }
    if (it.key === 'profile' && !session) {
      dispatch(showLoginPrompt({ message: translate("Sign in to view your profile.") }));
      return;
    }
    if (isActive(it) && (it.key === 'home' || it.key === 'services')) {
      const event = navigation.emit({
        type: 'tabPress',
        target: state.routes[state.index].key,
        canPreventDefault: true,
      });
      if (event.defaultPrevented) return;
    }
    if (it.key === 'services') {
      if (serviceGroups[0]) dispatch(setActiveGroup(serviceGroups[0].id));
      navigation.navigate('HomeTab', { screen: 'ServiceCategories' });
      return;
    }
    if (it.key === 'home') {
      if (isServices && productGroups[0]) dispatch(setActiveGroup(productGroups[0].id));
      navigation.navigate('HomeTab', { screen: 'Home' });
      return;
    }
    if (it.key === 'orders') return navigation.navigate('OrdersTab', { screen: 'Orders' });
    navigation.navigate(it.route);
  };

  return (
    <View style={[styles.outer, { paddingBottom: Math.max(insets.bottom, 10), pointerEvents: 'box-none' }]}>
      <View style={styles.pill}>
        {ITEMS.map((it) => {
          const active = isActive(it);
          const accent = it.key === 'services' ? COLORS.service : '#07843D';
          return (
            <TouchableOpacity
              key={it.key}
              onPress={() => onPress(it)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={translate(it.label)}
              accessibilityState={{ selected: active }}
              style={[styles.item, active && { backgroundColor: accent }]}
            >
              <it.Icon size={20} strokeWidth={active ? 2.4 : 2} color={active ? '#fff' : '#65736B'} />
              {active && <Text style={styles.label}>{translate(it.label)}</Text>}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flexShrink: 0, alignItems: 'center', paddingHorizontal: 14, paddingTop: 4, backgroundColor: COLORS.surface },
  pill: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    width: '100%', maxWidth: 520, height: 66, borderRadius: 33, paddingHorizontal: 8,
    backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.borderLight,
    shadowColor: '#14201A', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 10,
  },
  item: {
    minHeight: 48, minWidth: 40, flexShrink: 1, paddingHorizontal: 8, borderRadius: 24, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 6,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  label: { flexShrink: 1, textAlign: 'center', color: '#fff', fontSize: 12, fontWeight: '700' },
});
