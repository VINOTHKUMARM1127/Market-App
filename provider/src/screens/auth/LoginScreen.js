import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, Alert, ActivityIndicator, ScrollView,
} from 'react-native';
import AnimatedPressable from '../../components/AnimatedPressable';
import { Store, Bike, ArrowLeft } from '../../constants/icons';
import supabase from '../../lib/supabase';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function LoginScreen({ route, navigation }) {
  const { role } = route.params;
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);

  const roleLabel = role === 'store_owner'
    ? 'Seller / Service Provider'
    : 'Delivery Partner';

  async function handleSendOtp() {
    if (!email.trim()) {
      Alert.alert('Error', 'Please enter your email');
      return;
    }
    setLoading(true);
    try {
      // 1. Check if email already exists in a conflicting role
      const { data: conflictMsg, error: conflictErr } = await supabase.rpc('check_email_conflict', {
        p_email: email.trim(),
        p_attempted_role: role,
      });

      if (conflictErr) {
        // If function doesn't exist on Supabase DB schema yet, log warning and proceed to send OTP
        console.warn('check_email_conflict RPC skipped:', conflictErr.message);
      } else if (conflictMsg) {
        Alert.alert(
          'Account Conflict',
          conflictMsg,
          [
            { text: 'OK', onPress: () => setLoading(false) },
          ]
        );
        return; // Do not proceed to send OTP
      }

      await sendOtp();
    } catch (err) {
      Alert.alert('Error', err.message);
      setLoading(false);
    }
  }

  async function sendOtp() {
    try {
      // Pass the chosen role in metadata so handle_new_user() sets it correctly
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          data: { role },
        },
      });
      if (error) throw error;
      navigation.navigate('Otp', { email: email.trim() });
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={styles.iconContainer}>
            {role === 'store_owner' ? (
              <Store color={COLORS.brand} size={50} strokeWidth={2.5} />
            ) : (
              <Bike color={COLORS.info} size={50} strokeWidth={2.5} />
            )}
          </View>
          <Text style={styles.title}>{roleLabel}</Text>
          <Text style={styles.subtitle}>Enter your email to continue</Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.label}>Email Address</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={COLORS.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />

          <AnimatedPressable
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleSendOtp}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color={COLORS.black} size="small" />
            ) : (
              <Text style={styles.buttonText}>Send OTP</Text>
            )}
          </AnimatedPressable>

          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backLink}
            activeOpacity={0.7}
          >
            <ArrowLeft color={COLORS.brand} size={16} />
            <Text style={styles.backText}>Choose a different role</Text>
          </TouchableOpacity>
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
  backLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xs, marginTop: SPACING.lg },
  backText: { ...FONTS.caption, color: COLORS.brand, fontSize: 13 },
});
