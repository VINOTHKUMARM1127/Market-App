import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { fetchOrders } from '../../store/slices/sellerSlice';
import AnimatedPressable from '../../components/AnimatedPressable';
import { format } from 'date-fns';
import { CreditCard, AlertTriangle, CheckCircle, Clock } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function OrderDetailScreen({ route, navigation }) {
  const dispatch = useDispatch();
  const { store } = useSelector((state) => state.auth);
  const { order } = route.params;
  const [loading, setLoading] = useState(false);
  const [availablePartners, setAvailablePartners] = useState([]);
  const [assigning, setAssigning] = useState(false);

  const isCommissionOnly = store?.fulfillment_mode === 'commission_only';
  
  const payment = order.payments?.[0];
  const isAwaitingPayment = order.status === 'pending' && order.payment_method === 'razorpay' && payment?.status !== 'captured';
  
  // Define available actions based on current status
  const availableActions = [];
  if (order.status === 'pending') {
    availableActions.push({ 
      label: 'Accept Order', 
      status: 'confirmed', 
      color: isAwaitingPayment ? COLORS.surfaceLight : COLORS.success,
      disabled: isAwaitingPayment,
      disabledReason: "Waiting for customer's online payment..."
    });
    availableActions.push({ label: 'Reject Order', status: 'cancelled', color: COLORS.danger });
  } else if (order.status === 'confirmed') {
    availableActions.push({ label: 'Mark as Processing', status: 'processing', color: COLORS.info });
  } else if (order.status === 'processing') {
    availableActions.push({ label: 'Mark as Ready', status: 'ready', color: COLORS.warning });
  }
  // out_for_delivery and delivered are handled by the delivery app

  useEffect(() => {
    if (order.status === 'ready' && !isCommissionOnly) {
      fetchAvailablePartners();
    }
  }, [order.status, isCommissionOnly]);

  async function fetchAvailablePartners() {
    try {
      const { data } = await supabase.rpc('available_delivery_partners');
      setAvailablePartners(data || []);
    } catch (err) {
      console.warn('Failed to fetch available partners', err);
    }
  }

  async function handleStatusUpdate(newStatus) {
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
            setLoading(true);
            try {
              const { error } = await supabase.rpc('update_order_status', {
                p_order_id: order.id,
                p_new_status: newStatus
              });
              if (error) throw error;
              
              // Refresh orders list and go back
              dispatch(fetchOrders({ storeId: store.id }));
              navigation.goBack();
            } catch (err) {
              Alert.alert('Error', err.message);
              setLoading(false);
            }
          } 
        }
      ]
    );
  }

  async function handleAssignPartner(partnerId) {
    if (isCommissionOnly) return;

    Alert.alert(
      'Assign Delivery Partner',
      'Are you sure you want to assign this order to the selected partner?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Confirm', 
          onPress: async () => {
            setAssigning(true);
            try {
              const { error } = await supabase.rpc('assign_delivery_partner', {
                p_order_id: order.id,
                p_partner_id: partnerId
              });
              if (error) throw error;
              
              Alert.alert('Success', 'Delivery partner assigned successfully.');
              dispatch(fetchOrders({ storeId: store.id }));
              navigation.goBack();
            } catch (err) {
              Alert.alert('Error', err.message);
            } finally {
              setAssigning(false);
            }
          } 
        }
      ]
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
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
            {order.payment_method === 'cod' ? (
              <>
                <View style={[styles.iconBox, { backgroundColor: COLORS.info + '20' }]}>
                  <CreditCard size={20} color={COLORS.info} />
                </View>
                <View>
                  <Text style={styles.paymentMethod}>Cash on Delivery</Text>
                  <Text style={[styles.paymentStatus, { color: COLORS.info }]}>To be collected</Text>
                </View>
              </>
            ) : payment?.status === 'failed' ? (
              <>
                <View style={[styles.iconBox, { backgroundColor: COLORS.danger + '20' }]}>
                  <AlertTriangle size={20} color={COLORS.danger} />
                </View>
                <View>
                  <Text style={styles.paymentMethod}>Online Payment</Text>
                  <Text style={[styles.paymentStatus, { color: COLORS.danger }]}>Failed</Text>
                </View>
              </>
            ) : payment?.status === 'captured' ? (
              <>
                <View style={[styles.iconBox, { backgroundColor: COLORS.success + '20' }]}>
                  <CheckCircle size={20} color={COLORS.success} />
                </View>
                <View>
                  <Text style={styles.paymentMethod}>Online Payment</Text>
                  <Text style={[styles.paymentStatus, { color: COLORS.success }]}>Paid</Text>
                </View>
              </>
            ) : (
              <>
                <View style={[styles.iconBox, { backgroundColor: COLORS.warning + '20' }]}>
                  <Clock size={20} color={COLORS.warning} />
                </View>
                <View>
                  <Text style={styles.paymentMethod}>Online Payment</Text>
                  <Text style={[styles.paymentStatus, { color: COLORS.warning }]}>Awaiting Payment</Text>
                </View>
              </>
            )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Items</Text>
          <View style={styles.itemsCard}>
            {order.order_items?.map((item) => (
              <View key={item.id} style={styles.itemRow}>
                <View style={styles.itemDetails}>
                  <Text style={styles.itemName}>{item.product_name}</Text>
                  <Text style={styles.itemQty}>{item.quantity} x ₹{parseFloat(item.unit_price).toLocaleString('en-IN')}</Text>
                </View>
                <Text style={styles.itemTotal}>₹{parseFloat(item.total_price).toLocaleString('en-IN')}</Text>
              </View>
            ))}
            <View style={styles.divider} />
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Item Total</Text>
              <Text style={styles.totalValue}>₹{(parseFloat(order.total) - parseFloat(order.delivery_charge) - parseFloat(order.platform_fee)).toLocaleString('en-IN')}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Delivery Charge</Text>
              <Text style={styles.totalValue}>₹{parseFloat(order.delivery_charge).toLocaleString('en-IN')}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Platform Fee</Text>
              <Text style={styles.totalValue}>₹{parseFloat(order.platform_fee).toLocaleString('en-IN')}</Text>
            </View>
            <View style={[styles.totalRow, styles.grandTotalRow]}>
              <Text style={styles.grandTotalLabel}>Grand Total</Text>
              <Text style={styles.grandTotalValue}>₹{parseFloat(order.total).toLocaleString('en-IN')}</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Delivery Details</Text>
          <View style={styles.card}>
            <Text style={styles.cardText}>{order.delivery_address || 'No address provided'}</Text>
            {order.notes && (
              <>
                <View style={styles.divider} />
                <Text style={styles.notesLabel}>Notes:</Text>
                <Text style={styles.cardText}>{order.notes}</Text>
              </>
            )}
          </View>
        </View>

        {order.status === 'ready' && !isCommissionOnly && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Assign Delivery Partner</Text>
            <View style={styles.partnersList}>
              {availablePartners.length === 0 ? (
                <Text style={styles.noPartnersText}>No verified delivery partners are currently online.</Text>
              ) : (
                availablePartners.map(p => (
                  <View key={p.id} style={styles.partnerCard}>
                    <View style={styles.partnerInfo}>
                      <Text style={styles.partnerName}>{p.name}</Text>
                      <Text style={styles.partnerPhone}>{p.phone}</Text>
                    </View>
                    <AnimatedPressable 
                      style={[styles.assignBtn, assigning && { opacity: 0.5 }]} 
                      onPress={() => handleAssignPartner(p.id)}
                      disabled={assigning}
                    >
                      <Text style={styles.assignBtnText}>Assign</Text>
                    </AnimatedPressable>
                  </View>
                ))
              )}
            </View>
          </View>
        )}

      </ScrollView>

      {/* Action Buttons (Only for self_fulfilled stores) */}
      {!isCommissionOnly && availableActions.length > 0 && (
        <View style={styles.footer}>
          {loading ? (
            <ActivityIndicator color={COLORS.brand} size="large" />
          ) : (
            availableActions.map((action) => (
              <AnimatedPressable
                key={action.status}
                style={[styles.actionButton, { backgroundColor: action.color }, action.disabled && { borderWidth: 1, borderColor: COLORS.border }]}
                onPress={() => action.disabled ? Alert.alert('Awaiting Payment', action.disabledReason) : handleStatusUpdate(action.status)}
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
  scroll: { padding: SPACING.lg, paddingBottom: 100 },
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
    position: 'absolute', bottom: 0, left: 0, right: 0, 
    padding: SPACING.lg, backgroundColor: COLORS.surface, 
    borderTopWidth: 1, borderTopColor: COLORS.border,
    gap: SPACING.sm,
  },
  actionButton: { paddingVertical: 14, borderRadius: RADIUS.md, alignItems: 'center' },
  actionButtonText: { ...FONTS.bold, color: COLORS.black, fontSize: 15 },
  partnersList: { gap: SPACING.md },
  partnerCard: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  partnerInfo: { flex: 1 },
  partnerName: { ...FONTS.medium, color: COLORS.textPrimary, fontSize: 15, marginBottom: 2 },
  partnerPhone: { ...FONTS.regular, color: COLORS.textSecondary, fontSize: 13 },
  assignBtn: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.sm,
  },
  assignBtnText: { ...FONTS.medium, color: COLORS.black, fontSize: 13 },
  noPartnersText: { ...FONTS.regular, color: COLORS.warning, fontStyle: 'italic', padding: SPACING.md, backgroundColor: COLORS.warning + '10', borderRadius: RADIUS.sm },
});
