import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import { SkeletonRegion } from '../../components/Skeleton';
import OrderSummarySkeleton from '../../components/OrderSummarySkeleton';
import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView } from 'react-native';
import { showAlert } from '../../lib/alert';
import { functionsErrorMessage } from '../../lib/functionsErrorMessage';
import { useDispatch, useSelector } from 'react-redux';
import RazorpayCheckout from '../../lib/razorpay';
import { ArrowLeft, ShieldCheck, Lock, ClipboardList, AlertTriangle } from 'lucide-react-native';
import supabase from '../../lib/supabase';
import { fetchCart } from '../../store/slices/cartSlice';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

/**
 * Payment screen — Razorpay integration.
 *
 * Flow:
 *   1. create-razorpay-order edge fn → computes amount server-side, creates Razorpay order
 *   2. RazorpayCheckout.open() → user pays via Razorpay SDK
 *   3. verify-razorpay-payment edge fn → verifies signature, atomically captures payment
 *
 * The client never writes to the payments table — all payment rows are managed
 * by edge functions using the service role key. This closes the vulnerability
 * where a client could fabricate a 'captured' payment row.
 *
 * Requires a custom dev client (not Expo Go) — react-native-razorpay is a native module.
 * Use Razorpay test-mode keys during development for end-to-end testing.
 */
