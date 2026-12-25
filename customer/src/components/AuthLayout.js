import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ShoppingBag, Wrench, ShieldCheck } from 'lucide-react-native';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';
import { COLORS, FONTS } from '../constants/theme';

const POINTS = [
  { Icon: ShoppingBag, text: 'Groceries, fashion & electronics delivered to your door' },
  { Icon: Wrench, text: 'Book trusted local services in a few taps' },
  { Icon: ShieldCheck, text: 'Secure sign-in with a one-time code' },
];

/**
 * Split-screen wrapper for Login / OTP on web tablet & desktop: brand panel on the left, form on the right.
 * On mobile it renders the children untouched.
 */
export default function AuthLayout({ children }) {
  useCustomerLanguage();
  const { showDesktopHeader, isDesktop } = useResponsiveLayout();
  if (!showDesktopHeader) return children;
  return (
    <View style={styles.row}>
      {isDesktop && (
        <LinearGradient colors={['#DDF3E4', '#F6FBF8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.art}>
          <View style={styles.brandRow}>
            <Image source={require('../../assets/icon.png')} style={styles.logo} />
            <Text style={styles.brand}>Door2Life</Text>
          </View>
          <Text style={styles.headline}>{translate("Everything you need,")}{'\n'}{translate("delivered to your door.")}</Text>
          <View style={{ gap: 18, marginTop: 36 }}>
            {POINTS.map(({ Icon, text }) => (
              <View key={text} style={styles.point}>
                <View style={styles.pointIcon}><Icon size={22} color={COLORS.brand} strokeWidth={2} /></View>
                <Text style={styles.pointText}>{translate(text)}</Text>
              </View>
            ))}
          </View>
        </LinearGradient>
      )}
      <View style={styles.formSide}>
        <View style={styles.formCard}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', backgroundColor: '#fff' },
  art: { flex: 1, justifyContent: 'center', paddingHorizontal: 72 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 40 },
  logo: { width: 48, height: 48, borderRadius: 14 },
  brand: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 32, letterSpacing: -0.8, color: COLORS.textPrimary },
  headline: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 44, lineHeight: 52, letterSpacing: -1, color: COLORS.textPrimary },
  point: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  pointIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  pointText: { ...FONTS.medium, fontSize: 17, lineHeight: 24, color: COLORS.textSecondary, flex: 1 },
  formSide: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  formCard: { width: '100%', maxWidth: 480, minHeight: 460, justifyContent: 'center' },
});
