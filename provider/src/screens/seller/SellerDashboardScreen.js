import React, { useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import { isAwaitingPayment, money } from '../../lib/orders';
import ScreenStatus from '../../components/ScreenStatus';
import RefreshButton from '../../components/RefreshButton';
import { fetchOrders, fetchCommission } from '../../store/slices/sellerSlice';
import AnimatedPressable from '../../components/AnimatedPressable';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function SellerDashboardScreen({ navigation }) {
  const dispatch = useDispatch();
  const { store } = useSelector((state) => state.auth);
  const { orders, commission, ordersLoading, commissionLoading, errors } = useSelector((state) => state.seller);

  const refresh = useCallback(() => {
    if (!store?.id) return;
    dispatch(fetchOrders({ storeId: store.id }));
    dispatch(fetchCommission(store.id));
  }, [dispatch, store?.id]);
  useFocusEffect(refresh);

  const pendingOrders = orders.filter((o) => o.status === 'pending' && !isAwaitingPayment(o)).length;
  const confirmedOrders = orders.filter((o) => o.status === 'confirmed').length;
  const totalRevenue = orders
    .filter((o) => o.status === 'delivered')
    .reduce((sum, o) => sum + Number(o.total || 0), 0);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl refreshing={ordersLoading} onRefresh={refresh} tintColor={COLORS.brand} />
      }
    >
      <View style={styles.heading}>
        <View style={{ flex: 1 }}>
          <Text style={styles.greeting}>Seller dashboard</Text>
          <Text style={styles.storeName}>{store?.name || 'Your Store'}</Text>
        </View>
        <RefreshButton loading={ordersLoading || commissionLoading} onPress={refresh} />
      </View>
      {errors.orders && <ScreenStatus message="Unable to load orders." onRetry={refresh} />}
      {errors.commission && <ScreenStatus message="Unable to load commission totals." onRetry={refresh} />}

      <View style={styles.cards}>
        <AnimatedPressable
          style={[styles.card, { borderColor: COLORS.warning }]}
          accessibilityRole="button"
          onPress={() => navigation.navigate('OrdersTab', { screen: 'OrderList', params: { filter: 'pending' } })}
        >
          <Text style={styles.cardValue}>{ordersLoading && !orders.length ? '—' : pendingOrders}</Text>
          <Text style={styles.cardLabel}>Pending</Text>
        </AnimatedPressable>

        <AnimatedPressable
          style={[styles.card, { borderColor: COLORS.info }]}
          accessibilityRole="button"
          onPress={() => navigation.navigate('OrdersTab', { screen: 'OrderList', params: { filter: 'confirmed' } })}
        >
          <Text style={styles.cardValue}>{ordersLoading && !orders.length ? '—' : confirmedOrders}</Text>
          <Text style={styles.cardLabel}>Confirmed</Text>
        </AnimatedPressable>

        <View style={[styles.card, { borderColor: COLORS.success }]}>
          <Text style={styles.cardValue}>{ordersLoading && !orders.length ? '—' : money(totalRevenue)}</Text>
          <Text style={styles.cardLabel}>Delivered sales</Text>
        </View>
      </View>

      <AnimatedPressable
        style={styles.commissionCard}
        accessibilityRole="button"
        onPress={() => navigation.navigate('Commission')}
      >
        <Text style={styles.commissionTitle}>Commission</Text>
        <View style={styles.commissionRow}>
          <Text style={styles.commissionRate}>
            {commission.agreement
              ? (commission.agreement.structure === 'flat'
                ? `${money(commission.agreement.rate)} flat`
                : `${commission.agreement.rate}%`)
              : 'Not set'}
          </Text>
          <Text style={styles.commissionTotal}>
            ₹{commission.totalCommission.toLocaleString('en-IN')}
          </Text>
        </View>
      </AnimatedPressable>

      {store?.fulfillment_mode === 'commission_only' && (
        <View style={styles.infoBox}>
          <Text style={styles.infoText}>
            Your store operates in commission-only mode. Inventory and order management is handled by the platform.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.xxl },
  greeting: { ...FONTS.caption, fontSize: 14 },
  storeName: { ...FONTS.h1, fontSize: 24 },
  heading: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.lg, marginBottom: SPACING.lg },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md, marginBottom: SPACING.xxl },
  card: {
    flex: 1,
    minWidth: 115,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderLeftWidth: 3,
  },
  cardValue: { ...FONTS.bold, fontSize: 20, marginBottom: 4 },
  cardLabel: { ...FONTS.caption, fontSize: 12 },
  commissionCard: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.lg,
  },
  commissionTitle: { ...FONTS.semibold, fontSize: 14, marginBottom: 8 },
  commissionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  commissionRate: { ...FONTS.caption, fontSize: 13 },
  commissionTotal: { ...FONTS.bold, fontSize: 18, color: COLORS.brand },
  infoBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  infoText: { ...FONTS.regular, color: COLORS.textSecondary, lineHeight: 20 },
});
