import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { showAlert } from '../../lib/alert';
import { emailOtpErrorMessage } from '../../lib/emailOtp';
import supabase from '../../lib/supabase';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import AuthLayout from '../../components/AuthLayout';

const RESEND_DELAY_MS = 60_000;

export default function OtpScreen({ route, navigation }) {
  useCustomerLanguage();
  const email = route.params?.email;
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendUntil, setResendUntil] = useState(() => Date.now() + RESEND_DELAY_MS);
  const [remainingSeconds, setRemainingSeconds] = useState(RESEND_DELAY_MS / 1000);
  const inputs = useRef([]);
  const resendInProgress = useRef(false);

  useEffect(() => {
    if (!email) return;
    const timer = setTimeout(() => inputs.current[0]?.focus(), 100);
    return () => clearTimeout(timer);
  }, [email]);

  useEffect(() => {
    if (!email) return;
    const refresh = () => {
      const remaining = Math.max(0, Math.ceil((resendUntil - Date.now()) / 1000));
      setRemainingSeconds(remaining);
      if (remaining === 0) clearInterval(timer);
    };
    const timer = setInterval(refresh, 1000);
    refresh();
    return () => clearInterval(timer);
  }, [email, resendUntil]);

  function handleChange(text, index) {
    // Paste support: if pasting multiple digits
    if (text.length > 1) {
      const pastedDigits = text.replace(/[^0-9]/g, '').split('').slice(0, 6);
      if (pastedDigits.length > 0) {
        const newOtp = [...otp];
        pastedDigits.forEach((digit, i) => {
          if (index + i < 6) newOtp[index + i] = digit;
        });
        setOtp(newOtp);
        const nextFocus = Math.min(index + pastedDigits.length, 5);
        inputs.current[nextFocus]?.focus();
        return;
      }
    }

    const newOtp = [...otp];
    newOtp[index] = text.slice(-1);
    setOtp(newOtp);

    if (text && index < 5) {
      inputs.current[index + 1]?.focus();
    }
  }

  function handleKeyPress(e, index) {
    const key = e.nativeEvent.key;
    if (key === 'Backspace' && !otp[index] && index > 0) {
      inputs.current[index - 1]?.focus();
    }
    if (key === 'ArrowLeft' && index > 0) {
      inputs.current[index - 1]?.focus();
    }
    if (key === 'ArrowRight' && index < 5) {
      inputs.current[index + 1]?.focus();
    }
    if (key === 'Enter') {
      if (otp.join('').length === 6) {
        handleVerify();
      }
    }
  }

  async function handleVerify() {
    const code = otp.join('');
    if (code.length !== 6) {
      showAlert(translate("Error"), translate("Please enter the complete 6-digit OTP"));
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email,
        token: code,
        type: 'email',
      });
      if (error) throw error;
      // Navigation handled by AppNavigator's auth state listener
    } catch (err) {
      showAlert(translate("Verification Failed"), err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (!email || loading || resendInProgress.current || Date.now() < resendUntil) return;
    resendInProgress.current = true;
    setResending(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({ email });
      if (error) throw error;
      setResendUntil(Date.now() + RESEND_DELAY_MS);
      setOtp(['', '', '', '', '', '']);
      inputs.current[0]?.focus();
      showAlert(translate("Code requested"), translate("Check your inbox and spam folder for the latest code."));
    } catch (err) {
      if (err?.status === 429) setResendUntil(Date.now() + RESEND_DELAY_MS);
      showAlert(translate("Could not request a code"), emailOtpErrorMessage(err));
    } finally {
      resendInProgress.current = false;
      setResending(false);
    }
  }

  if (!email) {
    return (
      <View style={styles.container}>
        <AuthLayout>
          <View style={styles.header}>
            <Text style={styles.title}>{translate("Start sign-in again")}</Text>
            <Text style={styles.subtitle}>{translate("Enter your email to request a verification code.")}</Text>
          </View>
          <TouchableOpacity style={styles.button} accessibilityRole="button" onPress={() => navigation.replace('Login')}>
            <Text style={styles.buttonText}>{translate("Go to sign-in")}</Text>
          </TouchableOpacity>
        </AuthLayout>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AuthLayout>
      <View style={styles.header}>
        <Text style={styles.title}>{translate("Verify Email")}</Text>
        <Text style={styles.subtitle}>{translate("Enter the 6-digit code for")}</Text>
        <Text style={styles.email}>{email}</Text>
      </View>

      <View style={styles.otpContainer}>
        {otp.map((digit, index) => (
          <TextInput
            key={index}
            ref={(ref) => (inputs.current[index] = ref)}
            style={[styles.otpInput, digit && styles.otpFilled]}
            value={digit}
            onChangeText={(text) => handleChange(text, index)}
            onKeyPress={(e) => handleKeyPress(e, index)}
            keyboardType="number-pad"
            maxLength={6} // Allow pasting up to 6 chars
            selectTextOnFocus
            accessibilityLabel={translate("Digit {0} of 6", [index + 1])}
          />
        ))}
      </View>

      <TouchableOpacity
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={handleVerify}
        disabled={loading}
        activeOpacity={0.7}
      >
        {loading ? (
          <ActivityIndicator color={COLORS.white} size="small" />
        ) : (
          <Text style={styles.buttonText}>{translate("Verify")}</Text>
        )}
      </TouchableOpacity>

      <Text style={styles.deliveryTip}>{translate("Check your inbox and spam folder. Make sure the email above is correct.")}</Text>
      <TouchableOpacity
        onPress={handleResend}
        style={styles.resend}
        accessibilityRole="button"
        disabled={loading || resending || remainingSeconds > 0}
        accessibilityState={{ disabled: loading || resending || remainingSeconds > 0 }}
      >
        <Text style={styles.resendLink}>
          {resending ? translate("Requesting code…") : remainingSeconds > 0 ? translate("Resend code in {0}s", [remainingSeconds]) : translate("Resend code")}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => navigation.replace('Login')}
        style={styles.resend}
        accessibilityRole="button"
      >
        <Text style={styles.resendLink}>{translate("Change email or sign-in method")}</Text>
      </TouchableOpacity>
      </AuthLayout>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
    padding: SPACING.xxl,
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 40,
  },
  title: {
    ...FONTS.h1,
    fontSize: 24,
    marginBottom: 8,
  },
  subtitle: {
    ...FONTS.caption,
    fontSize: 14,
  },
  email: {
    ...FONTS.semibold,
    color: COLORS.brand,
    marginTop: 4,
  },
  otpContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: SPACING.sm,
    marginBottom: 32,
  },
  otpInput: {
    width: 48,
    height: 56,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: COLORS.border,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  otpFilled: {
    borderColor: COLORS.brand,
    backgroundColor: COLORS.surface,
  },
  button: {
    backgroundColor: COLORS.brand,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    ...FONTS.semibold,
    color: COLORS.white,
    fontSize: 15,
  },
  resend: {
    alignItems: 'center',
    marginTop: SPACING.md,
  },
  deliveryTip: {
    ...FONTS.caption,
    fontSize: 13,
    textAlign: 'center',
    marginTop: SPACING.xl,
  },
  resendLink: {
    color: COLORS.brand,
    fontWeight: '600',
  },
});
