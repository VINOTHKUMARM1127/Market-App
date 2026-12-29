import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import { isAwaitingPayment, money, orderTotal, readOrders } from '../../lib/orders';
import { withTimeout } from '../../lib/fetchWithTimeout';
import ScreenStatus from '../../components/ScreenStatus';
import supabase from '../../lib/supabase';
import { Alert } from '../../lib/alert';
import { fetchOrders } from '../../store/slices/sellerSlice';
import AnimatedPressable from '../../components/AnimatedPressable';
import { format } from 'date-fns';
import { ArrowLeft, CreditCard, Clock } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function OrderDetailScreen({ route, navigation }) {
  const dispatch = useDispatch();
  const { store } = useSelector((state) => state.auth);
  const orderId = route.params?.orderId ?? route.params?.order?.id;
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    setOrder(null);
    setLoadError(null);
    if (!store?.id || !orderId) {
      setLoadError('This order is unavailable.');
      return;
    }
    readOrders(store.id, orderId).then((data) => {
      if (!active) return;
      if (data) setOrder(data);
      else setLoadError('This order is unavailable for your store.');
    }).catch(() => {
      if (active) setLoadError('Unable to load this order.');
    });
    return () => { active = false; };
  }, [store?.id, orderId, attempt]));

  const goBack = () => navigation.getState().index > 0 ? navigation.goBack() : navigation.navigate('OrderList');
  if (!order) {
    return (
      <View style={styles.container}>
        <TouchableOpacity accessibilityRole="button" onPress={goBack} style={styles.back}>
          <ArrowLeft size={18} color={COLORS.textPrimary} /><Text style={FONTS.semibold}>Orders</Text>
        </TouchableOpacity>
        <ScreenStatus loading={!loadError} message={loadError || 'Loading order…'}
          onRetry={loadError && orderId ? () => setAttempt((value) => value + 1) : undefined} />
      </View>
    );
  }

  const isCommissionOnly = store?.fulfillment_mode !== 'self_fulfilled';
  const awaitingPayment = isAwaitingPayment(order);
  const cod = order.payment_method === 'cod';
  const paymentLabel = cod ? 'Cash on Delivery' : order.payment_method === 'razorpay' ? 'Online Payment' : 'Payment';
  const paymentStatus = order.status === 'cancelled' ? 'Order cancelled'
    : cod ? order.status === 'delivered' ? 'Collected' : 'To be collected'
    : awaitingPayment ? 'Awaiting payment' : order.payment_method === 'razorpay' ? 'Payment confirmed' : 'Payment status unavailable';

  // Define available actions based on current status
  const availableActions = [];
  if (order.status === 'pending') {
    availableActions.push({ 
      label: 'Accept Order', 
      status: 'confirmed', 
      color: awaitingPayment ? COLORS.surfaceLight : COLORS.success,
      disabled: awaitingPayment
    });
    availableActions.push({ label: 'Reject Order', status: 'cancelled', color: COLORS.danger });
  } else if (order.status === 'confirmed') {
    availableActions.push({ label: 'Mark as Processing', status: 'processing', color: COLORS.info });
  } else if (order.status === 'processing') {
    availableActions.push({ label: 'Mark as Ready', status: 'ready', color: COLORS.warning });
  }
  // out_for_delivery and delivered are handled by the delivery app


  async function handleStatusUpdate(newStatus) {
    if (busy) return;
    if (isCommissionOnly) {
      Alert.alert('Restricted', 'Commission-only stores cannot change order status.');
      return;
    }

    Alert.alert(
      'Confirm Action',
      `Are you sure you want to mark this order as ${newStatus.replace(/_/g, ' ').toUpperCase()}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Confirm', 
          onPress: async () => {
            setBusy(true);
            try {
              const { error } = await withTimeout(supabase.rpc('update_order_status', {
                p_order_id: order.id,
                p_new_status: newStatus
              }));
              if (error) throw error;
              
              const updated = await readOrders(store.id, order.id);
              if (updated) setOrder(updated);
              dispatch(fetchOrders({ storeId: store.id }));
            } catch (err) {
              Alert.alert('Error', err.message);
            } finally {
              setBusy(false);
            }
          } 
        }
      ]
    );
  }


  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity accessibilityRole="button" onPress={goBack} style={styles.back}>
          <ArrowLeft size={18} color={COLORS.textPrimary} /><Text style={FONTS.semibold}>Orders</Text>
        </TouchableOpacity>
        <View style={styles.header}>
          <Text style={styles.orderId}>Order #{order.id.slice(0, 8)}</Text>
          <View style={[styles.badge, getStatusStyle(order.status)]}>
            <Text style={styles.badgeText}>{order.status.replace(/_/g, ' ').toUpperCase()}</Text>
          </View>
        </View>
        <Text style={styles.date}>{format(new Date(order.created_at), 'dd MMM yyyy, hh:mm a')}</Text>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Payment</Text>
          <View style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: SPACING.md }]}>
            <View style={[styles.iconBox, { backgroundColor: COLORS.info + '20' }]}>
              <CreditCard size={20} color={COLORS.info} />
            </View>
            <View>
              <Text style={styles.paymentMethod}>{paymentLabel}</Text>
              <Text style={[styles.paymentStatus, { color: awaitingPayment ? COLORS.brandDark : COLORS.textSecondary }]}>{paymentStatus}</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Items</Text>
          <View style={styles.itemsCard}>
            {!order.order_items?.length && <Text style={styles.cardText}>No item details are available.</Text>}
            {order.order_items?.map((item) => (
              <View key={item.id} style={styles.itemRow}>
                <View style={styles.itemDetails}>
                  <Text style={styles.itemName}>{item.product_name}{item.variant_label ? ' · ' + item.variant_label : ''}</Text>
                  <Text style={styles.itemQty}>{item.quantity} x {money(item.unit_price)}</Text>
                </View>
                <Text style={styles.itemTotal}>{money(item.total_price)}</Text>
              </View>
            ))}
            <View style={styles.divider} />
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Item Total</Text>
              <Text style={styles.totalValue}>{money(order.total)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Delivery Charge</Text>
              <Text style={styles.totalValue}>{money(order.delivery_charge)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Platform Fee</Text>
              <Text style={styles.totalValue}>{money(order.platform_fee)}</Text>
            </View>
            <View style={[styles.totalRow, styles.grandTotalRow]}>
              <Text style={styles.grandTotalLabel}>Grand Total</Text>
              <Text style={styles.grandTotalValue}>{money(orderTotal(order))}</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Delivery Details</Text>
          <View style={styles.card}>
            <Text style={styles.cardText}>{order.delivery_address || 'No address provided'}</Text>
            {Boolean(order.notes) && (
              <>
                <View style={styles.divider} />
                <Text style={styles.notesLabel}>Notes:</Text>
                <Text style={styles.cardText}>{order.notes}</Text>
              </>
            )}
          </View>
        </View>

        {order.status === 'ready' && (
          <View style={styles.section}>
            <View style={styles.adminInfoCard}>
              <Clock size={24} color={COLORS.brand} style={{ marginBottom: SPACING.sm }} />
              <Text style={styles.sectionTitle}>Ready for Pickup</Text>
              <Text style={styles.adminInfoText}>Order is ready. Delivery will be assigned by admin shortly.</Text>
            </View>
          </View>
        )}

      </ScrollView>

      {/* Action Buttons (Only for self_fulfilled stores) */}
      {!isCommissionOnly && availableActions.length > 0 && (
        <View style={styles.footer}>
          {busy ? (
            <ActivityIndicator color={COLORS.brand} size="large" />
          ) : (
            availableActions.map((action) => (
              <AnimatedPressable
                key={action.status}
                style={[styles.actionButton, { backgroundColor: action.color }, action.disabled && { borderWidth: 1, borderColor: COLORS.border }]}
                accessibilityRole="button"
                disabled={action.disabled}
                onPress={() => handleStatusUpdate(action.status)}
              >
                <Text style={[styles.actionButtonText, action.disabled && { color: COLORS.textSecondary }]}>{action.label}</Text>
              </AnimatedPressable>
            ))
          )}
        </View>
      )}
    </View>
  );
}

function getStatusStyle(status) {
  switch (status) {
    case 'pending': return { backgroundColor: COLORS.warning + '20', borderColor: COLORS.warning };
    case 'confirmed': case 'processing': case 'ready': return { backgroundColor: COLORS.info + '20', borderColor: COLORS.info };
    case 'delivered': return { backgroundColor: COLORS.success + '20', borderColor: COLORS.success };
    case 'cancelled': return { backgroundColor: COLORS.danger + '20', borderColor: COLORS.danger };
    default: return { backgroundColor: COLORS.surfaceLight, borderColor: COLORS.border };
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.lg },
  back: { flexDirection: 'row', gap: SPACING.sm, alignSelf: 'flex-start', alignItems: 'center', paddingVertical: SPACING.sm, marginBottom: SPACING.sm },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.xs },
  orderId: { ...FONTS.h1, fontSize: 22, fontFamily: 'monospace' },
  badge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADIUS.sm, borderWidth: 1 },
  badgeText: { ...FONTS.bold, fontSize: 12, color: COLORS.textPrimary },
  date: { ...FONTS.caption, fontSize: 14, marginBottom: SPACING.xl },
  section: { marginBottom: SPACING.xl },
  sectionTitle: { ...FONTS.h3, marginBottom: SPACING.md },
  itemsCard: { backgroundColor: COLORS.surface, borderRadius: RADIUS.md, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.border },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: SPACING.md },
  itemDetails: { flex: 1, paddingRight: SPACING.md },
  itemName: { ...FONTS.medium, fontSize: 14, marginBottom: 4 },
  itemQty: { ...FONTS.caption, fontSize: 12 },
  itemTotal: { ...FONTS.semibold, fontSize: 14 },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: SPACING.md },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: SPACING.sm },
  totalLabel: { ...FONTS.regular, color: COLORS.textSecondary },
  totalValue: { ...FONTS.medium },
  grandTotalRow: { marginTop: SPACING.sm, paddingTop: SPACING.sm, borderTopWidth: 1, borderTopColor: COLORS.border },
  grandTotalLabel: { ...FONTS.bold, fontSize: 16 },
  grandTotalValue: { ...FONTS.bold, fontSize: 18, color: COLORS.brand },
  card: { backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.border },
  cardText: { ...FONTS.regular, lineHeight: 20 },
  notesLabel: { ...FONTS.medium, color: COLORS.textSecondary, marginBottom: 4 },
  iconBox: { width: 40, height: 40, borderRadius: RADIUS.sm, justifyContent: 'center', alignItems: 'center' },
  paymentMethod: { ...FONTS.medium, fontSize: 14, color: COLORS.textPrimary },
  paymentStatus: { ...FONTS.bold, fontSize: 13, marginTop: 2 },
  footer: { 
    flexDirection: 'row', flexWrap: 'wrap',
    padding: SPACING.lg, backgroundColor: COLORS.surface, 
    borderTopWidth: 1, borderTopColor: COLORS.border,
    gap: SPACING.sm,
  },
  actionButton: { flexGrow: 1, paddingHorizontal: SPACING.lg, paddingVertical: 14, borderRadius: RADIUS.md, alignItems: 'center' },
  actionButtonText: { ...FONTS.bold, color: COLORS.black, fontSize: 15 },
  adminInfoCard: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminInfoText: { ...FONTS.regular, color: COLORS.textSecondary, textAlign: 'center', fontSize: 14 },
});
