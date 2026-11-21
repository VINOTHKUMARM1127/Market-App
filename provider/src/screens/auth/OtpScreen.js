import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AnimatedPressable from '../../components/AnimatedPressable';
import supabase from '../../lib/supabase';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function OtpScreen({ route, navigation }) {
  const email = route.params?.email;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [resendAt, setResendAt] = useState(Date.now() + 30000);

  useEffect(() => {
    if (!resendAt) return;
    const timer = setTimeout(() => setResendAt(null), Math.max(0, resendAt - Date.now()));
    return () => clearTimeout(timer);
  }, [resendAt]);

  async function verify() {
    if (!email || busy) return;
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the complete 6-digit code.');
      return;
    }
    setBusy('verify');
    setError('');
    try {
      const { error } = await withTimeout(supabase.auth.verifyOtp({ email, token: code, type: 'email' }));
      if (error) throw error;
    } catch (error) {
      setError(error.message || 'Unable to verify the code.');
    } finally {
      setBusy(null);
    }
  }

  async function resend() {
    if (!email || busy || resendAt) return;
    setBusy('resend');
    setError('');
    try {
      const { error } = await withTimeout(supabase.auth.signInWithOtp({ email }));
      if (error) throw error;
      setCode('');
      setSent(true);
      setResendAt(Date.now() + 30000);
    } catch (error) {
      setError(error.message || 'Unable to resend the code.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={FONTS.h1}>Verify your email</Text>
      {email ? (
        <>
          <Text style={styles.subtitle}>Enter the 6-digit code sent to {email}.</Text>
          <TextInput value={code} onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
            accessibilityLabel="Verification code" autoComplete="one-time-code" inputMode="numeric"
            textContentType="oneTimeCode" placeholder="6-digit code" placeholderTextColor={COLORS.textMuted}
            editable={!busy} onSubmitEditing={verify} style={styles.input} autoFocus
          />
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {sent && !error ? <Text accessibilityLiveRegion="polite" style={styles.subtitle}>A new code was sent.</Text> : null}
          <AnimatedPressable accessibilityRole="button" style={styles.button} onPress={verify} disabled={Boolean(busy)}>
            {busy === 'verify' ? <ActivityIndicator color={COLORS.black} /> : <Text style={FONTS.semibold}>Verify</Text>}
          </AnimatedPressable>
          <View style={styles.links}>
            <TouchableOpacity accessibilityRole="button" onPress={resend} disabled={Boolean(busy || resendAt)}>
              <Text style={[styles.link, (busy || resendAt) && styles.disabled]}>{busy === 'resend' ? 'Sending…' : 'Resend code'}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" onPress={() => navigation.replace('Login')} disabled={Boolean(busy)}>
              <Text style={styles.link}>Change email</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <>
          <Text style={styles.subtitle}>Enter your email to request a new code.</Text>
          <AnimatedPressable accessibilityRole="button" style={styles.button} onPress={() => navigation.replace('Login')}>
            <Text style={FONTS.semibold}>Back to sign in</Text>
          </AnimatedPressable>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { width: '100%', maxWidth: 480, alignSelf: 'center', flexGrow: 1, justifyContent: 'center', gap: SPACING.lg, padding: SPACING.xxl },
  subtitle: { ...FONTS.regular, color: COLORS.textSecondary, lineHeight: 21 },
  input: { padding: SPACING.md, color: COLORS.textPrimary, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: RADIUS.md, fontSize: 18 },
  error: { ...FONTS.regular, color: COLORS.danger },
  button: { alignItems: 'center', padding: SPACING.md, backgroundColor: COLORS.brand, borderRadius: RADIUS.md },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: SPACING.lg },
  link: { ...FONTS.semibold, color: COLORS.brandDark },
  disabled: { color: COLORS.textMuted },
});
