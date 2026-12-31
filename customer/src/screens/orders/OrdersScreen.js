import { nanoid } from '@reduxjs/toolkit';
import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import { readPages } from '../../lib/pages';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import { displaySlot } from '../../../../shared/appointment';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, SectionList, TouchableOpacity, StyleSheet, RefreshControl, Platform } from 'react-native';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { showAlert } from '../../lib/alert';
import { useSelector, useDispatch } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { addToCartWithSync } from '../../store/slices/cartSlice';
import { fetchCatalogProducts } from '../../lib/productHelpers';
import FirstProductPhoto from '../../components/ProductPhoto';
import RequireLogin from '../../components/RequireLogin';
import StatusTimeline from '../../components/StatusTimeline';
import { ClipboardList, Truck, CheckCircle, MapPin, RotateCcw, AlertTriangle } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

const SERVICE_STATUS = {
  pending: 'Submitted', contacted: 'Contacted', in_progress: 'Scheduled',
  completed: 'Completed', cancelled: 'Cancelled',
};

const orderTotal = (order) => Number(order.total || 0) + Number(order.delivery_charge || 0) + Number(order.platform_fee || 0);

const STATUS_COLORS = {
  pending: '#f59e0b', confirmed: '#3b82f6', processing: '#8b5cf6',
  ready: '#06b6d4', out_for_delivery: '#f97316', delivered: '#22c55e', cancelled: '#ef4444',
};

