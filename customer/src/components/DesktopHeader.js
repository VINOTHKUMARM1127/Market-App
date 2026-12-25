import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, Platform, Pressable, ScrollView } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import {
  selectActiveSectionId, selectGroups, selectActiveGroupId, selectSections, setActiveSection,
} from '../store/slices/themeSlice';
import { selectCartCount } from '../store/slices/cartSlice';
import { selectActiveStore } from '../store/slices/storeContextSlice';
import { selectWishlistIds } from '../store/slices/wishlistSlice';
import { COLORS, FONTS } from '../constants/theme';
import { Search, ShoppingCart, Package, User, Heart, Store, ChevronDown, LayoutGrid, Bell } from 'lucide-react-native';
import ProductsServicesToggle, { isServiceGroup } from './ProductsServicesToggle';
import { useResponsiveLayout, MAX_PAGE_WIDTH } from '../hooks/useResponsiveLayout';

const isWeb = Platform.OS === 'web';
const webCursor = isWeb ? { cursor: 'pointer' } : {};

const IconButton = ({ icon: Icon, label, active, accent, badge, onPress }) => {
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => isWeb && setHover(true)}
      onHoverOut={() => isWeb && setHover(false)}
      accessibilityLabel={label}
      style={[styles.iconBtn, (active || hover) && { backgroundColor: accent + '14', borderColor: accent + '55' }, webCursor]}
    >
      <Icon size={21} color={active || hover ? accent : COLORS.textPrimary} strokeWidth={2} />
      {badge > 0 && (
        <View style={[styles.badge, { backgroundColor: accent }]}>
          <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      )}
    </Pressable>
  );
};

