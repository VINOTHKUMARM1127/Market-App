import React, { useState, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { fetchActiveAssignment } from '../../store/slices/deliverySlice';
import AnimatedPressable from '../../components/AnimatedPressable';
import { reconcileDeliveryConfirm } from '../../lib/reconcileTimeout';
import { ArrowLeft, Lock } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function OtpConfirmScreen({ route, navigation }) {
  const dispatch = useDispatch();
  const { deliveryPartner } = useSelector((state) => state.auth);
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
      // Client-side timeout: if the RPC doesn't resolve within 15s,
      // surface an error instead of spinning forever.
      const CONFIRM_TIMEOUT_MS = 15000;
      const rpcPromise = supabase.rpc('complete_delivery_handoff', {
        p_assignment_id: assignmentId,
        p_otp: code,
      });
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('REQUEST_TIMEOUT')), CONFIRM_TIMEOUT_MS)
      );

      const { data, error } = await Promise.race([rpcPromise, timeoutPromise]);
      if (error) throw error;
      if (data !== 'delivered') {
        const message = data === 'locked'
          ? 'Too many attempts. Try again in 15 minutes.'
          : data === 'invalid'
            ? 'Ask the customer for the current code shown in Order Tracking.'
            : 'The delivery code is unavailable. Refresh the assignment and try again.';
        Alert.alert('Delivery Code', message);
        setOtp(['', '', '', '', '', '']);
        inputs.current[0]?.focus();
        return;
      }

      // Success!
      // First refresh state so dashboard updates
      if (deliveryPartner?.id) {
        await dispatch(fetchActiveAssignment(deliveryPartner.id));
      }
      
      Alert.alert(
        'Delivery Complete!', 
        'Great job. Your earnings have been credited.',
        [{ text: 'OK', onPress: () => navigation.navigate('DashTab', { screen: 'DeliveryDashboard' }) }]
      );
    } catch (err) {
      const errMsg = err.message || '';
      if (errMsg.includes('REQUEST_TIMEOUT')) {
        const { succeeded } = await reconcileDeliveryConfirm(assignmentId);
        if (succeeded) {
          if (deliveryPartner?.id) {
            await dispatch(fetchActiveAssignment(deliveryPartner.id));
          }
          Alert.alert(
            'Delivery Complete!',
            'Great job. Your earnings have been credited (confirmed after timeout).',
            [{ text: 'OK', onPress: () => navigation.navigate('DashTab', { screen: 'DeliveryDashboard' }) }]
          );
          return;
        } else {
          Alert.alert('Request Timed Out', 'The server took too long to respond. Please check your connection and try again.');
        }
      } else {
        Alert.alert('Error', errMsg);
      }
    } finally {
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
