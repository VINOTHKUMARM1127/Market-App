import React, { useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, RefreshControl, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { fetchDeliveryHistory } from '../../store/slices/deliverySlice';
import { Wallet } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { format } from 'date-fns';

export default function EarningsScreen() {
  const dispatch = useDispatch();
  const { deliveryPartner } = useSelector((state) => state.auth);
  const { history, historyLoading, earningsTotals, historyError, totalsError } = useSelector((state) => state.delivery);

  useEffect(() => {
    if (deliveryPartner?.id) {
      dispatch(fetchDeliveryHistory(deliveryPartner.id));
    }
  }, [deliveryPartner?.id]);

  function refresh() {
    if (deliveryPartner?.id) {
      dispatch(fetchDeliveryHistory(deliveryPartner.id));
    }
  }

  const totalEarnings = earningsTotals ? `₹${Number(earningsTotals.total_earnings).toLocaleString('en-IN')}` : '—';
  const totalDeliveries = earningsTotals ? Number(earningsTotals.total_deliveries).toLocaleString('en-IN') : '—';

  const renderItem = ({ item }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.date}>{format(new Date(item.updated_at || item.created_at), 'dd MMM yyyy, hh:mm a')}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>COMPLETED</Text>
        </View>
      </View>
      <View style={styles.cardBody}>
        <View>
          <Text style={styles.orderId}>Order #{item.order_id?.slice(0, 8) || '—'}</Text>
          <Text style={styles.duration}>Delivery time: {
            Math.round((new Date(item.updated_at) - new Date(item.created_at)) / 60000)
          } mins</Text>
        </View>
        <Text style={styles.earning}>₹{Number(item.order?.delivery_partner_earning ?? item.order?.delivery_charge ?? 0).toLocaleString('en-IN')}</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Earnings History</Text>
      </View>

      <View style={styles.summaryContainer}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Total Earnings</Text>
          <Text style={styles.summaryValue}>{totalEarnings}</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Total Deliveries</Text>
          <Text style={styles.summaryValue}>{totalDeliveries}</Text>
        </View>
      </View>

      <FlatList
        data={history}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        ListHeaderComponent={historyError || totalsError ? (
          <View style={styles.loadMessage}>
            {historyError && <Text accessibilityRole="alert" style={styles.emptyDesc}>{historyError}</Text>}
            {totalsError && <Text accessibilityRole="alert" style={styles.emptyDesc}>{totalsError}</Text>}
            <TouchableOpacity accessibilityRole="button" onPress={refresh} disabled={historyLoading}>
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        refreshControl={<RefreshControl refreshing={historyLoading} onRefresh={refresh} tintColor={COLORS.brand} />}
        ListEmptyComponent={historyLoading ? <ActivityIndicator color={COLORS.brand} /> : historyError ? null : (
          <View style={styles.emptyContainer}>
            <Wallet color={COLORS.textMuted} size={48} style={styles.emptyIcon} />
            <Text style={styles.emptyTitle}>No earnings yet</Text>
            <Text style={styles.emptyDesc}>Complete your first delivery to see it here.</Text>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { padding: SPACING.lg, paddingBottom: SPACING.md },
  title: { ...FONTS.h1, fontSize: 24 },
  summaryContainer: { flexDirection: 'row', gap: SPACING.md, paddingHorizontal: SPACING.lg, paddingBottom: SPACING.md },
  summaryCard: { flex: 1, backgroundColor: COLORS.brand + '15', borderRadius: RADIUS.md, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.brand + '40', alignItems: 'center' },
  summaryLabel: { ...FONTS.medium, color: COLORS.brandDark, fontSize: 13, marginBottom: 8 },
  summaryValue: { ...FONTS.bold, fontSize: 24, color: COLORS.brand },
  loadMessage: { alignItems: 'center', gap: SPACING.sm, padding: SPACING.md },
  retryText: { ...FONTS.semibold, color: COLORS.brand },
  list: { padding: SPACING.lg, paddingBottom: 100, gap: SPACING.md },
  card: { backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.border },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.md },
  date: { ...FONTS.medium, color: COLORS.textSecondary, fontSize: 13 },
  badge: { backgroundColor: COLORS.success + '20', paddingHorizontal: 8, paddingVertical: 4, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: COLORS.success },
  badgeText: { ...FONTS.bold, color: COLORS.success, fontSize: 10 },
  cardBody: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  orderId: { ...FONTS.semibold, fontSize: 15, fontFamily: 'monospace', marginBottom: 4 },
  duration: { ...FONTS.caption },
  earning: { ...FONTS.bold, fontSize: 20, color: COLORS.textPrimary },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', padding: SPACING.xxxl, marginTop: 40 },
  emptyIcon: { marginBottom: 16 },
  emptyTitle: { ...FONTS.h3, marginBottom: 8 },
  emptyDesc: { ...FONTS.regular, color: COLORS.textSecondary, textAlign: 'center' },
});
