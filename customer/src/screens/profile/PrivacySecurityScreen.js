import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { policyTitles } from './PolicyScreen';

export default function PrivacySecurityScreen({ navigation }) {
  useCustomerLanguage();
  const links = [...Object.entries(policyTitles), ['Contact', 'Contact support']];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>{translate("Privacy & Security")}</Text>
      <View style={styles.links}>
        {links.map(([route, title]) => (
          <TouchableOpacity key={route} style={styles.link} accessibilityRole="button" onPress={() => navigation.navigate(route)}>
            <Text style={styles.label}>{translate(title)}</Text>
            <ChevronRight size={18} color={COLORS.textSecondary} />
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: SPACING.xl },
  title: { ...FONTS.h1, marginBottom: SPACING.xl },
  links: { gap: SPACING.sm },
  link: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: SPACING.lg, borderRadius: RADIUS.md, backgroundColor: COLORS.surface },
  label: { ...FONTS.medium, color: COLORS.textPrimary },
});