export default function DesktopHeader({ currentRouteName = 'HomeTab', navigation }) {
  useCustomerLanguage();
  const dispatch = useDispatch();
  const { isDesktop } = useResponsiveLayout();
  const cartCount = useSelector(selectCartCount);
  const wishlistIds = useSelector(selectWishlistIds);
  const groups = useSelector(selectGroups);
  const sections = useSelector(selectSections);
  const activeGroupId = useSelector(selectActiveGroupId);
  const activeSectionId = useSelector(selectActiveSectionId);
  const activeStore = useSelector(selectActiveStore);
  const { session, profile } = useSelector((state) => state.auth);

  const activeGroup = groups.find((g) => g.id === activeGroupId);
  const servicesMode = isServiceGroup(activeGroup);
  const accent = servicesMode ? COLORS.service : COLORS.brand;

  // L1 canonical product order
  const CANONICAL_ORDER = [
    'Grocery & Essentials',
    'Fashion & Lifestyle',
    'Electronics & Appliances',
    'Home & Living',
    'Food & Dining',
    'Baby & Kids',
    'Automotive',
  ];

  // L1 bar: every section of the groups for the current mode (Products or Services)
  const rawL1 = groups
    .filter((g) => isServiceGroup(g) === servicesMode)
    .flatMap((g) => (g.sections || sections.filter((s) => s.group_id === g.id)))
    .filter((s) => s.is_active !== false);

  // Deduplicate and sort by canonical order for products
  const seenIds = new Set();
  const l1 = rawL1
    .filter((s) => {
      if (seenIds.has(s.id)) return false;
      seenIds.add(s.id);
      return true;
    })
    .sort((a, b) => {
      if (servicesMode) return (a.sort_order || 0) - (b.sort_order || 0);
      const idxA = CANONICAL_ORDER.indexOf(a.name);
      const idxB = CANONICAL_ORDER.indexOf(b.name);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return (a.sort_order || 0) - (b.sort_order || 0);
    });

  const nav = () => navigation?.current || navigation;
  const go = (tabName, screenName, params) => {
    const n = nav();
    if (!n) return;
    n.navigate('Main', { screen: tabName, params: screenName ? { screen: screenName, params } : undefined });
  };

  const handleSignIn = () => {
    if (isWeb && typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem('door2life_redirect', window.location.pathname);
    }
    nav()?.navigate('Login');
  };

  const requireSession = (fn) => (session ? fn() : handleSignIn());
  const initial = (profile?.name || profile?.email || 'U').trim().charAt(0).toUpperCase();

  const isHomeRoute = currentRouteName === 'Home' || currentRouteName === 'HomeTab';
  const isCategoryRoute = currentRouteName === 'Category';
  const isAllCategoriesRoute = currentRouteName === 'AllCategories' || currentRouteName === 'CategoriesTab';

  return (
    <View style={styles.header}>
      <View style={styles.mainBar}>
        <View style={[styles.mainInner, !isDesktop && { paddingHorizontal: 24, gap: 12 }]}>
          <TouchableOpacity
            style={styles.brand}
            onPress={() => {
              dispatch(setActiveSection(null));
              go('HomeTab', 'Home');
            }}
            accessibilityLabel={translate("Door2Life home")}
          >
            <Image source={require('../../assets/icon.png')} style={styles.logo} resizeMode="cover" />
            {isDesktop && (
              <View>
                <Text style={styles.brandText}>Door2Life</Text>
              </View>
            )}
          </TouchableOpacity>

          <ProductsServicesToggle onMode={mode => go('HomeTab', mode === 'services' ? 'ServiceCategories' : 'Home')} style={styles.toggle} />

          {isDesktop && !servicesMode && (
            <View style={styles.storeLocationGroup}>
              <TouchableOpacity
                style={[styles.storePill, webCursor]}
                onPress={() => go('HomeTab', 'Search', { initialMode: 'stores' })}
                accessibilityLabel={translate("Choose store")}
              >
                <Store size={18} color={COLORS.brand} strokeWidth={2.1} />
                <View>
                  <Text style={styles.storeLabel}>{translate("Shopping from")}</Text>
                  <Text style={styles.storeName} numberOfLines={1}>{activeStore?.name || 'Door2Life'}</Text>
                </View>
                <ChevronDown size={14} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity
            style={[styles.search, webCursor]}
            onPress={() => go('HomeTab', servicesMode ? 'ServiceCategories' : 'Search', { sectionId: activeSectionId })}
            activeOpacity={0.85}
            accessibilityLabel={translate("Search")}
          >
            <Search size={20} color={COLORS.textMuted} />
            <Text style={styles.searchText} numberOfLines={1}>
              {servicesMode ? translate("Search for services...") : translate("Search for products, brands and more...")}
            </Text>
          </TouchableOpacity>

          <View style={styles.actions}>
            <IconButton icon={Package} label={translate("Orders")} accent={accent} active={currentRouteName === 'OrdersTab' || currentRouteName === 'Orders'}
              onPress={() => requireSession(() => go('OrdersTab', 'Orders'))} />
            {isDesktop && (
              <IconButton icon={Heart} label={translate("Wishlist")} accent={accent} badge={wishlistIds?.length || 0}
                active={currentRouteName === 'Wishlist'} onPress={() => requireSession(() => go('HomeTab', 'Wishlist'))} />
            )}
            {isDesktop && session && (
              <IconButton icon={Bell} label={translate("Notifications")} accent={accent}
                onPress={() => go('OrdersTab', 'Notifications')} />
            )}
            {!servicesMode && (
              <IconButton icon={ShoppingCart} label={translate("Cart")} accent={accent} badge={cartCount}
                active={currentRouteName === 'CartTab' || currentRouteName === 'Cart'} onPress={() => go('CartTab', 'Cart')} />
            )}
            {session ? (
              <TouchableOpacity
                style={[styles.avatar, { backgroundColor: accent }, webCursor]}
                onPress={() => go('ProfileTab', 'Profile')}
                accessibilityLabel={translate("Profile")}
              >
                <Text style={styles.avatarText}>{initial}</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={[styles.signIn, { backgroundColor: accent }, webCursor]} onPress={handleSignIn} activeOpacity={0.85}>
                <User size={17} color="#fff" strokeWidth={2.2} />
                <Text style={styles.signInText}>{translate("Sign in")}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>

      {/* L1 category bar */}
      <View style={styles.catBar}>
        <View style={[styles.catInner, !isDesktop && { paddingHorizontal: 24 }]}>
          <TouchableOpacity
            style={[
              styles.allBtn,
              webCursor,
              isAllCategoriesRoute || (isHomeRoute && !activeSectionId)
                ? { backgroundColor: accent }
                : { backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#D1E6D9' }
            ]}
            onPress={() => go('CategoriesTab', 'AllCategories')}
            accessibilityLabel={translate("All categories")}
          >
            <LayoutGrid size={16} color={isAllCategoriesRoute || (isHomeRoute && !activeSectionId) ? '#fff' : accent} strokeWidth={2.2} />
            <Text style={[styles.allBtnText, !(isAllCategoriesRoute || (isHomeRoute && !activeSectionId)) && { color: accent }]}>{translate("All categories")} </Text>
          </TouchableOpacity>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catScroll}>
            {l1.map((s) => {
              const active = isCategoryRoute && activeSectionId === s.id;
              return (
                <TouchableOpacity
                  key={s.id}
                  onPress={() => {
                    dispatch(setActiveSection(s.id));
                    go('HomeTab', servicesMode ? 'ServiceCategories' : 'Category', { sectionId: s.id, name: s.name, id: s.id });
                  }}
                  style={[styles.catItem, webCursor]}
                  accessibilityRole="link"
                >
                  <Text style={[styles.catText, active && { color: accent, ...FONTS.bold }]} numberOfLines={1}>
                    {s.name}
                  </Text>
                  {active && <View style={[styles.catUnderline, { backgroundColor: accent }]} />}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    zIndex: 100,
    ...(isWeb ? { position: 'relative' } : {}),
  },
  mainBar: { width: '100%', alignItems: 'center' },
  mainInner: {
    width: '100%', maxWidth: MAX_PAGE_WIDTH, height: 84, flexDirection: 'row', alignItems: 'center',
    gap: 20, paddingHorizontal: 48,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  logo: { width: 42, height: 42, borderRadius: 12 },
  brandText: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 27, letterSpacing: -0.8, color: COLORS.textPrimary },
  toggle: { borderRadius: 19, minWidth: 250 },
  storePill: {
    flexDirection: 'row', alignItems: 'center', gap: 12, height: 54, paddingHorizontal: 16,
    borderRadius: 16, borderWidth: 1, borderColor: COLORS.borderLight, backgroundColor: '#fff', maxWidth: 230,
  },
  storeLabel: { ...FONTS.regular, fontSize: 12, lineHeight: 16, color: COLORS.textMuted },
  storeName: { ...FONTS.bold, fontSize: 14, lineHeight: 18, maxWidth: 120 },
  search: {
    flex: 1, minWidth: 160, maxWidth: 640, height: 54, borderRadius: 16, borderWidth: 1.5,
    borderColor: COLORS.borderLight, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center',
    gap: 12, paddingHorizontal: 16,
  },
  searchText: { ...FONTS.regular, fontSize: 15, color: COLORS.textMuted, flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginLeft: 'auto' },
  iconBtn: {
    width: 48, height: 48, borderRadius: 16, borderWidth: 1, borderColor: COLORS.borderLight, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center',
  },
  badge: {
    position: 'absolute', top: -6, right: -6, minWidth: 20, height: 20, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, borderWidth: 2, borderColor: '#fff',
  },
  badgeText: { color: '#fff', fontSize: 11, fontFamily: 'PlusJakartaSans_700Bold', lineHeight: 14 },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 18, fontFamily: 'PlusJakartaSans_700Bold' },
  signIn: {
    height: 48, paddingHorizontal: 20, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 8,
  },
  signInText: { color: '#fff', fontSize: 15, fontFamily: 'PlusJakartaSans_700Bold' },

  catBar: { width: '100%', alignItems: 'center', borderTopWidth: 1, borderTopColor: COLORS.borderLight },
  catInner: {
    width: '100%', maxWidth: MAX_PAGE_WIDTH, height: 52, flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 48, gap: 8,
  },
  allBtn: {
    height: 38, paddingHorizontal: 16, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 8,
    marginRight: 8,
  },
  allBtnText: { color: '#fff', fontSize: 14, fontFamily: 'PlusJakartaSans_700Bold' },
  catScroll: { alignItems: 'center', gap: 4 },
  catItem: { height: 52, paddingHorizontal: 14, justifyContent: 'center' },
  catText: { ...FONTS.semibold, fontSize: 14.5, color: COLORS.textSecondary },
  catUnderline: { position: 'absolute', left: 14, right: 14, bottom: 0, height: 3, borderRadius: 2 },
});
