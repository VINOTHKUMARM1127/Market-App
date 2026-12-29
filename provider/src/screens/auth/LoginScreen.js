import React, { useState } from 'react';
import {
  View, Text, TextInput, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator, ScrollView,
} from 'react-native';
import AnimatedPressable from '../../components/AnimatedPressable';
import { Store } from '../../constants/icons';
import supabase from '../../lib/supabase';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function LoginScreen({ route, navigation }) {
  const role = route.params?.role ?? 'store_owner';
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  async function handleSendOtp() {
    if (loading) return;
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setErrorMessage('Enter a valid email address.');
      return;
    }

    setLoading(true);
    setErrorMessage('');
    try {
      const { data, error } = await withTimeout(supabase.rpc('check_email_conflict', {
        p_email: normalizedEmail,
        p_attempted_role: role,
      }));
      if (error && error.code !== 'PGRST202') throw error;
      if (data) {
        setErrorMessage(data);
        return;
      }

      const { error: sendError } = await withTimeout(supabase.auth.signInWithOtp({ email: normalizedEmail }));
      if (sendError) throw sendError;
      navigation.navigate('Otp', { email: normalizedEmail });
    } catch (error) {
      setErrorMessage(error.message || 'Unable to send a verification code.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={styles.iconContainer}>
            <Store color={COLORS.brand} size={50} strokeWidth={2.5} />
          </View>
          <Text style={styles.title}>Seller / Service Provider</Text>
          <Text style={styles.subtitle}>Sign in with your email</Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.label}>Email Address</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={(value) => { setEmail(value); setErrorMessage(''); }}
            editable={!loading}
            accessibilityLabel="Email address"
            onSubmitEditing={handleSendOtp}
            placeholder="you@example.com"
            placeholderTextColor={COLORS.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />

          {Boolean(errorMessage) && <Text accessibilityRole="alert" style={styles.error}>{errorMessage}</Text>}
          <AnimatedPressable
            style={[styles.button, loading && styles.buttonDisabled]}
            accessibilityRole="button"
            onPress={handleSendOtp}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color={COLORS.black} size="small" />
            ) : (
              <Text style={styles.buttonText}>Send OTP</Text>
            )}
          </AnimatedPressable>


        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: SPACING.xxl,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  header: { alignItems: 'center', marginBottom: 40 },
  iconContainer: { 
    marginBottom: 16,
    padding: 16,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  title: { ...FONTS.h1, fontSize: 24 },
  subtitle: { ...FONTS.caption, fontSize: 14, marginTop: 4 },
  form: { gap: SPACING.lg },
  error: { ...FONTS.regular, color: COLORS.danger },
  label: { ...FONTS.medium, color: COLORS.textSecondary, fontSize: 13 },
  input: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 14,
    color: COLORS.textPrimary,
    fontSize: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  button: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: SPACING.sm,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: {
    ...FONTS.semibold,
    color: COLORS.black,
    fontSize: 15,
  },
});
