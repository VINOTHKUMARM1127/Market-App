import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, Linking, StyleSheet } from 'react-native';
import { Shield, FileText, Lock, AlertTriangle, ExternalLink, Headset } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

const PRIVACY_POLICY_URL = 'https://door2life.in/privacy';
const TERMS_URL = 'https://door2life.in/terms';

export default function PrivacySecurityScreen({ navigation }) {
  const { isDesktop } = useResponsiveLayout();

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.scroll, isDesktop && styles.desktopScroll]}>
      <View style={[isDesktop && styles.desktopContent]}>
        <Text style={styles.title}>Privacy & Security</Text>
        <Text style={styles.subtitle}>We take your privacy and data security seriously.</Text>

        <View style={styles.section}>
          <View style={styles.card}>
            <View style={styles.iconBox}>
              <Shield size={24} color={COLORS.brand} />
            </View>
            <View style={styles.cardInfo}>
              <Text style={styles.cardTitle}>Data Collection</Text>
              <Text style={styles.cardDesc}>
                We collect your phone number, email, and location to provide delivery and home services. We do not sell your personal data to third parties.
              </Text>
            </View>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Documents</Text>
        <View style={styles.options}>
          <TouchableOpacity style={styles.optionRow} onPress={() => Linking.openURL(PRIVACY_POLICY_URL)}>
            <Lock size={20} color={COLORS.textSecondary} style={styles.optionIcon} />
            <Text style={styles.optionLabel}>Privacy Policy</Text>
            <ExternalLink size={16} color={COLORS.textMuted} />
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity style={styles.optionRow} onPress={() => Linking.openURL(TERMS_URL)}>
            <FileText size={20} color={COLORS.textSecondary} style={styles.optionIcon} />
            <Text style={styles.optionLabel}>Terms of Service</Text>
            <ExternalLink size={16} color={COLORS.textMuted} />
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionTitle}>Account Actions</Text>
        <View style={[styles.options, { borderColor: COLORS.danger + '40' }]}>
          <TouchableOpacity style={styles.optionRow} onPress={() => navigation.navigate('Support')}>
            <AlertTriangle size={20} color={COLORS.danger} style={styles.optionIcon} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionLabel, { color: COLORS.danger }]}>Request Account Deletion</Text>
              <Text style={styles.dangerDesc}>To delete your account and remove your data, please contact our support team.</Text>
            </View>
            <Headset size={16} color={COLORS.danger} />
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.xl },
  desktopScroll: { alignItems: 'center', paddingVertical: SPACING.xxxl },
  desktopContent: { width: '100%', maxWidth: 600 },
  title: { ...FONTS.h1, marginBottom: 4 },
  subtitle: { ...FONTS.regular, color: COLORS.textSecondary, marginBottom: SPACING.xxl },
  section: { marginBottom: SPACING.xl },
  sectionTitle: { ...FONTS.medium, fontSize: 13, color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: SPACING.sm, marginLeft: 4 },
  card: { flexDirection: 'row', padding: SPACING.xl, backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md },
  iconBox: { marginRight: SPACING.lg },
  cardInfo: { flex: 1 },
  cardTitle: { ...FONTS.semibold, fontSize: 16, marginBottom: 4 },
  cardDesc: { ...FONTS.regular, color: COLORS.textSecondary, fontSize: 13, lineHeight: 20 },
  options: { backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, marginBottom: SPACING.xl, borderWidth: 1, borderColor: 'transparent' },
  optionRow: { flexDirection: 'row', alignItems: 'center', padding: SPACING.lg },
  optionIcon: { marginRight: SPACING.md },
  optionLabel: { ...FONTS.medium, flex: 1, fontSize: 15 },
  divider: { height: 1, backgroundColor: COLORS.borderLight, marginLeft: 52 },
  dangerDesc: { ...FONTS.caption, color: COLORS.danger, marginTop: 2, opacity: 0.8 }
});
