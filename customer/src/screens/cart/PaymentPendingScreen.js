import { nanoid } from '@reduxjs/toolkit';
import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, BackHandler, ActivityIndicator } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { selectActiveColor } from '../../store/slices/themeSlice';
import supabase from '../../lib/supabase';
import { fetchCart } from '../../store/slices/cartSlice';
import { RefreshCcw, AlertTriangle } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function PaymentPendingScreen({ route, navigation }) {
  useCustomerLanguage();
  const { orderId } = route.params || {};
  const activeColor = useSelector(selectActiveColor);
  const dispatch = useDispatch();
  const { profile, user } = useSelector((state) => state.auth);
  
  const [status, setStatus] = useState('checking'); // checking, success, failed, timeout
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [paymentStatus, setPaymentStatus] = useState(null);
  const timerRef = useRef(null);
  const finished = useRef(false);

  useEffect(() => {
    // Prevent back button from going back to payment checkout
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      navigation.navigate('OrdersTab');
      return true;
    });

    if (!orderId) {
      setStatus('timeout');
      return () => backHandler.remove();
    }
    let active = true;
    let confirmationTimer;
    finished.current = false;
    setPaymentStatus(null);
    setStatus('checking');
    setSecondsLeft(60);

    function handleStatusChange(newStatus) {
      if (!active || finished.current) return;
      if (['confirmed', 'processing', 'ready', 'out_for_delivery', 'delivered'].includes(newStatus)) {
        finished.current = true;
        setStatus('success');
        clearInterval(timerRef.current);
        const customerId = profile?.id || user?.id;
        if (customerId) dispatch(fetchCart(customerId));
        confirmationTimer = setTimeout(() => navigation.replace('OrderConfirmation', { orderId }), 1500);
      } else if (newStatus === 'cancelled') {
        setStatus('failed');
        clearInterval(timerRef.current);
      }
    }

    async function checkStatus() {
      const { data } = await supabase.from('orders').select('status, payments(status, method)').eq('id', orderId).single();
      if (!active || !data) return;
      setPaymentStatus(data.payments?.find((payment) => payment.method === 'razorpay')?.status ?? null);
      handleStatusChange(data.status);
    }

    const channel = supabase.channel(`order-${orderId}-payment-${nanoid()}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${orderId}` }, checkStatus)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'payments', filter: `order_id=eq.${orderId}` }, checkStatus)
      .subscribe();

    const deadline = Date.now() + 60000;
    let lastPoll = 0;
    function tick() {
      const now = Date.now();
      const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
      setSecondsLeft(seconds);
      if (now - lastPoll >= 5000) {
        lastPoll = now;
        checkStatus();
      }
      if (seconds === 0) {
        clearInterval(timerRef.current);
        setStatus((current) => current === 'checking' ? 'timeout' : current);
      }
    }
    timerRef.current = setInterval(tick, 1000);
    tick();

    return () => {
      active = false;
      backHandler.remove();
      supabase.removeChannel(channel);
      clearInterval(timerRef.current);
      clearTimeout(confirmationTimer);
    };
  }, [orderId, navigation, profile?.id, user?.id, dispatch]);

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        {status === 'checking' && (
          <>
            <ActivityIndicator size="large" color={activeColor} style={styles.spinner} />
            <Text style={styles.title}>{translate("Confirming Payment")}</Text>
            <Text style={styles.desc}>{translate("Please wait while we verify your payment with the bank. This usually takes a few seconds.")} </Text>
            <Text style={styles.timer}>{translate("Time remaining:")} {secondsLeft}s</Text>
          </>
        )}

        {status === 'success' && (
          <>
            {/* If we had a checkmark lottie, we'd put it here. Using simple text for now as it auto-navigates. */}
            <View style={[styles.iconCircle, { backgroundColor: COLORS.success + '20' }]}>
              <RefreshCcw size={40} color={COLORS.success} />
            </View>
            <Text style={styles.title}>{translate("Payment Confirmed!")}</Text>
            <Text style={styles.desc}>{translate("Taking you to your order...")}</Text>
          </>
        )}

        {status === 'failed' && (
          <>
            <View style={[styles.iconCircle, { backgroundColor: COLORS.danger + '20' }]}>
              <AlertTriangle size={40} color={COLORS.danger} />
            </View>
            <Text style={styles.title}>{translate("Order Cancelled")}</Text>
            <Text style={styles.desc}>
              {paymentStatus === 'refunded'
                ? translate("Razorpay has processed your refund.")
                : paymentStatus === 'captured'
                  ? translate("Payment was received after cancellation. The marketplace team has been notified for refund review.")
                  : translate("This order was cancelled. Check the payment status in Orders if you see a charge.")}
            </Text>
            
            <TouchableOpacity 
              style={[styles.btnPrimary, { backgroundColor: activeColor, marginTop: SPACING.xl }]}
              onPress={() => navigation.navigate('CartTab', { screen: 'Cart' })}
            >
              <Text style={styles.btnTextPrimary}>{translate("Return to Cart")}</Text>
            </TouchableOpacity>
          </>
        )}

        {status === 'timeout' && (
          <>
            <View style={[styles.iconCircle, { backgroundColor: COLORS.warning + '20' }]}>
              <RefreshCcw size={40} color={COLORS.warning} />
            </View>
            <Text style={styles.title}>{translate("Still Verifying")}</Text>
            <Text style={styles.desc}>{translate("Payment confirmation is still pending. Check Orders for the latest status.")} </Text>
            
            <TouchableOpacity 
              style={[styles.btnPrimary, { backgroundColor: activeColor, marginTop: SPACING.xl }]}
              onPress={() => navigation.navigate('OrdersTab')}
            >
              <Text style={styles.btnTextPrimary}>{translate("Go to Orders")}</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  spinner: { transform: [{ scale: 1.5 }], marginBottom: SPACING.xl },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  title: { ...FONTS.h2, fontSize: 24, textAlign: 'center', marginBottom: SPACING.md },
  desc: { ...FONTS.regular, fontSize: 15, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 22 },
  timer: { ...FONTS.medium, fontSize: 14, color: COLORS.textMuted, marginTop: SPACING.xl },
  
  btnPrimary: {
    paddingHorizontal: SPACING.xxl,
    paddingVertical: 14,
    borderRadius: RADIUS.full,
    width: '100%',
    alignItems: 'center',
  },
  btnTextPrimary: { ...FONTS.bold, color: COLORS.white, fontSize: 16 },
});
