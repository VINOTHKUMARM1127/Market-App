import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { showAlert } from '../../lib/alert';
import supabase from '../../lib/supabase';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import AuthLayout from '../../components/AuthLayout';

export default function OtpScreen({ route, navigation }) {
  const email = route.params?.email;
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const inputs = useRef([]);

  useEffect(() => {
    if (!email) return;
    const timer = setTimeout(() => inputs.current[0]?.focus(), 100);
    return () => clearTimeout(timer);
  }, [email]);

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
      showAlert('Error', 'Please enter the complete 6-digit OTP');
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
      showAlert('Verification Failed', err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    try {
      const { error } = await supabase.auth.signInWithOtp({ email });
      if (error) throw error;
      showAlert('OTP Sent', 'A new OTP has been sent to your email.');
    } catch (err) {
      showAlert('Error', err.message);
    }
  }

  if (!email) {
    return (
      <View style={styles.container}>
        <AuthLayout>
          <View style={styles.header}>
            <Text style={styles.title}>Start sign-in again</Text>
            <Text style={styles.subtitle}>Enter your email to request a verification code.</Text>
          </View>
          <TouchableOpacity style={styles.button} accessibilityRole="button" onPress={() => navigation.replace('Login')}>
            <Text style={styles.buttonText}>Go to sign-in</Text>
          </TouchableOpacity>
        </AuthLayout>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AuthLayout>
      <View style={styles.header}>
        <Text style={styles.title}>Verify Email</Text>
        <Text style={styles.subtitle}>Enter the 6-digit code sent to</Text>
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
            accessibilityLabel={`Digit ${index + 1} of 6`}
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
          <Text style={styles.buttonText}>Verify</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity onPress={handleResend} style={styles.resend}>
        <Text style={styles.resendText}>Didn't receive the code? <Text style={styles.resendLink}>Resend</Text></Text>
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
    marginTop: SPACING.xl,
  },
  resendText: {
    ...FONTS.caption,
    fontSize: 13,
  },
  resendLink: {
    color: COLORS.brand,
    fontWeight: '600',
  },
});
