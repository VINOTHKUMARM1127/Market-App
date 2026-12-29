import { nanoid } from '@reduxjs/toolkit';
import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, RefreshControl } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import StatusTimeline, { StatusTimelineSkeleton } from '../../components/StatusTimeline';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import { Truck } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function OrderDetailScreen({ route, navigation }) {
  useCustomerLanguage();
  const { orderId } = route.params || {};
  const activeColor = useSelector(selectActiveColor);
  const [order, setOrder] = useState(null);
  const [items, setItems] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const request = useRef(0);

  const fetchOrder = useCallback(async () => {
    if (!orderId) {
      setLoading(false);
      return;
    }
    const requestId = ++request.current;
    setLoadError(false);
    try {
      const [orderRes, itemsRes, historyRes] = await Promise.all([
        supabase.from('orders').select('*, payments(status, method)').eq('id', orderId).maybeSingle(),
        supabase.from('order_items').select('*').eq('order_id', orderId),
        supabase.from('order_status_history').select('*').eq('order_id', orderId).order('created_at'),
      ]);
      if (requestId !== request.current) return;
      if (orderRes.error) throw orderRes.error;
      setOrder(orderRes.data);
      if (!itemsRes.error) setItems(itemsRes.data || []);
      if (!historyRes.error) setHistory(historyRes.data || []);
      setLoadError(Boolean(itemsRes.error || historyRes.error));
    } catch {
      if (requestId === request.current) setLoadError(true);
    } finally {
      if (requestId === request.current) setLoading(false);
    }
  }, [orderId]);

  async function onRefresh() {
    setRefreshing(true);
    await fetchOrder();
    setRefreshing(false);
  }

  useEffect(() => {
    setOrder(null);
    setItems([]);
    setHistory([]);
    setLoading(true);
    fetchOrder();
    if (!orderId) return;
    const channel = supabase.channel(`order-detail-${orderId}-${nanoid()}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${orderId}` }, fetchOrder)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'payments', filter: `order_id=eq.${orderId}` }, fetchOrder)
      .subscribe();
    return () => {
      request.current += 1;
      supabase.removeChannel(channel);
    };
  }, [fetchOrder, orderId]);

  const retry = loadError && (
    <TouchableOpacity accessibilityRole="button" style={{ padding: SPACING.md }} onPress={onRefresh}>
      <Text accessibilityRole="alert" style={styles.error}>{translate("Could not load order details. Tap to retry.")}</Text>
    </TouchableOpacity>
  );
  if (loading && !order) return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <SkeletonRegion label={translate("Loading order details")}>
        <View style={styles.header}>
          <SkeletonLine width={128} height={18} lineHeight={32} />
          <SkeletonLine width={162} lineHeight={16} style={{ marginTop: 4 }} />
        </View>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{translate("Order Status")}</Text>
          <StatusTimelineSkeleton />
        </View>
        <SkeletonBlock height={48} radius={RADIUS.md} style={{ marginBottom: SPACING.xxl }} />
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{translate("Items")}</Text>
          <SkeletonRows count={2} renderRow={() => (
            <View style={styles.item}>
              <View style={styles.itemInfo}><SkeletonLine width="60%" /><SkeletonLine width={24} lineHeight={16} /></View>
              <SkeletonLine width={49} />
            </View>
          )} />
        </View>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{translate("Summary")}</Text>
          <SkeletonRows count={4} renderRow={(index) => (
            <View style={[styles.row, index === 3 && styles.totalRow]}>
              <SkeletonLine width={index === 2 ? 80 : 55} />
              <SkeletonLine width={index === 3 ? 63 : 45} height={index === 3 ? 14 : 10} />
            </View>
          )} />
        </View>
      </SkeletonRegion>
    </ScrollView>
  );
  if (!order) return <View style={styles.center}>{retry || <Text style={styles.error}>{translate("Order not found")}</Text>}</View>;

  const grandTotal = Number(order.total || 0) + Number(order.delivery_charge || 0) + Number(order.platform_fee || 0);
  const paymentStatus = order.payments?.find((payment) => payment.method === 'razorpay')?.status;
  const refundStatus = order.status === 'cancelled' && (paymentStatus === 'refunded' ? 'Refund processed'
    : paymentStatus === 'captured' ? 'Payment captured · Refund review pending' : null);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={activeColor} />}
    >
      {retry}
      {/* Order header */}
      <View style={styles.header}>
        <Text style={styles.orderId}>#{order.id.slice(0, 8).toUpperCase()}</Text>
        <Text style={styles.date}>
          {new Date(order.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
        </Text>
      </View>

      {/* Status timeline */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{translate("Order Status")}</Text>
        <StatusTimeline history={history} currentStatus={order.status} />
        {refundStatus && <Text style={styles.address}>{translate(refundStatus)}</Text>}
      </View>

      {/* Driver tracking (if active) */}
      {order.status !== 'delivered' && order.status !== 'cancelled' && (
        <TouchableOpacity
          style={[styles.trackBtn, { backgroundColor: activeColor, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }]}
          onPress={() => navigation.navigate('OrderTracking', { orderId: order.id })}
          activeOpacity={0.7}
        >
          <Truck size={20} color={COLORS.white} style={{ marginRight: 8 }} />
          <Text style={styles.trackText}>{order.status === 'out_for_delivery' ? translate("Track Delivery Driver") : translate("Track Order")}</Text>
        </TouchableOpacity>
      )}

      {/* Items */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{translate("Items")}</Text>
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
        <Text style={styles.sectionTitle}>{translate("Summary")}</Text>
        <View style={styles.row}><Text style={styles.rowLabel}>{translate("Subtotal")}</Text><Text style={styles.rowValue}>₹{parseFloat(order.total).toLocaleString('en-IN')}</Text></View>
        <View style={styles.row}><Text style={styles.rowLabel}>{translate("Delivery")}</Text><Text style={styles.rowValue}>₹{Number(order.delivery_charge || 0).toLocaleString('en-IN')}</Text></View>
        <View style={styles.row}><Text style={styles.rowLabel}>{translate("Platform Fee")}</Text><Text style={styles.rowValue}>₹{Number(order.platform_fee || 0).toLocaleString('en-IN')}</Text></View>
        <View style={[styles.row, styles.totalRow]}>
          <Text style={styles.totalLabel}>{translate("Total")}</Text>
          <Text style={[styles.totalValue, { color: activeColor }]}>₹{grandTotal.toLocaleString('en-IN')}</Text>
        </View>
      </View>

      {/* Delivery address */}
      {order.delivery_address && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{translate("Delivery Address")}</Text>
          <Text style={styles.address}>{order.delivery_address}</Text>
        </View>
      )}

      {/* Review button */}
      {order.status === 'delivered' && (
        <TouchableOpacity
          style={[styles.reviewBtn, { borderColor: activeColor }]}
          onPress={() => navigation.navigate('Review', { orderId: order.id, storeId: order.store_id, items })}
        >
          <Text style={[styles.reviewText, { color: activeColor }]}>{translate("⭐ Rate Products")}</Text>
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
