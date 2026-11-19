import React, { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, BackHandler, ActivityIndicator } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { selectActiveColor } from '../../store/slices/themeSlice';
import supabase from '../../lib/supabase';
import { fetchCart } from '../../store/slices/cartSlice';
import { RefreshCcw, AlertTriangle, ArrowLeft } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import LottieView from 'lottie-react-native';

export default function PaymentPendingScreen({ route, navigation }) {
  const { orderId } = route.params || {};
  const activeColor = useSelector(selectActiveColor);
  const dispatch = useDispatch();
  const { profile, user } = useSelector((state) => state.auth);
  
  const [status, setStatus] = useState('checking'); // checking, success, failed, timeout
  const [secondsLeft, setSecondsLeft] = useState(60);
  const timerRef = useRef(null);
  const finished = useRef(false);

  useEffect(() => {
    // Prevent back button from going back to payment checkout
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      navigation.navigate('OrdersTab');
      return true;
    });

    // Subscribe to realtime order updates
    if (!orderId) return () => backHandler.remove();
    const channel = supabase
      .channel(`order-${orderId}-payment`)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'orders',
        filter: `id=eq.${orderId}`,
      }, (payload) => {
        handleStatusChange(payload.new.status);
      })
      .subscribe();

    // Also check immediately in case it changed before subscription
    checkStatus();

    // Start countdown timer and polling
    timerRef.current = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          if (status === 'checking') setStatus('timeout');
          return 0;
        }
        // Poll every 5 seconds
        if (prev % 5 === 0) {
          checkStatus();
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      backHandler.remove();
      supabase.removeChannel(channel);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [orderId]);

  async function checkStatus() {
    const { data } = await supabase.from('orders').select('status').eq('id', orderId).single();
    if (data) handleStatusChange(data.status);
  }

  function handleStatusChange(newStatus) {
    if (finished.current) return;
    if (['confirmed', 'processing', 'ready', 'out_for_delivery', 'delivered'].includes(newStatus)) {
      finished.current = true;
      setStatus('success');
      if (timerRef.current) clearInterval(timerRef.current);
      const customerId = profile?.id || user?.id;
      if (customerId) dispatch(fetchCart(customerId));
      // Small delay for UX, then navigate to success
      setTimeout(() => {
        navigation.replace('OrderConfirmation', { orderId });
      }, 1500);
    } else if (newStatus === 'cancelled') {
      finished.current = true;
      setStatus('failed');
      if (timerRef.current) clearInterval(timerRef.current);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        {status === 'checking' && (
          <>
            <ActivityIndicator size="large" color={activeColor} style={styles.spinner} />
            <Text style={styles.title}>Confirming Payment</Text>
            <Text style={styles.desc}>
              Please wait while we verify your payment with the bank. This usually takes a few seconds.
            </Text>
            <Text style={styles.timer}>Time remaining: {secondsLeft}s</Text>
          </>
        )}

        {status === 'success' && (
          <>
            {/* If we had a checkmark lottie, we'd put it here. Using simple text for now as it auto-navigates. */}
            <View style={[styles.iconCircle, { backgroundColor: COLORS.success + '20' }]}>
              <RefreshCcw size={40} color={COLORS.success} />
            </View>
            <Text style={styles.title}>Payment Confirmed!</Text>
            <Text style={styles.desc}>Taking you to your order...</Text>
          </>
        )}

        {status === 'failed' && (
          <>
            <View style={[styles.iconCircle, { backgroundColor: COLORS.danger + '20' }]}>
              <AlertTriangle size={40} color={COLORS.danger} />
            </View>
            <Text style={styles.title}>Payment Failed</Text>
            <Text style={styles.desc}>
              Your payment could not be completed or timed out. If money was deducted, it will be refunded by your bank automatically.
            </Text>
            
            <TouchableOpacity 
              style={[styles.btnPrimary, { backgroundColor: activeColor, marginTop: SPACING.xl }]}
              onPress={() => navigation.navigate('CartTab', { screen: 'Cart' })}
            >
              <Text style={styles.btnTextPrimary}>Return to Cart</Text>
            </TouchableOpacity>
          </>
        )}

        {status === 'timeout' && (
          <>
            <View style={[styles.iconCircle, { backgroundColor: COLORS.warning + '20' }]}>
              <RefreshCcw size={40} color={COLORS.warning} />
            </View>
            <Text style={styles.title}>Still Verifying</Text>
            <Text style={styles.desc}>
              We haven't received confirmation from the bank yet. We'll keep checking in the background. You'll receive a notification once it's confirmed.
            </Text>
            
            <TouchableOpacity 
              style={[styles.btnPrimary, { backgroundColor: activeColor, marginTop: SPACING.xl }]}
              onPress={() => navigation.navigate('OrdersTab')}
            >
              <Text style={styles.btnTextPrimary}>Go to Orders</Text>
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
