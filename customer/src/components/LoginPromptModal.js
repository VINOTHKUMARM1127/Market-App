import { translate, useLanguage as useCustomerLanguage } from '../lib/language';
import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, Platform, Pressable } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { hideLoginPrompt } from '../store/slices/authSlice';
import { COLORS, SPACING, RADIUS, FONTS } from '../constants/theme';
import { LogIn } from 'lucide-react-native';

export default function LoginPromptModal({ navigation }) {
  useCustomerLanguage();
  const dispatch = useDispatch();
  const { loginPrompt } = useSelector((state) => state.auth);

  if (!loginPrompt?.visible) return null;

  const handleSignIn = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
      sessionStorage.setItem('door2life_redirect', window.location.pathname);
    }
    dispatch(hideLoginPrompt());
    const nav = navigation?.current || navigation;
    nav?.navigate?.('Login');
  };

  const handleClose = () => {
    dispatch(hideLoginPrompt());
  };

  return (
    <Modal
      transparent
      animationType="fade"
      visible={loginPrompt.visible}
      onRequestClose={handleClose}
    >
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <Pressable style={styles.card} onPress={(e) => Platform.OS === 'web' ? e.stopPropagation() : undefined}>
          <View style={styles.iconCircle}>
            <LogIn size={26} color={COLORS.brand} />
          </View>
          <Text style={styles.title}>{translate("Sign in to continue")}</Text>
          <Text style={styles.message}>{loginPrompt.message || translate("Sign in to access this feature.")}</Text>
          
          <View style={styles.buttons}>
            <TouchableOpacity style={styles.signInBtn} onPress={handleSignIn} activeOpacity={0.8}>
              <Text style={styles.signInBtnText}>{translate("Sign In")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelBtn} onPress={handleClose} activeOpacity={0.8}>
              <Text style={styles.cancelBtnText}>{translate("Continue browsing")}</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.surfaceLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  title: {
    ...FONTS.h3,
    fontSize: 18,
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
    textAlign: 'center',
  },
  message: {
    ...FONTS.regular,
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: SPACING.xl,
    lineHeight: 20,
  },
  buttons: {
    width: '100%',
    gap: SPACING.sm,
  },
  signInBtn: {
    backgroundColor: COLORS.brand,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  signInBtnText: {
    ...FONTS.semibold,
    color: COLORS.white,
    fontSize: 15,
  },
  cancelBtn: {
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    backgroundColor: COLORS.surfaceLight,
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  cancelBtnText: {
    ...FONTS.medium,
    color: COLORS.textSecondary,
    fontSize: 14,
  },
});
