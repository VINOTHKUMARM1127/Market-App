import React from 'react';
import { useLanguage, setLanguage } from '../../lib/language';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useSelector } from 'react-redux';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function LanguageScreen() {
  const activeColor = useSelector(selectActiveColor);
  const { selected, t } = useLanguage();

  const languages = [
    { code: 'en', name: 'English', native: 'English' },
    { code: 'ta', name: 'Tamil', native: 'தமிழ்' },
    // Expand as needed
  ];

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t('Select Language')}</Text>

      <View style={styles.list}>
        {languages.map((lang) => (
          <TouchableOpacity
            key={lang.code}
            style={[styles.card, selected === lang.code && { borderColor: activeColor }]}
            onPress={() => setLanguage(lang.code)}
            activeOpacity={0.7}
          >
            <View style={styles.info}>
              <Text style={styles.native}>{lang.native}</Text>
              <Text style={styles.name}>{lang.name}</Text>
            </View>
            <View style={[styles.radio, selected === lang.code && { borderColor: activeColor }]}>
              {selected === lang.code && <View style={[styles.radioDot, { backgroundColor: activeColor }]} />}
            </View>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.note}>
        {selected === 'ta' ? 'வழிசெலுத்தலும் சுயவிவரமும் தமிழில் கிடைக்கும். சில பகுதிகள் ஆங்கிலத்தில் உள்ளன.'
          : 'Tamil is available for navigation and profile controls. Some screens remain in English.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg, padding: SPACING.xl },
  title: { ...FONTS.h2, marginBottom: SPACING.xl },
  list: { gap: SPACING.md },
  card: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: SPACING.xl, backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, borderWidth: 2, borderColor: 'transparent' },
  info: { flex: 1 },
  native: { ...FONTS.semibold, fontSize: 18, marginBottom: 2 },
  name: { ...FONTS.regular, color: COLORS.textSecondary },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: COLORS.textMuted, justifyContent: 'center', alignItems: 'center' },
  radioDot: { width: 12, height: 12, borderRadius: 6 },
  note: { ...FONTS.caption, color: COLORS.textMuted, marginTop: SPACING.xxl, textAlign: 'center', lineHeight: 20 },
});