export default function OrdersScreen({ navigation, route }) {
  useCustomerLanguage();
  const { profile } = useSelector((state) => state.auth);
  const activeColor = useSelector(selectActiveColor);
  const dispatch = useDispatch();
  const [productOrders, setProductOrders] = useState([]);
  const [serviceOrders, setServiceOrders] = useState([]);
  const request = useRef(0);
  const [tabLoading, setTabLoading] = useState({ store: true, service: true });
  const [tabLoaded, setTabLoaded] = useState({});
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('store');
  const [stage, setStage] = useState('active');
  const [selectedId, setSelectedId] = useState(null);
  const [cancellingService, setCancellingService] = useState(null);
  const [loadErrors, setLoadErrors] = useState({});
  const customerId = profile?.id;

  useEffect(() => {
    if (route.params?.serviceRequests) {
      setActiveTab('service');
      setStage('active');
      navigation.setParams({ serviceRequests: undefined });
    }
  }, [navigation, route.params?.serviceRequests]);

  useEffect(() => {
    setProductOrders([]);
    setServiceOrders([]);
    setLoadErrors({});
    setTabLoaded({});
    setTabLoading({ store: Boolean(customerId), service: Boolean(customerId) });
    return () => { request.current += 1; };
  }, [customerId]);

  const fetchOrders = useCallback(async () => {
    if (!customerId) return;
    const requestId = ++request.current;
    setTabLoading({ store: true, service: true });
    setLoadErrors({});

    async function loadTab(tab, query, onLoad) {
      try {
        const data = await readPages(query, 50);
        if (requestId === request.current) {
          onLoad(data || []);
          setTabLoaded((current) => ({ ...current, [tab]: true }));
        }
      } catch {
        if (requestId === request.current) {
          setLoadErrors((current) => ({ ...current,
            [tab]: tab === 'store' ? 'Could not load product orders.' : 'Could not load service requests.',
          }));
        }
      } finally {
        if (requestId === request.current) setTabLoading((current) => ({ ...current, [tab]: false }));
      }
    }

    await Promise.all([
      loadTab('store', () => supabase.from('orders')
        .select('*, section:sections(name, theme_color), order_items(*, product:products!order_items_product_id_fkey(images)), payments(status, method)', { count: 'exact' })
        .eq('customer_id', customerId).order('created_at', { ascending: false }).order('id'), setProductOrders),
      loadTab('service', () => supabase.from('service_requests')
        .select('*, service:categories!fk_service_requests_category(name, image_url)', { count: 'exact' })
        .eq('customer_id', customerId).order('created_at', { ascending: false }).order('id'),
      (rows) => setServiceOrders(rows.map((row) => ({
        id: row.id,
        created_at: row.created_at,
        status: row.status,
        providerResponse: row.provider_response,
        scheduledAt: row.scheduled_at,
        preferredTime: row.preferred_time,
        section: { name: 'Services' },
        order_items: [{
          id: row.id,
          product_id: row.category_id || row.service_id,
          product_name: row.service?.name || 'Service Request',
          images: row.service?.image_url ? [row.service.image_url] : [],
          quantity: 1,
        }],
        isServiceRequest: true,
      })))),
    ]);
  }, [customerId]);

  useFocusEffect(useCallback(() => { fetchOrders(); }, [fetchOrders]));

  useEffect(() => {
    if (!customerId) return;
    const channel = supabase
      .channel(`customer-orders-changes-${nanoid()}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'orders',
        filter: `customer_id=eq.${customerId}`
      }, () => {
        fetchOrders();
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'service_requests',
        filter: `customer_id=eq.${customerId}`
      }, () => {
        fetchOrders();
      })
      .subscribe();
      
    return () => {
      supabase.removeChannel(channel);
    };
  }, [customerId, fetchOrders]);

  async function onRefresh() {
    setRefreshing(true);
    await fetchOrders();
    setRefreshing(false);
  }

  function cancelService(requestId) {
    if (cancellingService) return;
    showAlert(translate("Cancel service request?"), translate("This will cancel the request and any scheduled appointment."), [
      { text: translate("Keep request"), style: 'cancel' },
      {
        text: translate("Cancel request"), style: 'destructive', onPress: async () => {
          setCancellingService(requestId);
          try {
            const { error } = await supabase.rpc('change_service_appointment', {
              p_request_id: requestId, p_action: 'cancel',
            });
            if (error) throw error;
            setServiceOrders((current) => current.map((request) => request.id === requestId
              ? { ...request, status: 'cancelled', providerResponse: null, scheduledAt: null } : request));
            await fetchOrders();
          } catch (error) {
            showAlert(translate("Could not cancel the request"), error.message || translate("Try again."));
          } finally {
            setCancellingService(null);
          }
        },
      },
    ]);
  }

  async function handleReorder(order) {
    if (order.isServiceRequest) {
      showAlert(translate("Cannot reorder"), translate("Service requests cannot be reordered directly. Please create a new service request."));
      return;
    }
    const orderItems = order.order_items || [];
    if (orderItems.length === 0) {
      showAlert(translate("Nothing to reorder"), translate("This order doesn't have any items on record."));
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
      if (current.variant_pricing && !current.variants?.some(v => v.id === oi.variant_id)) {
        showAlert(translate("Select a pack"), translate("The previous pack is unavailable. Choose an available pack from the store."));
        continue;
      }
      const variant = current.variants?.find(v => v.id === oi.variant_id) ||
                      current.variants?.find(v => v.is_default) ||
                      current.variants?.[0];
      dispatch(addToCartWithSync({
        userId: profile?.id,
        item: {
          productId: oi.product_id,
          itemType: current.category?.item_type || current.item_type || 'physical',
          stock_quantity: variant?.stock_quantity ?? current.stock_quantity,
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
        <Text style={styles.emptyTitle}>{translate("Sign in to view your orders")}</Text>
        <TouchableOpacity
          style={styles.btn}
          onPress={() => navigation.navigate('ProfileTab')}
        >
          <Text style={[styles.btnText, { color: activeColor }]}>{translate("Go to Profile")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Top toggle: Product orders | Service requests; second toggle: Active | Past
  const tabFiltered = activeTab === 'service' ? serviceOrders : productOrders;
  const loadError = loadErrors[activeTab];
  const isDone = (o) => o.status === 'delivered' || o.status === 'cancelled' || o.status === 'completed' || o.status === 'rejected';
  const activeOrders = tabFiltered.filter(o => !isDone(o));
  const pastOrders = tabFiltered.filter(isDone);
  const accent = activeTab === 'service' ? COLORS.service : COLORS.brand;
  const showSkeleton = tabLoading[activeTab] && !tabLoaded[activeTab];
  const listData = stage === 'active' ? activeOrders : pastOrders;
  const sections = listData.length > 0 ? [{ title: stage === 'active' ? translate("Active") : translate("Past"), data: listData }] : [];

  function renderOrderCard(item, isActive) {
    // Determine the first product name/image
    let firstItemName = 'Order Items';
    let itemCount = 0;
    
    if (item.order_items && item.order_items.length > 0) {
      firstItemName = item.order_items[0].product_name;
      itemCount = item.order_items.length;
    }

    const firstItem = item.order_items?.[0];
    const photos = item.isServiceRequest ? firstItem?.images : firstItem?.product?.images;

    // Status logic
    let displayStatus = item.status.replace(/_/g, ' ').toUpperCase();
    let pillColor = isActive ? activeColor : COLORS.textSecondary;
    let pillBg = isActive ? activeColor + '20' : COLORS.surface;
    let Icon = isActive ? Truck : CheckCircle;
    
    const payment = item.payments && item.payments.length > 0 ? item.payments[0] : null;

    if (item.isServiceRequest) {
      displayStatus = item.status === 'contacted' && item.providerResponse === 'pending' ? 'PROVIDER ASSIGNED' : (SERVICE_STATUS[item.status] || item.status).toUpperCase();
    } else if (item.status === 'pending' && item.payment_method === 'razorpay') {
      displayStatus = 'AWAITING PAYMENT';
      pillColor = STATUS_COLORS.pending;
      pillBg = STATUS_COLORS.pending + '20';
      Icon = ClipboardList;
    } else if (item.status === 'confirmed') {
      displayStatus = 'ORDER CONFIRMED';
      pillColor = STATUS_COLORS.delivered; // using green for confirmed
      pillBg = STATUS_COLORS.delivered + '20';
      Icon = CheckCircle;
    } else if (item.status === 'cancelled' && payment?.status === 'refunded') {
      displayStatus = 'REFUNDED';
    } else if (item.status === 'cancelled' && payment?.method === 'razorpay' && payment.status === 'captured') {
      displayStatus = 'REFUND REVIEW';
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

    return (
      <TouchableOpacity
        key={item.id}
        style={[styles.card, isDesktop && selectedId === item.id && { borderColor: accent, borderWidth: 2 }]}
        activeOpacity={item.isServiceRequest && !isDesktop ? 1 : 0.7}
        onPress={() => {
          if (isDesktop) { setSelectedId(item.id); return; }
          if (!item.isServiceRequest) {
            navigation.navigate('OrderDetail', { orderId: item.id });
          }
        }}
      >
        {/* Header */}
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.orderId}>{item.isServiceRequest ? translate("Request") : translate("Order")} #{item.id.slice(0, 8).toUpperCase()}</Text>
            <Text style={styles.orderDate}>
              {new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric' })}
            </Text>
          </View>
          
          <View style={[isActive ? styles.statusPill : styles.statusPillPast, { backgroundColor: pillBg }]}>
            <Icon size={12} color={pillColor} />
            <Text style={[isActive ? styles.statusText : styles.statusTextPast, { color: pillColor }]}>
              {translate(displayStatus)}
            </Text>
          </View>
        </View>

        {/* Body */}
        <View style={styles.cardBody}>
          <FirstProductPhoto
            images={photos}
            name={firstItemName}
            style={[styles.thumbnail, !isActive && { opacity: 0.7 }]} 
          />
          <View style={styles.cardDetails}>
            <Text style={styles.productName} numberOfLines={1}>{item.isServiceRequest ? (item.order_items?.[0]?.product_name || translate("Service request")) : (item.section?.name || translate("Order"))}</Text>
            <Text style={styles.itemCountText}>
              {item.isServiceRequest
                ? (item.scheduledAt ? displaySlot(item.scheduledAt) : item.preferredTime ? displaySlot(item.preferredTime) : translate("Service request"))
                : `${itemCount} ${itemCount === 1 ? 'item' : 'items'}`}
            </Text>
          </View>
          {!item.isServiceRequest && (
            <Text style={[styles.totalPrice, isActive && { color: activeColor }]}>
              ₹{orderTotal(item).toLocaleString('en-IN')}
            </Text>
          )}
        </View>

        {/* Footer Actions */}
        {item.isServiceRequest && isActive && (
          <View style={styles.cardFooter}>
            <TouchableOpacity accessibilityRole="button" onPress={() => cancelService(item.id)}
              disabled={Boolean(cancellingService)} style={styles.actionBtnSecondary}>
              <Text style={styles.actionBtnTextSecondary}>{translate("Cancel Request")}</Text>
            </TouchableOpacity>
          </View>
        )}
        {!item.isServiceRequest && (
          <View style={styles.cardFooter}>
            {isActive ? (
              <TouchableOpacity 
                style={[styles.actionBtnPrimary, { backgroundColor: activeColor }]}
                onPress={() => item.status === 'pending' && item.payment_method === 'razorpay'
                  ? navigation.navigate('CartTab', { screen: 'Payment', params: { orderId: item.id } })
                  : navigation.navigate('OrderTracking', { orderId: item.id })}
              >
                <MapPin size={16} color={COLORS.white} />
                <Text style={styles.actionBtnTextPrimary}>{item.status === 'pending' && item.payment_method === 'razorpay' ? translate("Continue Payment") : translate("Track Order")}</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.pastActionsRow}>
                <TouchableOpacity 
                  style={styles.actionBtnSecondary}
                  onPress={() => navigation.navigate('OrderDetail', { orderId: item.id })}
                >
                  <Text style={styles.actionBtnTextSecondary}>{translate("Details")}</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.actionBtnPrimaryLow}
                  onPress={() => handleReorder(item)}
                >
                  <RotateCcw size={16} color={COLORS.textPrimary} />
                  <Text style={styles.actionBtnTextPrimaryLow}>{translate("Reorder")}</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
      </TouchableOpacity>
    );
  }

  function renderDetailPanel() {
    const sel = listData.find((o) => o.id === selectedId) || listData[0];
    if (!sel) {
      return (
        <View style={styles.panel}>
          <ClipboardList size={40} color={COLORS.textMuted} />
          <Text style={styles.panelEmpty}>{translate("Select an order to see its progress")}</Text>
        </View>
      );
    }
    const isSvc = !!sel.isServiceRequest;
    const rows = sel.order_items || [];
    return (
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>{isSvc ? translate("Request") : translate("Order")} #{sel.id.slice(0, 8).toUpperCase()}</Text>
        <Text style={styles.panelDate}>
          {new Date(sel.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: 'numeric' })}
        </Text>
        {!isSvc && (
          <View style={{ marginTop: 20 }}>
            <StatusTimeline history={[]} currentStatus={sel.status} />
          </View>
        )}
        {isSvc && <Text style={styles.panelDate}>
          {sel.status === 'contacted' && sel.providerResponse === 'pending' ? translate("Provider assigned") : translate(SERVICE_STATUS[sel.status])}
          {sel.scheduledAt ? ` · ${displaySlot(sel.scheduledAt)}` : ''}
        </Text>}
        <View style={styles.panelDivider} />
        {rows.map((r) => (
          <View key={r.id} style={styles.panelItem}>
            <Text style={styles.panelItemName} numberOfLines={2}>{r.product_name}</Text>
            <Text style={styles.panelItemQty}>×{r.quantity}</Text>
          </View>
        ))}
        {!isSvc && (
          <View style={[styles.panelItem, { marginTop: 8 }]}>
            <Text style={styles.panelTotalLabel}>{translate("Total")}</Text>
            <Text style={[styles.panelTotal, { color: accent }]}>₹{orderTotal(sel).toLocaleString('en-IN')}</Text>
          </View>
        )}
        {!isSvc && (
          <View style={styles.panelActions}>
            <TouchableOpacity style={[styles.panelBtn, { backgroundColor: accent }]}
              onPress={() => sel.status === 'pending' && sel.payment_method === 'razorpay'
                ? navigation.navigate('CartTab', { screen: 'Payment', params: { orderId: sel.id } })
                : navigation.navigate(isDone(sel) ? 'OrderDetail' : 'OrderTracking', { orderId: sel.id })}>
              <Text style={styles.panelBtnText}>{isDone(sel) ? translate("View details")
                : sel.status === 'pending' && sel.payment_method === 'razorpay' ? translate("Continue Payment") : translate("Track order")}</Text>
            </TouchableOpacity>
            {isDone(sel) && (
              <TouchableOpacity style={[styles.panelBtn, styles.panelBtnGhost]} onPress={() => handleReorder(sel)}>
                <Text style={[styles.panelBtnText, { color: COLORS.textPrimary }]}>{translate("Reorder")}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>
    );
  }

  return (
    <RequireLogin>
      <View style={styles.container}>
      <View style={isDesktop ? styles.deskWrap : { flex: 1 }}>
      <SectionList
        style={[styles.sectionsContainer, isDesktop && styles.sectionsDesktop]}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={activeColor} />}
        sections={sections}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={styles.tabContainer}>
            <View style={styles.tabBg}>
              <TouchableOpacity style={[styles.tab, activeTab === 'store' && { backgroundColor: COLORS.brand }]} onPress={() => setActiveTab('store')}>
                <Text style={[styles.tabText, activeTab === 'store' && styles.tabTextActive]}>{translate("Product orders")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.tab, activeTab === 'service' && { backgroundColor: COLORS.service }]} onPress={() => setActiveTab('service')}>
                <Text style={[styles.tabText, activeTab === 'service' && styles.tabTextActive]}>{translate("Service requests")}</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.stageRow}>
              {[['active', translate('Active') + (showSkeleton ? '' : ' (' + activeOrders.length + ')')], ['past', translate('Past') + (showSkeleton ? '' : ' (' + pastOrders.length + ')')]].map(([k, label]) => (
                <TouchableOpacity key={k} onPress={() => setStage(k)} style={[styles.stageChip, stage === k && { borderColor: accent, backgroundColor: accent + '14' }]}>
                  <Text style={[styles.stageText, stage === k && { color: accent }]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {loadError && (
              <TouchableOpacity accessibilityRole="button" onPress={onRefresh}>
                <Text accessibilityRole="alert" style={{ color: COLORS.danger, padding: SPACING.md }}>{loadError} {translate("Tap to retry.")}</Text>
              </TouchableOpacity>
            )}
          </View>
        }
        ListEmptyComponent={
          showSkeleton ? <OrderListSkeleton service={activeTab === 'service'} active={stage === 'active'} /> :
          loadError ? null : tabFiltered.length === 0 ? (
            <View style={styles.empty}>
              <ClipboardList size={48} color={COLORS.textMuted} />
              <Text style={styles.emptyTitle}>{activeTab === 'service' ? translate("No service requests yet") : translate("No orders yet")}</Text>
            </View>
          ) : (
            <View style={styles.empty}>
              <ClipboardList size={48} color={COLORS.textMuted} />
              <Text style={styles.emptyTitle}>{activeTab === 'service' ? translate("No {0} service requests", [translate(stage)]) : translate("No {0} orders", [translate(stage)])}</Text>
            </View>
          )
        }
        renderItem={({ item }) => renderOrderCard(item, stage === 'active')}
      />
      {isDesktop && renderDetailPanel()}
      </View>
      </View>
    </RequireLogin>
  );
}

function OrderListSkeleton({ service, active }) {
  useCustomerLanguage();
  return (
    <SkeletonRegion label={service ? translate("Loading service requests") : translate("Loading orders")}>
      <SkeletonRows count={2} renderRow={() => (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View><SkeletonLine width={111} /><SkeletonLine width={88} height={8} style={{ marginTop: 2 }} /></View>
            <SkeletonBlock width={100} height={28} radius={16} />
          </View>
          <View style={styles.cardBody}>
            <SkeletonBlock style={styles.thumbnail} radius={RADIUS.md} />
            <View style={styles.cardDetails}>
              <SkeletonLine width="64%" height={12} />
              <SkeletonLine width="44%" height={8} style={{ marginTop: 4 }} />
            </View>
            {!service && <SkeletonLine width={54} height={14} lineHeight={24} />}
          </View>
          {(!service || active) && (
            <View style={styles.cardFooter}>
              {active
                ? <SkeletonBlock width={service ? 130 : 139} height={40} radius={20} style={{ alignSelf: 'flex-end' }} />
                : <View style={styles.pastActionsRow}>
                    <SkeletonBlock width={90} height={40} radius={20} />
                    <SkeletonBlock width={110} height={40} radius={20} />
                  </View>}
            </View>
          )}
        </View>
      )} />
    </SkeletonRegion>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scrollContent: { paddingBottom: 100 },
  
  tabContainer: { alignItems: 'stretch', marginVertical: SPACING.lg, gap: 12 },
  stageRow: { flexDirection: 'row', gap: 8 },
  stageChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: COLORS.borderLight, backgroundColor: '#fff' },
  stageText: { ...FONTS.bold, fontSize: 13, color: COLORS.textSecondary },
  tabBg: { 
    flexDirection: 'row', 
    backgroundColor: '#fff',
    borderRadius: 30, 
    padding: 4, 
    width: '100%',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 26, alignItems: 'center' },
  tabText: { ...FONTS.bold, fontSize: 14, color: COLORS.textSecondary },
  tabTextActive: { color: COLORS.white },
  
  sectionsContainer: { paddingHorizontal: SPACING.lg, maxWidth: 1200, width: '100%', alignSelf: 'center' },
  deskWrap: { flex: 1, flexDirection: 'row', width: '100%', maxWidth: 1440, alignSelf: 'center', paddingHorizontal: 48, paddingTop: 24, gap: 32, alignItems: 'flex-start' },
  sectionsDesktop: { flex: 1, paddingHorizontal: 0, maxWidth: undefined, alignSelf: 'stretch' },
  panel: { width: 480, flexShrink: 0, backgroundColor: '#fff', borderRadius: 24, borderWidth: 1, borderColor: COLORS.borderLight, padding: 28, marginTop: 16, ...(Platform.OS === 'web' ? { position: 'sticky', top: 24 } : {}) },
  panelEmpty: { ...FONTS.medium, color: COLORS.textMuted, marginTop: 12 },
  panelTitle: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 24, lineHeight: 32, letterSpacing: -0.4 },
  panelDate: { ...FONTS.regular, color: COLORS.textMuted, marginTop: 4 },
  panelDivider: { height: 1, backgroundColor: COLORS.borderLight, marginVertical: 20 },
  panelItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 6 },
  panelItemName: { ...FONTS.medium, fontSize: 15, flex: 1 },
  panelItemQty: { ...FONTS.bold, fontSize: 15, color: COLORS.textSecondary },
  panelTotalLabel: { ...FONTS.bold, fontSize: 16 },
  panelTotal: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 22 },
  panelActions: { flexDirection: 'row', gap: 12, marginTop: 24 },
  panelBtn: { flex: 1, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  panelBtnGhost: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: COLORS.borderLight },
  panelBtnText: { ...FONTS.bold, fontSize: 15, color: '#fff' },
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
    backgroundColor: '#fff',
    borderRadius: 22,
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
