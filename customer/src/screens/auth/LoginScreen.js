import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator, ScrollView, Image,
} from 'react-native';
import { showAlert } from '../../lib/alert';
import { emailOtpErrorMessage } from '../../lib/emailOtp';
import supabase from '../../lib/supabase';
import * as WebBrowser from 'expo-web-browser';
import { nativeCallback, redirectUrl, processCallback } from '../../lib/oauth';
import { ShoppingCart, X } from 'lucide-react-native';

WebBrowser.maybeCompleteAuthSession();
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import AuthLayout from '../../components/AuthLayout';

export default function LoginScreen({ navigation }) {
  useCustomerLanguage();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleEmailOtp() {
    if (loading) return;
    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      showAlert(translate("Invalid email"), translate("Enter a valid email address."));
      return;
    }
    setLoading(true);
    try {
      // World-guard: check if this email belongs to a business-world account
      const { data: conflictMsg, error: conflictErr } = await supabase.rpc('check_email_conflict', {
        p_email: address,
        p_attempted_role: 'customer',
      });

      if (conflictErr && conflictErr.code !== 'PGRST202') throw conflictErr;
      if (conflictMsg) {
        showAlert(translate("Account Conflict"), conflictMsg, [
          { text: translate("OK"), onPress: () => setEmail('') },
        ]);
        setLoading(false);
        return; // Do NOT send OTP
      }

      const { error } = await supabase.auth.signInWithOtp({ email: address });
      if (error) throw error;
      navigation.navigate('Otp', { email: address });
    } catch (err) {
      showAlert(translate("Could not request a code"), emailOtpErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }



  async function handleGoogleLogin() {
    if (loading) return;
    setLoading(true);
    try {
      const web = Platform.OS === 'web';
      const redirectTo = web ? redirectUrl(window.location.origin, __DEV__) : nativeCallback;
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google', options: { redirectTo, skipBrowserRedirect: !web },
      });
      if (error) throw error;
      if (web) return;
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== 'success') return;
      const task = processCallback(result.url, redirectTo, code => supabase.auth.exchangeCodeForSession(code),
        message => showAlert(translate("Google Login Error"), translate(message)));
      if (!task) throw Error(translate("Google sign-in did not return a code. Please try again."));
      await task;
    } catch (error) {
      showAlert(translate("Google Login Error"), translate(error.message));
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <AuthLayout>
      <TouchableOpacity
        style={styles.closeBtn}
        onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Main'))}
        accessibilityLabel={translate("Close")}
        activeOpacity={0.7}
      >
        <X size={22} color={COLORS.textPrimary} />
      </TouchableOpacity>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Image source={require('../../../assets/icon.png')} style={styles.logoImg} />
          <Text style={styles.title}>{translate("Welcome to Door2Life")}</Text>
          <Text style={styles.subtitle}>{translate("Sign in to continue")}</Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.label}>{translate("Email Address")}</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={COLORS.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            accessibilityLabel={translate("Email Address")}
          />

          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleEmailOtp}
            disabled={loading}
            activeOpacity={0.7}
          >
            {loading ? (
              <ActivityIndicator color={COLORS.white} size="small" />
            ) : (
              <Text style={styles.buttonText}>{translate("Send OTP")}</Text>
            )}
          </TouchableOpacity>

          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>{translate("or")}</Text>
            <View style={styles.dividerLine} />
          </View>

          <TouchableOpacity
            style={styles.googleButton}
            onPress={handleGoogleLogin}
            activeOpacity={0.7}
          >
            <Text style={styles.googleIcon}>G</Text>
            <Text style={styles.googleText}>{translate("Continue with Google")}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
      </AuthLayout>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  closeBtn: {
    position: 'absolute',
    top: Platform.OS === 'web' ? 20 : 50,
    right: 20,
    zIndex: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surfaceLight,
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'web' ? { cursor: 'pointer' } : {}),
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: SPACING.xxl,
  },
  header: {
    alignItems: 'center',
    marginBottom: 40,
  },
  logoImg: { width: 64, height: 64, borderRadius: 18, marginBottom: 16 },
  logo: {
    fontSize: 50,
    marginBottom: 16,
  },
  title: {
    ...FONTS.h1,
    fontSize: 28,
  },
  subtitle: {
    ...FONTS.caption,
    fontSize: 14,
    marginTop: 4,
  },
  form: {
    gap: SPACING.lg,
  },
  label: {
    ...FONTS.medium,
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  input: {
    backgroundColor: '#fff',
    borderRadius: 16,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 16,
    color: COLORS.textPrimary,
    fontSize: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  button: {
    backgroundColor: COLORS.brand,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: SPACING.sm,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    ...FONTS.semibold,
    color: COLORS.white,
    fontSize: 15,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: SPACING.md,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.border,
  },
  dividerText: {
    ...FONTS.caption,
    paddingHorizontal: SPACING.md,
  },
  googleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm,
  },
  googleIcon: {
    fontSize: 18,
    fontWeight: '700',
    color: '#4285F4',
  },
  googleText: {
    ...FONTS.medium,
    color: COLORS.textPrimary,
    fontSize: 14,
  },
});
