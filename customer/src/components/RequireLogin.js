import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';
import { Lock } from 'lucide-react-native';

export default function RequireLogin({ children }) {
  useCustomerLanguage();
  const { session } = useSelector((state) => state.auth);
  const navigation = useNavigation();

  if (!session) {
    const handleSignIn = () => {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
        sessionStorage.setItem('door2life_redirect', window.location.pathname);
      }
      navigation.navigate('Login');
    };

    return (
      <View style={styles.container}>
        <View style={styles.iconCircle}>
          <Lock size={32} color={COLORS.brand} />
        </View>
        <Text style={styles.text}>{translate("Please sign in to continue")}</Text>
        <TouchableOpacity style={styles.signInBtn} onPress={handleSignIn} activeOpacity={0.8}>
          <Text style={styles.signInBtnText}>{translate("Sign In")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return children || null;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
    backgroundColor: COLORS.bg,
    minHeight: 300,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.surfaceLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.lg,
  },
  text: {
    ...FONTS.semibold,
    fontSize: 16,
    color: COLORS.textPrimary,
    marginBottom: SPACING.xl,
    textAlign: 'center',
  },
  signInBtn: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  signInBtnText: {
    ...FONTS.semibold,
    color: COLORS.white,
    fontSize: 14,
  },
});
