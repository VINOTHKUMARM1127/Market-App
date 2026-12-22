import { earningLabel, deliveryTime } from '../../lib/earnings';
import React, { useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, RefreshControl } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { fetchDeliveryHistory } from '../../store/slices/deliverySlice';
import { Wallet } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { format } from 'date-fns';

export default function EarningsScreen() {
  const dispatch = useDispatch();
  const { deliveryPartner } = useSelector((state) => state.auth);
  const { history, historyLoading, earnings, historyError } = useSelector((state) => state.delivery);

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

  const renderItem = ({ item }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.date}>{item.delivered_at ? format(new Date(item.delivered_at), 'dd MMM yyyy, hh:mm a') : 'Delivery date unavailable'}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>COMPLETED</Text>
        </View>
      </View>
      <View style={styles.cardBody}>
        <View>
          <Text style={styles.orderId}>Order #{item.order_id?.slice(0, 8) || '—'}</Text>
          <Text style={styles.duration}>Pickup to delivery: {deliveryTime(item)}</Text>
        </View>
        <Text style={styles.earning}>{earningLabel(item.order)}</Text>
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
          <Text style={styles.summaryValue}>{earnings && !historyError ? '₹' + Number(earnings.total_earnings).toLocaleString('en-IN') : '—'}</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Total Deliveries</Text>
          <Text style={styles.summaryValue}>{historyError ? '—' : earnings?.total_deliveries ?? '—'}</Text>
        </View>
      </View>

      <FlatList
        data={history}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={historyLoading} onRefresh={refresh} tintColor={COLORS.brand} />}
        ListFooterComponent={historyError ? (
          <Text accessibilityRole="button" onPress={refresh} style={styles.emptyDesc}>{historyError}</Text>
        ) : !historyLoading && history.length < earnings?.total_deliveries ? (
          <Text accessibilityRole="button" style={styles.earning}
            onPress={() => dispatch(fetchDeliveryHistory({ partnerId: deliveryPartner.id, more: true }))}>
            Load older deliveries
          </Text>
        ) : null}
        ListEmptyComponent={historyError || historyLoading || !earnings ? null :
          <View style={styles.emptyContainer}>
            <Wallet color={COLORS.textMuted} size={48} style={styles.emptyIcon} />
            <Text style={styles.emptyTitle}>No earnings yet</Text>
            <Text style={styles.emptyDesc}>Complete your first delivery to see it here.</Text>
          </View>
        }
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
