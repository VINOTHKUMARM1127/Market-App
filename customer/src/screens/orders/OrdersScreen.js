import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, SectionList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { showAlert } from '../../lib/alert';
import { useSelector, useDispatch } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { addToCartWithSync } from '../../store/slices/cartSlice';
import { fetchCatalogProducts } from '../../lib/productHelpers';
import ImageWithFallback from '../../components/ImageWithFallback';
import RequireLogin from '../../components/RequireLogin';
import { ClipboardList, Truck, CheckCircle, MapPin, RotateCcw, AlertTriangle } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

const STATUS_COLORS = {
  pending: '#f59e0b', confirmed: '#3b82f6', processing: '#8b5cf6',
  ready: '#06b6d4', out_for_delivery: '#f97316', delivered: '#22c55e', cancelled: '#ef4444',
};

export default function OrdersScreen({ navigation }) {
  const { profile } = useSelector((state) => state.auth);
  const activeColor = useSelector(selectActiveColor);
  const dispatch = useDispatch();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('store');

  const fetchOrders = useCallback(async () => {
    if (!profile) { setLoading(false); return; }
    
    try {
      const [ordersRes, servicesRes] = await Promise.all([
        supabase
          .from('orders')
          .select('*, section:sections(name, theme_color), order_items(*), payments(status, method)')
          .eq('customer_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('service_requests')
          .select('*, service:categories(name, image_url)')
          .eq('customer_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(50)
      ]);

      const productOrders = ordersRes.data || [];
      const serviceRequests = servicesRes.data || [];

      const mappedServices = serviceRequests.map(sr => ({
        id: sr.id,
        created_at: sr.created_at,
        status: sr.status,
        total: 0,
        section: { name: 'Services', theme_color: null },
        order_items: [{
          product_id: sr.category_id || sr.service_id,
          product_name: sr.service?.name || 'Service Request',
          images: sr.service?.image_url ? [sr.service.image_url] : [],
          product_image: sr.service?.image_url ? [sr.service.image_url] : [],
          quantity: 1,
        }],
        isServiceRequest: true
      }));

      const allOrders = [...productOrders, ...mappedServices].sort(
        (a, b) => new Date(b.created_at) - new Date(a.created_at)
      );

      setOrders(allOrders);
    } catch (err) {
      console.error('Error fetching orders:', err);
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useFocusEffect(useCallback(() => { fetchOrders(); }, [fetchOrders]));

  useEffect(() => {
    if (!profile) return;
    const channel = supabase
      .channel('customer-orders-changes')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'orders',
        filter: `customer_id=eq.${profile.id}`
      }, () => {
        fetchOrders();
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'service_requests',
        filter: `customer_id=eq.${profile.id}`
      }, () => {
        fetchOrders();
      })
      .subscribe();
      
    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile, fetchOrders]);

  async function onRefresh() {
    setRefreshing(true);
    await fetchOrders();
    setRefreshing(false);
  }

  async function handleReorder(order) {
    if (order.isServiceRequest) {
      showAlert('Cannot reorder', 'Service requests cannot be reordered directly. Please create a new service request.');
      return;
    }
    const orderItems = order.order_items || [];
    if (orderItems.length === 0) {
      showAlert('Nothing to reorder', "This order doesn't have any items on record.");
      return;
    }
    
    // Fetch current prices and variant info
    const productIds = orderItems.map(oi => oi.product_id);
    const currentProducts = await fetchCatalogProducts({
      storeContext: order.store_id
        ? { id: order.store_id, isAdminStore: false }
        : { isAdminStore: true },
      productIds,
    });
    const productMap = new Map(currentProducts.map(p => [p.id, p]));

    for (const oi of orderItems) {
      const current = productMap.get(oi.product_id);
      if (!current) continue; // Product no longer available
      const variant = current.variants?.find(v => v.id === oi.variant_id) ||
                      current.variants?.find(v => v.is_default) ||
                      current.variants?.[0];
      dispatch(addToCartWithSync({
        userId: profile?.id,
        item: {
          productId: oi.product_id,
          productName: current.name,
          unitPrice: variant?.price ?? current.price ?? 0,
          quantity: oi.quantity || 1,
          images: current.images,
          unit: variant?.label || '',
          variantId: variant?.id || oi.variant_id || null,
          storeId: order.store_id || null,
          storeName: order.store_name || null,
          sectionId: order.section_id || null,
        }
      }));
    }
    navigation.navigate('CartTab', { screen: 'Cart' });
  }

  const { isDesktop } = useResponsiveLayout();

  if (!profile) {
    return (
      <View style={styles.empty}>
        <ClipboardList size={48} color={COLORS.textMuted} />
        <Text style={styles.emptyTitle}>Sign in to view your orders</Text>
        <TouchableOpacity
          style={styles.btn}
          onPress={() => navigation.navigate('ProfileTab')}
        >
          <Text style={[styles.btnText, { color: activeColor }]}>Go to Profile</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator style={{ marginTop: 100 }} color={activeColor} />
      </View>
    );
  }

  // Filter by tab: 'store' shows non-service orders, 'service' shows service orders
  const isServiceOrder = (o) => o.section?.name?.toLowerCase() === 'services';
  const tabFiltered = orders.filter(o => activeTab === 'service' ? isServiceOrder(o) : !isServiceOrder(o));
  const activeOrders = tabFiltered.filter(o => o.status !== 'delivered' && o.status !== 'cancelled');
  const pastOrders = tabFiltered.filter(o => o.status === 'delivered' || o.status === 'cancelled');

  const sections = [
    { title: 'Active Orders', data: activeOrders },
    { title: 'Past Orders', data: pastOrders },
  ].filter(s => s.data.length > 0);

  function renderOrderCard(item, isActive) {
    // Determine the first product name/image
    let firstItemName = 'Order Items';
    let itemCount = 0;
    
    if (item.order_items && item.order_items.length > 0) {
      firstItemName = item.order_items[0].product_name;
      itemCount = item.order_items.length;
    }

    // Fallback images if no order items data or no images (we'll just use a placeholder)
    const firstItem = item.order_items?.[0];
    const imgUrl = firstItem?.product_image?.[0] || firstItem?.images?.[0] || null;

    // Status logic
    let displayStatus = item.status.replace(/_/g, ' ').toUpperCase();
    let pillColor = isActive ? activeColor : COLORS.textSecondary;
    let pillBg = isActive ? activeColor + '20' : COLORS.surface;
    let Icon = isActive ? Truck : CheckCircle;
    
    const payment = item.payments && item.payments.length > 0 ? item.payments[0] : null;

    if (item.status === 'pending' && item.payment_method === 'razorpay') {
      displayStatus = 'AWAITING PAYMENT';
      pillColor = STATUS_COLORS.pending;
      pillBg = STATUS_COLORS.pending + '20';
      Icon = ClipboardList;
    } else if (item.status === 'confirmed') {
      displayStatus = 'ORDER CONFIRMED';
      pillColor = STATUS_COLORS.delivered; // using green for confirmed
      pillBg = STATUS_COLORS.delivered + '20';
      Icon = CheckCircle;
    } else if (item.status === 'cancelled' && payment?.status === 'failed') {
      displayStatus = 'PAYMENT FAILED';
      pillColor = STATUS_COLORS.cancelled;
      pillBg = STATUS_COLORS.cancelled + '20';
      Icon = AlertTriangle;
    } else if (item.status === 'cancelled') {
      displayStatus = 'CANCELLED';
      pillColor = STATUS_COLORS.cancelled;
      pillBg = STATUS_COLORS.cancelled + '20';
      Icon = CheckCircle; // generic for past
    }

    if (isDesktop) {
      return (
        <TouchableOpacity
          key={item.id}
          style={styles.desktopRow}
          activeOpacity={item.isServiceRequest ? 1 : 0.7}
          onPress={() => {
            if (!item.isServiceRequest) navigation.navigate('OrderDetail', { orderId: item.id });
          }}
        >
          <Text style={[styles.orderId, { flex: 1 }]}>#{item.id.slice(0, 8).toUpperCase()}</Text>
          <Text style={[styles.orderDate, { flex: 1 }]}>
            {new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
          </Text>
          <View style={{ flex: 1, alignItems: 'flex-start' }}>
            <View style={[isActive ? styles.statusPill : styles.statusPillPast, { backgroundColor: pillBg }]}>
              <Icon size={12} color={pillColor} />
              <Text style={[isActive ? styles.statusText : styles.statusTextPast, { color: pillColor }]}>
                {displayStatus}
              </Text>
            </View>
          </View>
          <Text style={[styles.totalPrice, { flex: 1 }, isActive && { color: activeColor }]}>
            ₹{parseFloat(item.total).toLocaleString('en-IN')}
          </Text>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            {isActive ? (
              <TouchableOpacity onPress={() => navigation.navigate('OrderTracking', { orderId: item.id })}>
                <Text style={{ color: activeColor, ...FONTS.bold }}>Track</Text>
              </TouchableOpacity>
            ) : (
              <Text style={{ color: COLORS.textSecondary, ...FONTS.bold }}>Details</Text>
            )}
          </View>
        </TouchableOpacity>
      );
    }

    return (
      <TouchableOpacity
        key={item.id}
        style={styles.card}
        activeOpacity={item.isServiceRequest ? 1 : 0.7}
        onPress={() => {
          if (!item.isServiceRequest) {
            navigation.navigate('OrderDetail', { orderId: item.id });
          }
        }}
      >
        {/* Header */}
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.orderId}>Order #{item.id.slice(0, 8).toUpperCase()}</Text>
            <Text style={styles.orderDate}>
              {new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric' })}
            </Text>
          </View>
          
          <View style={[isActive ? styles.statusPill : styles.statusPillPast, { backgroundColor: pillBg }]}>
            <Icon size={12} color={pillColor} />
            <Text style={[isActive ? styles.statusText : styles.statusTextPast, { color: pillColor }]}>
              {displayStatus}
            </Text>
          </View>
        </View>

        {/* Body */}
        <View style={styles.cardBody}>
          <ImageWithFallback 
            uri={imgUrl} 
            style={[styles.thumbnail, !isActive && { opacity: 0.7 }]} 
          />
          <View style={styles.cardDetails}>
            <Text style={styles.productName} numberOfLines={1}>{item.section?.name || 'Order'}</Text>
            <Text style={styles.itemCountText}>
              {itemCount} {itemCount === 1 ? 'item' : 'items'}
              {isActive && ' • In Progress'}
            </Text>
          </View>
          <Text style={[styles.totalPrice, isActive && { color: activeColor }]}>
            ₹{parseFloat(item.total).toLocaleString('en-IN')}
          </Text>
        </View>

        {/* Footer Actions */}
        {!item.isServiceRequest && (
          <View style={styles.cardFooter}>
            {isActive ? (
              <TouchableOpacity 
                style={[styles.actionBtnPrimary, { backgroundColor: activeColor }]}
                onPress={() => navigation.navigate('OrderTracking', { orderId: item.id })}
              >
                <MapPin size={16} color={COLORS.white} />
                <Text style={styles.actionBtnTextPrimary}>Track Order</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.pastActionsRow}>
                <TouchableOpacity 
                  style={styles.actionBtnSecondary}
                  onPress={() => navigation.navigate('OrderDetail', { orderId: item.id })}
                >
                  <Text style={styles.actionBtnTextSecondary}>Details</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.actionBtnPrimaryLow}
                  onPress={() => handleReorder(item)}
                >
                  <RotateCcw size={16} color={COLORS.textPrimary} />
                  <Text style={styles.actionBtnTextPrimaryLow}>Reorder</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
      </TouchableOpacity>
    );
  }

  return (
    <RequireLogin>
      <View style={styles.container}>
      <SectionList
        style={styles.sectionsContainer}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={activeColor} />}
        sections={sections}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={styles.tabContainer}>
            <View style={styles.tabBg}>
              <TouchableOpacity 
                style={[styles.tab, activeTab === 'store' && { backgroundColor: activeColor }]} 
                onPress={() => setActiveTab('store')}
              >
                <Text style={[styles.tabText, activeTab === 'store' && styles.tabTextActive]}>Store</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.tab, activeTab === 'service' && { backgroundColor: activeColor }]} 
                onPress={() => setActiveTab('service')}
              >
                <Text style={[styles.tabText, activeTab === 'service' && styles.tabTextActive]}>Service</Text>
              </TouchableOpacity>
            </View>
          </View>
        }
        ListEmptyComponent={
          orders.length === 0 ? (
            <View style={styles.empty}>
              <ClipboardList size={48} color={COLORS.textMuted} />
              <Text style={styles.emptyTitle}>No orders yet</Text>
            </View>
          ) : (
            <View style={styles.empty}>
              <ClipboardList size={48} color={COLORS.textMuted} />
              <Text style={styles.emptyTitle}>No {activeTab} orders</Text>
            </View>
          )
        }
        renderItem={({ item, section }) => renderOrderCard(item, section.title === 'Active Orders')}
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionTitle}>{section.title}</Text>
        )}
      />
      </View>
    </RequireLogin>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scrollContent: { paddingBottom: 100 },
  
  tabContainer: { alignItems: 'center', marginVertical: SPACING.lg },
  tabBg: { 
    flexDirection: 'row', 
    backgroundColor: COLORS.surfaceLight, 
    borderRadius: 30, 
    padding: 4, 
    width: '70%',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 26, alignItems: 'center' },
  tabText: { ...FONTS.bold, fontSize: 14, color: COLORS.textSecondary },
  tabTextActive: { color: COLORS.white },
  
  sectionsContainer: { paddingHorizontal: SPACING.lg, maxWidth: 1200, width: '100%', alignSelf: 'center' },
  section: { marginBottom: SPACING.xl },
  sectionTitle: { ...FONTS.h3, fontSize: 18, marginBottom: SPACING.md },
  
  desktopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceLight,
    padding: SPACING.lg,
    marginBottom: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },

  card: { 
    backgroundColor: COLORS.surfaceLight, 
    borderRadius: RADIUS.xl, 
    padding: SPACING.lg, 
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  cardHeader: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'flex-start',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    paddingBottom: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  orderId: { ...FONTS.bold, fontSize: 14 },
  orderDate: { ...FONTS.medium, fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  statusPill: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: 4, 
    paddingHorizontal: 10, 
    paddingVertical: 4, 
    borderRadius: 16 
  },
  statusText: { ...FONTS.bold, fontSize: 10, textTransform: 'uppercase' },
  statusPillPast: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: 4, 
    backgroundColor: COLORS.surface, 
    paddingHorizontal: 10, 
    paddingVertical: 4, 
    borderRadius: 16 
  },
  statusTextPast: { ...FONTS.bold, fontSize: 10, color: COLORS.textSecondary, textTransform: 'uppercase' },
  
  cardBody: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
  },
  thumbnail: {
    width: 60,
    height: 60,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  cardDetails: {
    flex: 1,
    marginLeft: SPACING.md,
  },
  productName: { ...FONTS.bold, fontSize: 16 },
  itemCountText: { ...FONTS.medium, fontSize: 12, color: COLORS.textSecondary, marginTop: 4 },
  totalPrice: { ...FONTS.bold, fontSize: 18 },
  
  cardFooter: {
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
  },
  actionBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 20,
    alignSelf: 'flex-end',
    paddingHorizontal: SPACING.xl,
  },
  actionBtnTextPrimary: { ...FONTS.bold, fontSize: 14, color: COLORS.white },
  
  pastActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.md,
  },
  actionBtnSecondary: {
    paddingVertical: 8,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  actionBtnTextSecondary: { ...FONTS.bold, fontSize: 14, color: COLORS.textSecondary },
  actionBtnPrimaryLow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  actionBtnTextPrimaryLow: { ...FONTS.bold, fontSize: 14, color: COLORS.textPrimary },

  empty: { alignItems: 'center', paddingTop: 100 },
  emptyTitle: { ...FONTS.h2, marginTop: SPACING.xl },
  btn: { padding: SPACING.md, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.border, marginTop: SPACING.lg },
  btnText: { ...FONTS.medium },
});
