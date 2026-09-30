import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, TouchableOpacity, RefreshControl } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import StatusTimeline from '../../components/StatusTimeline';
import { Truck } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function OrderDetailScreen({ route, navigation }) {
  const { orderId } = route.params || {};
  const activeColor = useSelector(selectActiveColor);
  const [order, setOrder] = useState(null);
  const [items, setItems] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchOrder = useCallback(async () => {
    if (!orderId) {
      setLoading(false);
      return;
    }
    const [orderRes, itemsRes, historyRes] = await Promise.all([
      supabase.from('orders').select('*').eq('id', orderId).single(),
      supabase.from('order_items').select('*').eq('order_id', orderId),
      supabase.from('order_status_history').select('*').eq('order_id', orderId).order('created_at'),
    ]);
    setOrder(orderRes.data);
    setItems(itemsRes.data || []);
    setHistory(historyRes.data || []);
    setLoading(false);
  }, [orderId]);

  async function onRefresh() {
    setRefreshing(true);
    await fetchOrder();
    setRefreshing(false);
  }

  useEffect(() => {
    fetchOrder();
  }, [fetchOrder]);

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={activeColor} /></View>;
  if (!order) return <View style={styles.center}><Text style={styles.error}>Order not found</Text></View>;

  const grandTotal = parseFloat(order.total) + parseFloat(order.delivery_charge) + parseFloat(order.platform_fee);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={activeColor} />}
    >
      {/* Order header */}
      <View style={styles.header}>
        <Text style={styles.orderId}>#{order.id.slice(0, 8).toUpperCase()}</Text>
        <Text style={styles.date}>
          {new Date(order.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
        </Text>
      </View>

      {/* Status timeline */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Order Status</Text>
        <StatusTimeline history={history} currentStatus={order.status} />
      </View>

      {/* Driver tracking (if active) */}
      {order.status !== 'delivered' && order.status !== 'cancelled' && (
        <TouchableOpacity
          style={[styles.trackBtn, { backgroundColor: activeColor, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }]}
          onPress={() => navigation.navigate('OrderTracking', { orderId: order.id })}
          activeOpacity={0.7}
        >
          <Truck size={20} color={COLORS.white} style={{ marginRight: 8 }} />
          <Text style={styles.trackText}>{order.status === 'out_for_delivery' ? 'Track Delivery Driver' : 'Track Order'}</Text>
        </TouchableOpacity>
      )}

      {/* Items */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Items</Text>
        {items.map((item) => (
          <View key={item.id} style={styles.item}>
            <View style={styles.itemInfo}>
              <Text style={styles.itemName}>{item.product_name}</Text>
              {item.variant_label && <Text style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{item.variant_label}</Text>}
              <Text style={styles.itemQty}>× {item.quantity}</Text>
            </View>
            <Text style={styles.itemPrice}>₹{parseFloat(item.total_price).toLocaleString('en-IN')}</Text>
          </View>
        ))}
      </View>

      {/* Totals */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Summary</Text>
        <View style={styles.row}><Text style={styles.rowLabel}>Subtotal</Text><Text style={styles.rowValue}>₹{parseFloat(order.total).toLocaleString('en-IN')}</Text></View>
        <View style={styles.row}><Text style={styles.rowLabel}>Delivery</Text><Text style={styles.rowValue}>₹{parseFloat(order.delivery_charge).toLocaleString('en-IN')}</Text></View>
        <View style={styles.row}><Text style={styles.rowLabel}>Platform Fee</Text><Text style={styles.rowValue}>₹{parseFloat(order.platform_fee).toLocaleString('en-IN')}</Text></View>
        <View style={[styles.row, styles.totalRow]}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={[styles.totalValue, { color: activeColor }]}>₹{grandTotal.toLocaleString('en-IN')}</Text>
        </View>
      </View>

      {/* Delivery address */}
      {order.delivery_address && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Delivery Address</Text>
          <Text style={styles.address}>{order.delivery_address}</Text>
        </View>
      )}

      {/* Review button */}
      {order.status === 'delivered' && (
        <TouchableOpacity
          style={[styles.reviewBtn, { borderColor: activeColor }]}
          onPress={() => navigation.navigate('Review', { orderId: order.id, storeId: order.store_id, items })}
        >
          <Text style={[styles.reviewText, { color: activeColor }]}>⭐ Rate Products</Text>
        </TouchableOpacity>
      )}

      <View style={{ height: 60 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.xl },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.bg },
  error: { ...FONTS.medium, color: COLORS.danger },
  header: { marginBottom: SPACING.xl },
  orderId: { ...FONTS.h1, fontSize: 22 },
  date: { ...FONTS.caption, marginTop: 4 },
  section: { marginBottom: SPACING.xxl },
  sectionTitle: { ...FONTS.h3, marginBottom: SPACING.md },
  trackBtn: { paddingVertical: 14, borderRadius: RADIUS.md, alignItems: 'center', marginBottom: SPACING.xxl },
  trackText: { ...FONTS.semibold, color: COLORS.white, fontSize: 15 },
  item: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: SPACING.sm, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  itemInfo: { flex: 1 },
  itemName: { ...FONTS.medium, fontSize: 14 },
  itemQty: { ...FONTS.caption },
  itemPrice: { ...FONTS.bold },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: SPACING.xs },
  rowLabel: { ...FONTS.regular, color: COLORS.textSecondary },
  rowValue: { ...FONTS.medium },
  totalRow: { borderTopWidth: 1, borderTopColor: COLORS.border, marginTop: SPACING.sm, paddingTop: SPACING.md },
  totalLabel: { ...FONTS.bold, fontSize: 16 },
  totalValue: { ...FONTS.bold, fontSize: 20 },
  address: { ...FONTS.regular, color: COLORS.textSecondary, lineHeight: 20 },
  reviewBtn: { borderWidth: 2, borderRadius: RADIUS.md, paddingVertical: 14, alignItems: 'center' },
  reviewText: { ...FONTS.semibold, fontSize: 15 },
});