export default function PaymentScreen({ route, navigation }) {
  useCustomerLanguage();
  const { orderId } = route.params || {};
  const dispatch = useDispatch();
  const activeColor = useSelector(selectActiveColor);
  const { profile, user } = useSelector((state) => state.auth);
  const [processing, setProcessing] = useState(false);
  const [paymentFailed, setPaymentFailed] = useState(false);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState(null);
  const [summaryAttempt, setSummaryAttempt] = useState(0);
  const [order, setOrder] = useState(null);
  const [items, setItems] = useState([]);

  useEffect(() => {
    let cancelled = false;
    async function loadSummary() {
      setLoadingSummary(true);
      setSummaryError(null);
      setOrder(null);
      setItems([]);
      try {
        if (!orderId) throw new Error(translate("Order details are unavailable."));
        const [orderRes, itemsRes] = await Promise.all([
          supabase.from('orders').select('*').eq('id', orderId).single(),
          supabase.from('order_items').select('*').eq('order_id', orderId),
        ]);
        if (orderRes.error || itemsRes.error || !orderRes.data) {
          throw new Error(translate("Could not load the order summary. Try again."));
        }
        if (!cancelled) {
          setOrder(orderRes.data);
          setItems(itemsRes.data || []);
        }
      } catch (error) {
        if (!cancelled) setSummaryError(error.message);
      } finally {
        if (!cancelled) setLoadingSummary(false);
      }
    }
    loadSummary();
    return () => { cancelled = true; };
  }, [orderId, summaryAttempt]);

  function returnToOrders() {
    navigation.navigate('OrdersTab', { screen: 'Orders' });
  }

  const subtotal = order ? parseFloat(order.total) : null;
  const deliveryCharge = order ? parseFloat(order.delivery_charge || 0) : null;
  const platformFee = order ? parseFloat(order.platform_fee || 0) : null;
  const amount = order ? subtotal + deliveryCharge + platformFee : 0;
  const canPay = order?.status === 'pending' && order.payment_method === 'razorpay';

  async function handlePay() {
    // react-native-razorpay is a native module — it will be undefined when running
    // inside Expo Go, or when a dev client build predates adding the package.
    // Guard here instead of letting RazorpayCheckout.open() throw a confusing
    // "Cannot read property 'open' of undefined" crash.
    if (!RazorpayCheckout || typeof RazorpayCheckout.open !== 'function') {
      showAlert(
        translate("Payment Unavailable"),
        __DEV__
          ? translate("RazorpayCheckout native module is not linked. This app must run from a custom dev client (expo run:android / EAS dev build) — it cannot run inside Expo Go. If you already use a dev client, rebuild it after installing react-native-razorpay.")
          : translate("Online payment is temporarily unavailable. Please try again shortly or contact support.")
      );
      return;
    }

    if (!orderId || !canPay || processing) return;
    setProcessing(true);
    setPaymentFailed(false);
    try {
      // 1. Create a Razorpay order via edge function (amount computed server-side)
      const { data: rzpOrder, error: createErr } = await supabase.functions.invoke(
        'create-razorpay-order',
        { body: { order_id: orderId } }
      );
      if (createErr) throw new Error(await functionsErrorMessage(createErr, 'Could not start payment. Please try again.'));
      if (!rzpOrder?.razorpay_order_id || !rzpOrder?.key_id || !Number.isFinite(rzpOrder.amount)) {
        throw new Error(translate("Payment details are unavailable. Please try again."));
      }

      // 2. Open Razorpay checkout
      const options = {
        description: translate("Door2Life Order {0}", [orderId.slice(0, 8)]),
        currency: rzpOrder.currency,
        key: rzpOrder.key_id,
        amount: rzpOrder.amount,
        order_id: rzpOrder.razorpay_order_id,
        name: 'Door2Life',
        prefill: {
          name: profile?.name || undefined,
          email: user?.email || profile?.email || undefined,
          contact: profile?.phone || user?.phone || undefined,
        },
        theme: { color: activeColor },
      };

      const paymentData = await RazorpayCheckout.open(options);

      // 3. Verify payment server-side (signature check + atomic capture)
      const { data: verifyResult, error: verifyErr } = await supabase.functions.invoke(
        'verify-razorpay-payment',
        {
          body: {
            order_id: orderId,
            razorpay_order_id: paymentData.razorpay_order_id,
            razorpay_payment_id: paymentData.razorpay_payment_id,
            razorpay_signature: paymentData.razorpay_signature,
          },
        }
      );

      // If verify fails (e.g. network timeout), don't declare failure. Go to pending screen to let reconciliation job confirm.
      if (verifyErr || !verifyResult?.success) {
        navigation.replace('PaymentPending', { orderId });
        if (verifyErr) {
          showAlert(translate("Checking payment"), await functionsErrorMessage(verifyErr, 'We are still confirming this payment.'));
        }
      } else {
        const customerId = profile?.id || user?.id;
        if (customerId) dispatch(fetchCart(customerId));
        navigation.replace('OrderConfirmation', { orderId });
      }
    } catch (err) {
      // RazorpayCheckout.open() rejects if the user cancels or the payment fails.
      if (err instanceof Error) {
        showAlert(translate("Payment Error"), err.message);
      }
      setPaymentFailed(true);
    } finally {
      setProcessing(false);
    }
  }

  if (paymentFailed) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={returnToOrders}
          >
            <ArrowLeft size={22} color={COLORS.textPrimary} />
          </TouchableOpacity>
        </View>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: SPACING.xl }}>
          <View style={[styles.trustIconBox, { width: 80, height: 80, borderRadius: 40, backgroundColor: COLORS.danger + '20', marginBottom: SPACING.xl, borderWidth: 0 }]}>
            <AlertTriangle size={40} color={COLORS.danger} />
          </View>
          <Text style={{ ...FONTS.h2, fontSize: 24, textAlign: 'center', marginBottom: SPACING.md }}>{translate("Payment Not Completed")}</Text>
          <Text style={{ ...FONTS.regular, fontSize: 15, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 22 }}>{translate("You cancelled the payment or it failed. Check Orders for the latest status. You can retry while the order is awaiting payment.")} </Text>
          
          <TouchableOpacity 
            style={[styles.payButton, { backgroundColor: activeColor, marginTop: SPACING.xl, width: '100%' }]}
            onPress={handlePay}
            accessibilityRole="button"
            disabled={processing || !canPay}
          >
            <Text style={styles.payText}>{translate("Retry Payment")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.getState().index > 0 ? navigation.goBack() : returnToOrders()}
          accessibilityLabel={translate("Back")}
          accessibilityRole="button"
          disabled={processing}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <ArrowLeft size={22} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{translate("Payment")}</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Order summary card */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <ClipboardList size={16} color={COLORS.textSecondary} />
            <Text style={styles.sectionTitle}>{orderId ? translate("Order #{0}", [orderId.slice(0, 8).toUpperCase()]) : translate("Order summary")}</Text>
          </View>

          <View style={styles.summaryCard}>
            {loadingSummary ? (
              <SkeletonRegion label={translate("Loading payment summary")}>
                <OrderSummarySkeleton layout={styles} totalLabel="Amount to Pay" />
              </SkeletonRegion>
            ) : summaryError ? (
              <View style={{ gap: SPACING.md, paddingVertical: SPACING.md }}>
                <Text accessibilityRole="alert" style={styles.trustDesc}>{summaryError}</Text>
                {orderId && <TouchableOpacity accessibilityRole="button" onPress={() => setSummaryAttempt((value) => value + 1)}>
                  <Text style={[FONTS.bold, { color: activeColor }]}>{translate("Retry")}</Text>
                </TouchableOpacity>}
              </View>
            ) : (
              <>
                {order.status !== 'pending' && (
                  <Text style={styles.trustDesc}>{translate("Order status:")} {order.status.replace(/_/g, ' ')}</Text>
                )}
                {items.length > 0 && (
                  <View style={styles.itemsList}>
                    {items.map((item) => (
                      <View key={item.id} style={styles.itemRow}>
                        <View style={{ flex: 1, paddingRight: SPACING.md }}>
                          <Text style={styles.itemName} numberOfLines={1}>{item.product_name}</Text>
                          <Text style={styles.itemMeta}>{translate("Qty")} {item.quantity}{item.variant_label ? ` · ${item.variant_label}` : ''}
                          </Text>
                        </View>
                        <Text style={styles.itemPrice}>₹{parseFloat(item.total_price).toLocaleString('en-IN')}</Text>
                      </View>
                    ))}
                  </View>
                )}

                <View style={styles.totalsArea}>
                  {subtotal !== null && (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>{translate("Subtotal")}</Text>
                      <Text style={styles.totalValue}>₹{subtotal.toLocaleString('en-IN')}</Text>
                    </View>
                  )}
                  {deliveryCharge !== null && (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>{translate("Delivery Fee")}</Text>
                      <Text style={styles.totalValue}>₹{deliveryCharge.toLocaleString('en-IN')}</Text>
                    </View>
                  )}
                  {platformFee > 0 && (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>{translate("Platform Fee")}</Text>
                      <Text style={styles.totalValue}>₹{platformFee.toLocaleString('en-IN')}</Text>
                    </View>
                  )}
                  <View style={styles.divider} />
                  <View style={styles.totalRow}>
                    <Text style={styles.grandLabel}>{translate("Amount to Pay")}</Text>
                    <Text style={[styles.grandValue, { color: activeColor }]}>₹{amount.toLocaleString('en-IN')}</Text>
                  </View>
                </View>
              </>
            )}
          </View>
        </View>

        {/* Trust / security card */}
        <View style={styles.trustCard}>
          <View style={styles.trustIconBox}>
            <Lock size={18} color={activeColor} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.trustTitle}>{translate("Secure Payment")}</Text>
            <Text style={styles.trustDesc}>{translate("Your payment is processed securely by Razorpay. Card, UPI and wallet details are never stored on our servers.")}</Text>
            <View style={styles.trustBadgesRow}>
              <View style={styles.trustBadgeSm}><Text style={styles.trustBadgeText}>VISA</Text></View>
              <View style={styles.trustBadgeSm}><Text style={styles.trustBadgeText}>MC</Text></View>
              <View style={styles.trustBadgeSm}><Text style={styles.trustBadgeText}>UPI</Text></View>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Footer CTA */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.payButton, { backgroundColor: activeColor }, processing && styles.disabled]}
          onPress={handlePay}
          disabled={processing || !canPay}
          activeOpacity={0.85}
        >
          {processing ? (
            <ActivityIndicator color={COLORS.white} />
          ) : (
            <>
              <ShieldCheck size={18} color={COLORS.white} style={{ marginRight: 8 }} />
              <Text style={styles.payText}>{loadingSummary || summaryError
                ? translate("Pay with Razorpay")
                : canPay ? translate("Pay ₹{0} with Razorpay", [amount.toLocaleString('en-IN')]) : translate("Payment unavailable")}</Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.cancelBtn}
          onPress={returnToOrders}
          accessibilityRole="button"
          disabled={processing}
        >
          <Text style={styles.cancelText}>{translate("Cancel and go back")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xxl,
    paddingBottom: SPACING.md,
  },
  backBtn: { padding: 4 },
  headerTitle: { ...FONTS.h3, fontSize: 17 },

  scroll: { padding: SPACING.lg, paddingBottom: 140 },
  section: { marginBottom: SPACING.lg },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: SPACING.md },
  sectionTitle: { ...FONTS.h3, fontSize: 15 },

  summaryCard: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  itemsList: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    paddingBottom: SPACING.md,
    marginBottom: SPACING.md,
    gap: SPACING.sm,
  },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  itemName: { ...FONTS.medium, fontSize: 14 },
  itemMeta: { ...FONTS.caption, marginTop: 2 },
  itemPrice: { ...FONTS.bold, fontSize: 14 },

  totalsArea: { gap: 6 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { ...FONTS.medium, fontSize: 13, color: COLORS.textSecondary },
  totalValue: { ...FONTS.medium, fontSize: 13 },
  divider: { height: 1, backgroundColor: COLORS.borderLight, marginVertical: SPACING.sm },
  grandLabel: { ...FONTS.bold, fontSize: 15 },
  grandValue: { ...FONTS.bold, fontSize: 20 },

  trustCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
    padding: SPACING.md,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  trustIconBox: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  trustTitle: { ...FONTS.bold, fontSize: 14, marginBottom: 4 },
  trustDesc: { ...FONTS.caption, lineHeight: 17 },
  trustBadgesRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  trustBadgeSm: { paddingHorizontal: 8, paddingVertical: 4, backgroundColor: COLORS.surface, borderRadius: 4 },
  trustBadgeText: { ...FONTS.bold, fontSize: 8, color: COLORS.textSecondary },

  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: SPACING.lg,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 10,
  },
  payButton: {
    flexDirection: 'row',
    paddingVertical: 16,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payText: { ...FONTS.semibold, color: COLORS.white, fontSize: 15 },
  disabled: { opacity: 0.6 },
  cancelBtn: { marginTop: SPACING.md, padding: SPACING.sm, alignItems: 'center' },
  cancelText: { ...FONTS.medium, color: COLORS.textMuted },
});
