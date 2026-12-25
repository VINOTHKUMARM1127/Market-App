import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { CheckCircle } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function ServiceConfirmationScreen({ route, navigation }) {
  useCustomerLanguage();
  const { requestId = '', serviceName = 'Service' } = route.params || {};
  const activeColor = COLORS.service;
  return (
    <View style={styles.container}>
      <CheckCircle size={88} color={COLORS.success} style={styles.successIcon} />
      <Text style={styles.title}>{translate("Request Submitted!")}</Text>
      <Text style={styles.subtitle}>{translate("We'll connect you with a")} {serviceName} {translate("provider shortly.")}</Text>
      <View style={styles.idBox}>
        <Text style={styles.idLabel}>{translate("Request ID")}</Text>
        <Text style={styles.idValue}>{requestId ? requestId.slice(0, 8).toUpperCase() : translate("CONFIRMED")}</Text>
      </View>
      <TouchableOpacity
        style={[styles.button, { backgroundColor: activeColor }]}
        onPress={() => navigation.navigate('OrdersTab', { screen: 'Orders', params: { serviceRequests: true } })}
        activeOpacity={0.7}
      >
        <Text style={styles.buttonText}>{translate("View My Requests")}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg, justifyContent: 'center', alignItems: 'center', padding: SPACING.xxl },
  successIcon: { marginBottom: SPACING.xl },
  title: { ...FONTS.h1, fontSize: 24, marginTop: SPACING.sm },
  subtitle: { ...FONTS.caption, fontSize: 14, textAlign: 'center', marginTop: SPACING.sm, lineHeight: 20 },
  idBox: { marginTop: SPACING.xxl, padding: SPACING.xl, backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.lg, alignItems: 'center', minWidth: 200 },
  idLabel: { ...FONTS.caption },
  idValue: { ...FONTS.bold, fontSize: 18, marginTop: 4, letterSpacing: 2 },
  button: { marginTop: SPACING.xxxl, paddingHorizontal: SPACING.xxxl, paddingVertical: 14, borderRadius: RADIUS.md, width: '100%', alignItems: 'center' },
  buttonText: { ...FONTS.semibold, color: COLORS.white, fontSize: 15 },
});
