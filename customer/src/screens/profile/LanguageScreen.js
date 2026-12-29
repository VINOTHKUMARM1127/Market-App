import React from 'react';
import { useLanguage, setLanguage } from '../../lib/language';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useSelector } from 'react-redux';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function LanguageScreen() {
  const activeColor = useSelector(selectActiveColor);
  const { selected, t } = useLanguage();
  const [saveFailed, setSaveFailed] = React.useState(false);
  async function choose(code) {
    try {
      await setLanguage(code);
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }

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
            onPress={() => choose(lang.code)}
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

      {saveFailed ? <Text accessibilityRole="alert" style={styles.note}>
        {t("Could not save the language. Select it again to retry.")}
      </Text> : <Text style={styles.note}>
        {selected === 'ta' ? 'மொழித் தேர்வு இந்தச் சாதனத்தில் சேமிக்கப்படும்.' : 'Your language choice is saved on this device.'}
      </Text>}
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
