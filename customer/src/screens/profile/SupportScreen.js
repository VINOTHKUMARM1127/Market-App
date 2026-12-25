import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Linking, StyleSheet, Platform } from 'react-native';
import { withTimeout } from '../../lib/fetchWithTimeout';
import supabase from '../../lib/supabase';
import { Phone, MessageCircle, Mail } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function SupportScreen() {
  useCustomerLanguage();
  const [supportInfo, setSupportInfo] = useState({ phone: '', email: '', whatsapp: '' });
  const [loading, setLoading] = useState(true);

  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(false);
    async function load() {
      try {
        const { data, error } = await withTimeout(supabase.from('app_settings').select('key, value')
          .in('key', ['support_phone', 'support_email', 'support_whatsapp']));
        if (error) throw error;
        if (!active) return;
        const info = {};
        const placeholders = new Set(['+91-XXXXXXXXXX', 'support@maket.app']);
        (data || []).forEach(item => {
          if (typeof item.value !== 'string' || !item.value.trim() || placeholders.has(item.value.trim())) return;
          if (item.key === 'support_phone') info.phone = item.value;
          if (item.key === 'support_email') info.email = item.value;
          if (item.key === 'support_whatsapp') info.whatsapp = item.value;
        });
        setSupportInfo(info);
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [attempt]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <Text style={styles.title}>{translate("How can we help?")}</Text>
      <Text style={styles.subtitle}>{translate("Our support team is ready to assist you.")}</Text>

      {loading && <SkeletonRegion label={translate("Loading support options")}>
        <View style={styles.options}>
          <SkeletonRows count={2} renderRow={() => (
            <View style={styles.card}>
              <SkeletonBlock width={32} height={32} radius={8} style={styles.icon} />
              <View style={styles.info}><SkeletonLine width={91} height={12} style={{ marginBottom: 2 }} /><SkeletonLine width="61%" /></View>
            </View>
          )} />
        </View>
      </SkeletonRegion>}
      <View style={styles.options}>
        {supportInfo.phone ? (
          <TouchableOpacity style={styles.card} onPress={() => Linking.openURL(`tel:${supportInfo.phone}`)}>
            <Phone size={32} color={COLORS.brand} style={styles.icon} />
            <View style={styles.info}>
              <Text style={styles.label}>{translate("Call Us")}</Text>
              <Text style={styles.value}>{supportInfo.phone}</Text>
            </View>
          </TouchableOpacity>
        ) : null}

        {supportInfo.whatsapp ? (
          <TouchableOpacity style={styles.card} onPress={() => Linking.openURL(Platform.OS === 'web' ? `https://wa.me/${supportInfo.whatsapp}` : `whatsapp://send?phone=${supportInfo.whatsapp}`)}>
            <MessageCircle size={32} color={COLORS.brand} style={styles.icon} />
            <View style={styles.info}>
              <Text style={styles.label}>WhatsApp</Text>
              <Text style={styles.value}>{supportInfo.whatsapp}</Text>
            </View>
          </TouchableOpacity>
        ) : null}

        {supportInfo.email ? (
          <TouchableOpacity style={styles.card} onPress={() => Linking.openURL(`mailto:${supportInfo.email}`)}>
            <Mail size={32} color={COLORS.brand} style={styles.icon} />
            <View style={styles.info}>
              <Text style={styles.label}>{translate("Email Us")}</Text>
              <Text style={styles.value}>{supportInfo.email}</Text>
            </View>
          </TouchableOpacity>
        ) : null}
      </View>

      {loadError && <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt(attempt + 1)}>
        <Text accessibilityRole="alert" style={[styles.emptyText, { color: COLORS.danger }]}>{translate("Could not load support options. Tap to retry.")}</Text>
      </TouchableOpacity>}
      {!loading && !loadError && (!supportInfo.phone && !supportInfo.email && !supportInfo.whatsapp) && (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>{translate("Placeholder for the owner. Add the missing support contact details.")}</Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.xl },
  title: { ...FONTS.h1, marginBottom: 4 },
  subtitle: { ...FONTS.regular, color: COLORS.textSecondary, marginBottom: SPACING.xxl },
  options: { gap: SPACING.md },
  card: { flexDirection: 'row', alignItems: 'center', padding: SPACING.xl, backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md },
  icon: { marginRight: SPACING.lg },
  info: { flex: 1 },
  label: { ...FONTS.semibold, fontSize: 16, marginBottom: 2 },
  value: { ...FONTS.regular, color: COLORS.textSecondary },
  empty: { padding: SPACING.xl, alignItems: 'center' },
  emptyText: { ...FONTS.caption, textAlign: 'center' },
});
