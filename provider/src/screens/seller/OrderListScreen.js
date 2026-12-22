import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, ScrollView } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useLiveList } from '../../lib/useLiveList';
import { isAwaitingPayment, money, orderTotal } from '../../lib/orders';
import ScreenStatus from '../../components/ScreenStatus';
import RefreshButton from '../../components/RefreshButton';
import { fetchOrders } from '../../store/slices/sellerSlice';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { Package } from '../../constants/icons';
import Skeleton from '../../components/Skeleton';
import { format } from 'date-fns';

export default function OrderListScreen({ route, navigation }) {
  const dispatch = useDispatch();
  const { store } = useSelector((state) => state.auth);
  const { orders, ordersLoading, errors } = useSelector((state) => state.seller);
  const initialFilter = route.params?.filter || '';
  
  const [filter, setFilter] = useState(initialFilter);

  const refresh = useCallback(() => {
    if (store?.id) dispatch(fetchOrders({ storeId: store.id }));
  }, [dispatch, store?.id]);
  useLiveList('orders', 'store_id', store?.id, refresh);
  useEffect(() => { setFilter(initialFilter); }, [initialFilter]);

  const filteredOrders = orders.filter(o => {
    if (!filter) return true;
    if (filter === 'awaiting_payment') {
      return isAwaitingPayment(o);
    }
    return o.status === filter && !isAwaitingPayment(o);
  });

  const renderItem = ({ item }) => (
    <TouchableOpacity 
      style={styles.card}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`Open order ${item.id.slice(0, 8)}`}
      onPress={() => navigation.navigate('OrderDetail', { orderId: item.id })}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.orderId}>Order #{item.id.slice(0, 8)}</Text>
        <View style={[styles.badge, getStatusStyle(item.status)]}>
          <Text style={styles.badgeText}>{isAwaitingPayment(item) ? 'AWAITING PAYMENT' : item.status.replace(/_/g, ' ').toUpperCase()}</Text>
        </View>
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.itemsCount}>{item.order_items?.length || 0} items</Text>
        <Text style={styles.total}>{money(orderTotal(item))}</Text>
      </View>
      <Text style={styles.date}>{format(new Date(item.created_at), 'dd MMM, hh:mm a')}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Orders</Text>
        <RefreshButton loading={ordersLoading} onPress={refresh} />
      </View>

      <View style={styles.filters}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          {['', 'awaiting_payment', 'pending', 'confirmed', 'processing', 'ready', 'out_for_delivery', 'delivered', 'cancelled'].map((f) => (
            <TouchableOpacity 
              key={f} 
              style={[styles.filterChip, filter === f && styles.filterChipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === f }}
              onPress={() => setFilter(f)}
            >
              <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>
                {f ? f.replace(/_/g, ' ').toUpperCase() : 'ALL'}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {errors.orders && <ScreenStatus message="Unable to load orders." onRetry={refresh} />}
      <FlatList
        data={filteredOrders}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={ordersLoading} onRefresh={refresh} tintColor={COLORS.brand} />}
        ListEmptyComponent={
          ordersLoading ? (
            <View style={styles.list}>
              <Skeleton height={110} style={{ marginBottom: SPACING.md }} />
              <Skeleton height={110} style={{ marginBottom: SPACING.md }} />
              <Skeleton height={110} />
            </View>
          ) : !errors.orders && (
            <View style={styles.empty}>
              <Package color={COLORS.textMuted} size={48} style={styles.emptyIcon} />
              <Text style={styles.emptyText}>No orders found</Text>
            </View>
          )
        }
      />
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
  header: { padding: SPACING.lg, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  title: { ...FONTS.h1, fontSize: 24 },
  filters: { paddingBottom: SPACING.sm },
  filterScroll: { paddingHorizontal: SPACING.lg, gap: SPACING.sm },
  filterChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterChipActive: {
    backgroundColor: COLORS.brand + '20',
    borderColor: COLORS.brand,
  },
  filterText: { ...FONTS.medium, fontSize: 12, color: COLORS.textSecondary },
  filterTextActive: { color: COLORS.brand, fontWeight: '700' },
  list: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 100 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.md },
  orderId: { ...FONTS.semibold, fontSize: 14, fontFamily: 'monospace' },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: RADIUS.sm, borderWidth: 1 },
  badgeText: { ...FONTS.bold, fontSize: 10, color: COLORS.textPrimary },
  cardBody: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.sm },
  itemsCount: { ...FONTS.regular, color: COLORS.textSecondary },
  total: { ...FONTS.bold, fontSize: 16 },
  date: { ...FONTS.caption, fontSize: 12 },
  empty: { alignItems: 'center', justifyContent: 'center', padding: SPACING.xxxl, marginTop: 40 },
  emptyIcon: { marginBottom: 16 },
  emptyText: { ...FONTS.medium, color: COLORS.textSecondary },
});
