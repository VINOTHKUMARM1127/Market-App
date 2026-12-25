import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { selectGroups, selectSections, setActiveSection, setActiveGroup } from '../store/slices/themeSlice';
import { COLORS, FONTS } from '../constants/theme';
import { useResponsiveLayout, MAX_PAGE_WIDTH } from '../hooks/useResponsiveLayout';
import { isServiceGroup } from './ProductsServicesToggle';

const Link = ({ label, onPress }) => (
  <TouchableOpacity onPress={onPress} disabled={!onPress} style={Platform.OS === 'web' ? { cursor: onPress ? 'pointer' : 'default' } : null}>
    <Text style={styles.link}>{label}</Text>
  </TouchableOpacity>
);

/** 5-column site footer. Rendered at the end of the scroll content of the main browsing screens (web tablet/desktop only). */
export default function DesktopFooter() {
  useCustomerLanguage();
  const { showFooter, isDesktop, pagePadding } = useResponsiveLayout();
  const navigation = useNavigation();
  const dispatch = useDispatch();
  const groups = useSelector(selectGroups);
  const sections = useSelector(selectSections);
  if (!showFooter) return null;

  const openSection = (s) => {
    if (s.group_id) {
      dispatch(setActiveGroup(s.group_id));
    }
    dispatch(setActiveSection(s.id));
    navigation.navigate('Main', {
      screen: 'HomeTab',
      params: { screen: serviceGroupIds.has(s.group_id) ? 'ServiceCategories' : 'Category', params: { sectionId: s.id, name: s.name, id: s.id } },
    });
  };

  const openTab = (tabName, screenName, params) => {
    navigation.navigate('Main', {
      screen: tabName,
      params: screenName ? { screen: screenName, params } : params,
    });
  };

  // Derive products and services sections from Redux tree
  const serviceGroupIds = new Set(
    (groups || []).filter(isServiceGroup).map((g) => g.id)
  );

  const allSections = (sections && sections.length > 0)
    ? sections
    : (groups || []).flatMap((g) => (g.sections || []).map((s) => ({ ...s, group_id: s.group_id || g.id })));

  const seenProductIds = new Set();
  const productSections = (allSections || [])
    .filter((s) => {
      if (serviceGroupIds.has(s.group_id) || s.is_active === false) return false;
      if (seenProductIds.has(s.id)) return false;
      seenProductIds.add(s.id);
      return true;
    })
    .slice(0, 8);

  const seenServiceIds = new Set();
  const serviceSections = (allSections || [])
    .filter((s) => {
      if (!serviceGroupIds.has(s.group_id) || s.is_active === false) return false;
      if (seenServiceIds.has(s.id)) return false;
      seenServiceIds.add(s.id);
      return true;
    })
    .slice(0, 8);

  return (
    <View style={styles.wrap}>
      <View style={[styles.inner, { paddingHorizontal: pagePadding }]}>
        <View style={[styles.cols, !isDesktop && { flexWrap: 'wrap', gap: 32 }]}>
          <View style={[styles.col, { flex: isDesktop ? 1.5 : undefined, width: isDesktop ? undefined : '100%' }]}>
            <View style={styles.brandRow}>
              <Image source={require('../../assets/icon.png')} style={styles.logo} />
              <Text style={styles.brand}>Door2Life</Text>
            </View>
            <Text style={styles.blurb}>{translate("Groceries, fashion, electronics and trusted local services — delivered to your door.")}</Text>
          </View>
          <View style={styles.col}>
            <Text style={styles.head}>{translate("Shop")}</Text>
            {productSections.map((s) => <Link key={s.id} label={s.name} onPress={() => openSection(s)} />)}
          </View>
          <View style={styles.col}>
            <Text style={styles.head}>{translate("Services")}</Text>
            {serviceSections.map((s) => <Link key={s.id} label={s.name} onPress={() => openSection(s)} />)}
          </View>
          <View style={styles.col}>
            <Text style={styles.head}>{translate("Account")}</Text>
            <Link label={translate("Your orders")} onPress={() => openTab('OrdersTab', 'Orders')} />
            <Link label={translate("Cart")} onPress={() => openTab('CartTab', 'Cart')} />
            <Link label={translate("Wishlist")} onPress={() => navigation.navigate('Main', { screen: 'HomeTab', params: { screen: 'Wishlist' } })} />
            <Link label={translate("My Reviews")} onPress={() => openTab('ProfileTab', 'MyReviews')} />
            <Link label={translate("Profile")} onPress={() => openTab('ProfileTab', 'Profile')} />
          </View>
          <View style={styles.col}>
            <Text style={styles.head}>{translate("Help")}</Text>
            <Link label={translate("Contact")} onPress={() => openTab('ProfileTab', 'Contact')} />
            <Link label={translate("Privacy & security")} onPress={() => openTab('ProfileTab', 'PrivacySecurity')} />
          </View>
        </View>
        <View style={styles.bottom}>
          <Text style={styles.copy}>© {new Date().getFullYear()} {translate("Door2Life. All rights reserved.")}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', backgroundColor: '#F4FAF6', borderTopWidth: 1, borderTopColor: COLORS.borderLight, marginTop: 48, alignItems: 'center' },
  inner: { width: '100%', maxWidth: MAX_PAGE_WIDTH, paddingTop: 48, paddingBottom: 24 },
  cols: { flexDirection: 'row', gap: 40 },
  col: { flex: 1, gap: 12, minWidth: 140 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 36, height: 36, borderRadius: 10 },
  brand: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 22, letterSpacing: -0.5, color: COLORS.textPrimary },
  blurb: { ...FONTS.regular, fontSize: 14, lineHeight: 22, color: COLORS.textMuted, maxWidth: 320 },
  head: { ...FONTS.bold, fontSize: 15, marginBottom: 2 },
  link: { ...FONTS.regular, fontSize: 14, color: COLORS.textSecondary, lineHeight: 22 },
  bottom: { marginTop: 36, paddingTop: 20, borderTopWidth: 1, borderTopColor: COLORS.borderLight },
  copy: { ...FONTS.regular, fontSize: 13, color: COLORS.textMuted },
});
