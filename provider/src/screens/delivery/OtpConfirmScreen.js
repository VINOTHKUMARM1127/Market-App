import React, { useState, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { fetchActiveAssignment } from '../../store/slices/deliverySlice';
import AnimatedPressable from '../../components/AnimatedPressable';
import { ArrowLeft, Lock } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function OtpConfirmScreen({ route, navigation }) {
  const dispatch = useDispatch();
  const { assignmentId } = route.params;
  
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const inputs = useRef([]);

  function handleChange(text, index) {
    const newOtp = [...otp];
    newOtp[index] = text;
    setOtp(newOtp);
    if (text && index < 5) {
      inputs.current[index + 1]?.focus();
    }
  }

  function handleKeyPress(e, index) {
    if (e.nativeEvent.key === 'Backspace' && !otp[index] && index > 0) {
      inputs.current[index - 1]?.focus();
    }
  }

  async function handleVerify() {
    const code = otp.join('');
    if (code.length !== 6) {
      Alert.alert('Error', 'Please enter the complete 6-digit OTP');
      return;
    }
    
    setLoading(true);
    try {
      const { error } = await supabase.rpc('confirm_delivery', {
        p_assignment_id: assignmentId,
        p_otp: code,
      });

      if (error) {
        if (error.message.includes('Invalid OTP')) {
          Alert.alert('Invalid OTP', 'The code you entered is incorrect. Please ask the customer to check their order tracking screen.');
          setOtp(['', '', '', '', '', '']);
          inputs.current[0]?.focus();
          setLoading(false);
          return;
        }
        throw error;
      }

      // Success!
      // First refresh state so dashboard updates
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await dispatch(fetchActiveAssignment(user.id));
      }
      
      Alert.alert(
        'Delivery Complete!', 
        'Great job. Your earnings have been credited.',
        [{ text: 'OK', onPress: () => navigation.navigate('DashTab', { screen: 'DeliveryDashboard' }) }]
      );
    } catch (err) {
      Alert.alert('Error', err.message);
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={24} />
        </TouchableOpacity>
      </View>

      <View style={styles.content}>
        <Lock color={COLORS.textPrimary} size={64} style={styles.icon} />
        <Text style={styles.title}>Confirm Delivery</Text>
        <Text style={styles.subtitle}>
          Ask the customer for the 6-digit PIN shown on their order tracking screen.
        </Text>

        <View style={styles.otpContainer}>
          {otp.map((digit, index) => (
            <TextInput
              key={index}
              ref={(ref) => (inputs.current[index] = ref)}
              style={[styles.otpInput, digit && styles.otpFilled]}
              value={digit}
              onChangeText={(text) => handleChange(text.slice(-1), index)}
              onKeyPress={(e) => handleKeyPress(e, index)}
              keyboardType="number-pad"
              maxLength={1}
              selectTextOnFocus
            />
          ))}
        </View>

        <AnimatedPressable
          style={[styles.button, loading && styles.buttonDisabled]}
          onPress={handleVerify}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color={COLORS.black} size="small" />
          ) : (
            <Text style={styles.buttonText}>Complete Delivery</Text>
          )}
        </AnimatedPressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { padding: SPACING.lg },
  backButton: { padding: SPACING.xs, alignSelf: 'flex-start' },
  backButtonText: { fontSize: 24, color: COLORS.textPrimary },
  content: { flex: 1, padding: SPACING.xxl, alignItems: 'center', paddingTop: 40 },
  icon: { marginBottom: 24 },
  title: { ...FONTS.h1, fontSize: 24, marginBottom: 8 },
  subtitle: { ...FONTS.regular, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 22, marginBottom: 40 },
  otpContainer: { flexDirection: 'row', justifyContent: 'center', gap: SPACING.sm, marginBottom: 40 },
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
  otpFilled: { borderColor: COLORS.brand, backgroundColor: COLORS.surface },
  button: { backgroundColor: COLORS.brand, borderRadius: RADIUS.md, paddingVertical: 14, alignItems: 'center', width: '100%' },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { ...FONTS.semibold, color: COLORS.black, fontSize: 15 },
});
