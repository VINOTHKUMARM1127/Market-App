import React, { useState, useRef, useCallback, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Linking } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import supabase from '../../lib/supabase';
import { fetchActiveAssignment } from '../../store/slices/deliverySlice';
import AnimatedPressable from '../../components/AnimatedPressable';
import { reconcileAssignmentStatus } from '../../lib/reconcileTimeout';
import MapView, { Marker } from '../../components/Map';
import { DEFAULT_REGION } from '../../constants/mapConfig';
import { Bike, ArrowLeft, Navigation, Phone, CheckCircle, Package, Store, RefreshCw } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { format } from 'date-fns';

// Safely convert a value to a finite number, or return null
function toFiniteNumber(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export default function ActiveDeliveryScreen({ navigation }) {
  const dispatch = useDispatch();
  const { deliveryPartner } = useSelector((state) => state.auth);
  const { activeAssignment, activeLoading, activeError } = useSelector((state) => state.delivery);
  
  const [loading, setLoading] = useState(false);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const mapRef = useRef(null);
  const autoRetryTimerRef = useRef(null);
  const isUpdatingRef = useRef(false);

  // Refetch when screen gains focus (mirrors DeliveryDashboardScreen pattern)
  useFocusEffect(
    useCallback(() => {
      if (deliveryPartner?.id) {
        dispatch(fetchActiveAssignment(deliveryPartner.id));
      }
    }, [deliveryPartner?.id])
  );

  // Auto-retry: if activeAssignment exists but order is null (RLS hiccup,
  // transient issue), retry once after 3 seconds
  useEffect(() => {
    if (activeAssignment && !activeAssignment.order && !activeLoading && retryCount < 1) {
      autoRetryTimerRef.current = setTimeout(() => {
        setRetryCount((c) => c + 1);
        if (deliveryPartner?.id) {
          dispatch(fetchActiveAssignment(deliveryPartner.id));
        }
      }, 3000);
    }
    return () => {
      if (autoRetryTimerRef.current) clearTimeout(autoRetryTimerRef.current);
    };
  }, [activeAssignment, activeLoading, retryCount, deliveryPartner?.id]);

  // Reset retry count when assignment changes (e.g. new delivery)
  useEffect(() => {
    setRetryCount(0);
  }, [activeAssignment?.id]);

  function handleManualRetry() {
    setRetryCount(0);
    if (deliveryPartner?.id) {
      dispatch(fetchActiveAssignment(deliveryPartner.id));
    }
  }

  // Validate coordinates safely even if activeAssignment or order is null
  const assignPickupLat = toFiniteNumber(activeAssignment?.pickup_lat);
  const assignPickupLng = toFiniteNumber(activeAssignment?.pickup_lng);
  const storeLatFallback = toFiniteNumber(activeAssignment?.order?.store?.lat);
  const storeLngFallback = toFiniteNumber(activeAssignment?.order?.store?.lng);
  const pickupLat = assignPickupLat !== null ? assignPickupLat : storeLatFallback;
  const pickupLng = assignPickupLng !== null ? assignPickupLng : storeLngFallback;
  const customerLat = toFiniteNumber(activeAssignment?.order?.delivery_lat);
  const customerLng = toFiniteNumber(activeAssignment?.order?.delivery_lng);

  const pickupHasCoords = pickupLat !== null && pickupLng !== null;
  const customerHasCoords = customerLat !== null && customerLng !== null;
  const hasAnyCoords = pickupHasCoords || customerHasCoords;

  const handleMapReady = useCallback(() => {
    if (pickupHasCoords && customerHasCoords && mapRef.current) {
      mapRef.current.fitToCoordinates(
        [
          { latitude: pickupLat, longitude: pickupLng },
          { latitude: customerLat, longitude: customerLng },
        ],
        { edgePadding: { top: 50, right: 50, bottom: 50, left: 50 }, animated: true }
      );
    }
    // If only one is valid, the initialRegion already centres on it
  }, [pickupHasCoords, customerHasCoords, pickupLat, pickupLng, customerLat, customerLng]);

  // Touch handlers to let the map be dragged inside the ScrollView on Android
  const handleMapTouchStart = useCallback(() => setScrollEnabled(false), []);
  const handleMapTouchEnd = useCallback(() => setScrollEnabled(true), []);

  // Truly no active delivery — show the existing empty state
  if (!activeAssignment && !activeLoading) {
    return (
      <View style={styles.emptyContainer}>
        <Bike color={COLORS.textMuted} size={60} style={styles.emptyIcon} />
        <Text style={styles.emptyTitle}>No active delivery</Text>
        <AnimatedPressable style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backBtnText}>Go Back</Text>
        </AnimatedPressable>
      </View>
    );
  }

  // Still loading for the first time (no data yet)
  if (!activeAssignment && activeLoading) {
    return (
      <View style={styles.emptyContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={[styles.emptyTitle, { marginTop: SPACING.md }]}>Loading assignment...</Text>
      </View>
    );
  }

  const { order, status } = activeAssignment;

  // Assignment exists but order failed to load — show retry state
  if (!order) {
    return (
      <View style={styles.emptyContainer}>
        {activeLoading ? (
          <>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={[styles.emptyTitle, { marginTop: SPACING.md }]}>Loading order details...</Text>
          </>
        ) : (
          <>
            <RefreshCw color={COLORS.textMuted} size={48} style={styles.emptyIcon} />
            <Text style={styles.emptyTitle}>Couldn't load this order</Text>
            <Text style={[styles.emptySubtitle, { marginBottom: SPACING.lg }]}>
              {activeError || 'Order details are temporarily unavailable.'}
            </Text>
            <AnimatedPressable style={styles.retryBtn} onPress={handleManualRetry}>
              <Text style={styles.retryBtnText}>Tap to retry</Text>
            </AnimatedPressable>
          </>
        )}
      </View>
    );
  }


  async function updateStatus(newStatus) {
    const VALID_TRANSITIONS = {
      picked_up: 'assigned',
      in_transit: 'picked_up',
    };
    const expectedCurrentStatus = VALID_TRANSITIONS[newStatus];
    if (!expectedCurrentStatus) {
      Alert.alert('Error', 'Invalid status transition.');
      return;
    }

    if (isUpdatingRef.current) return;
    isUpdatingRef.current = true;
    setLoading(true);
    try {
      const UPDATE_TIMEOUT_MS = 15000;
      const updatePromise = supabase
        .from('delivery_assignments')
        .update({ status: newStatus })
        .eq('id', activeAssignment.id)
        .eq('status', expectedCurrentStatus)
        .select('id');
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('REQUEST_TIMEOUT')), UPDATE_TIMEOUT_MS)
      );

      const { data, error } = await Promise.race([updatePromise, timeoutPromise]);

      if (error) throw error;

      if (!data || data.length === 0) {
        Alert.alert(
          'Status Already Changed',
          'This delivery status has already been updated. Refreshing...'
        );
        await dispatch(fetchActiveAssignment(deliveryPartner.id));
        return;
      }

      await dispatch(fetchActiveAssignment(deliveryPartner.id));
    } catch (err) {
      const errMsg = err.message || '';
      if (errMsg.includes('REQUEST_TIMEOUT')) {
        const { succeeded } = await reconcileAssignmentStatus(activeAssignment.id, newStatus);
        if (succeeded) {
          await dispatch(fetchActiveAssignment(deliveryPartner.id));
          Alert.alert('Success', 'Status updated successfully (confirmed after timeout).');
        } else {
          Alert.alert('Request Timed Out', 'The server took too long to respond. Please check your connection and try again.');
        }
      } else {
        Alert.alert('Error', errMsg);
      }
    } finally {
      setLoading(false);
      isUpdatingRef.current = false;
    }
  }

  function handleShowOnMap(lat, lng) {
    if (mapRef.current) {
      mapRef.current.animateToCoordinate(lat, lng, 0.05);
    }
  }

  // Resolve pickup display name and address from assignment/store
  const pickupName = order.store?.name || 'Owner Warehouse';
  const pickupAddress = order.store?.address || (pickupHasCoords ? 'Warehouse pickup' : null);

  let initialReg = DEFAULT_REGION;
  if (pickupHasCoords) {
    initialReg = { latitude: pickupLat, longitude: pickupLng, latitudeDelta: 0.05, longitudeDelta: 0.05 };
  } else if (customerHasCoords) {
    initialReg = { latitude: customerLat, longitude: customerLng, latitudeDelta: 0.05, longitudeDelta: 0.05 };
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={24} />
        </TouchableOpacity>
        <View>
          <Text style={styles.title}>Delivery Details</Text>
          <Text style={styles.subtitle}>Order #{order.id?.slice(0, 8) || '—'}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} nestedScrollEnabled scrollEnabled={scrollEnabled}>
        {/* Status Timeline */}
        <View style={styles.timelineBox}>
          <View style={styles.timelineItem}>
            <View style={[styles.dot, (status === 'assigned' || status === 'picked_up' || status === 'in_transit') && styles.dotActive]} />
            <Text style={[styles.timelineText, (status === 'assigned' || status === 'picked_up' || status === 'in_transit') && styles.timelineTextActive]}>Assigned</Text>
          </View>
          <View style={[styles.line, (status === 'picked_up' || status === 'in_transit') && styles.lineActive]} />
          <View style={styles.timelineItem}>
            <View style={[styles.dot, (status === 'picked_up' || status === 'in_transit') && styles.dotActive]} />
            <Text style={[styles.timelineText, (status === 'picked_up' || status === 'in_transit') && styles.timelineTextActive]}>Picked Up</Text>
          </View>
          <View style={[styles.line, status === 'in_transit' && styles.lineActive]} />
          <View style={styles.timelineItem}>
            <View style={[styles.dot, status === 'in_transit' && styles.dotActive]} />
            <Text style={[styles.timelineText, status === 'in_transit' && styles.timelineTextActive]}>On the way</Text>
          </View>
        </View>

        {/* Embedded Map Display */}
        {hasAnyCoords ? (
          <View
            style={styles.mapContainer}
            onTouchStart={handleMapTouchStart}
            onTouchEnd={handleMapTouchEnd}
            onTouchCancel={handleMapTouchEnd}
          >
            <MapView
              ref={mapRef}
              style={styles.map}
              initialRegion={initialReg}
              onMapReady={handleMapReady}
              pitchEnabled={false}
              rotateEnabled={false}
            >
              {pickupHasCoords && (
                <Marker
                  coordinate={{ latitude: pickupLat, longitude: pickupLng }}
                  pinColor={COLORS.brand}
                  title="Pickup"
                />
              )}
              {customerHasCoords && (
                <Marker
                  coordinate={{ latitude: customerLat, longitude: customerLng }}
                  anchor={{ x: 0.5, y: 0.5 }}
                  title="Customer Drop-off"
                  pinColor={COLORS.success}
                />
              )}
            </MapView>
          </View>
        ) : (
          <View style={styles.mapPlaceholder}>
            <Text style={styles.mapPlaceholderText}>Pickup location not set, contact admin</Text>
          </View>
        )}

        {/* Store Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>1. Pickup</Text>
            {status === 'assigned' && pickupHasCoords && (
              <TouchableOpacity style={styles.mapBtn} onPress={() => handleShowOnMap(pickupLat, pickupLng)}>
                <Text style={styles.mapBtnText}>Show on Map</Text>
                <Navigation color={COLORS.brand} size={14} style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            )}
          </View>
          <View style={[styles.card, status !== 'assigned' && styles.cardDimmed]}>
            <Text style={styles.cardTitle}>{pickupName}</Text>
            <Text style={styles.cardText}>{pickupAddress || (pickupHasCoords ? `${pickupLat.toFixed(5)}, ${pickupLng.toFixed(5)}` : 'Pickup location not set, contact admin')}</Text>
          </View>
        </View>

        {/* Customer Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>2. Deliver to Customer</Text>
            {(status === 'picked_up' || status === 'in_transit') && customerHasCoords && (
              <TouchableOpacity style={styles.mapBtn} onPress={() => handleShowOnMap(customerLat, customerLng)}>
                <Text style={styles.mapBtnText}>Show on Map</Text>
                <Navigation color={COLORS.brand} size={14} style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            )}
          </View>
          <View style={[styles.card, (status === 'assigned') && styles.cardDimmed]}>
            <Text style={styles.cardTitle}>{order.customer?.name || 'Customer Address'}</Text>
            <Text style={styles.cardText}>{order.delivery_address}</Text>
            
            {order.customer?.phone && (
              <TouchableOpacity 
                style={styles.callBtn} 
                onPress={() => Linking.openURL(`tel:${order.customer.phone}`)}
              >
                <Phone color={COLORS.surface} size={18} />
                <Text style={styles.callBtnText}>Call {order.customer.phone}</Text>
              </TouchableOpacity>
            )}
            {order.notes && (
              <View style={styles.notesBox}>
                <Text style={styles.notesLabel}>Instructions:</Text>
                <Text style={styles.notesText}>{order.notes}</Text>
              </View>
            )}
          </View>
        </View>
        
        {/* Order Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Payment Info</Text>
          <View style={styles.card}>
            <Text style={styles.cardText}>Total: ₹{parseFloat(order.total).toLocaleString('en-IN')}</Text>
            <Text style={styles.cardText}>Payment: {(order.payment_method || 'N/A').replace(/_/g, ' ').toUpperCase()}</Text>
            <Text style={styles.cardText}>Your Earnings: ₹{parseFloat(order.delivery_partner_earning || order.delivery_charge || 0).toLocaleString('en-IN')}</Text>
          </View>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        {loading ? (
          <ActivityIndicator color={COLORS.brand} size="large" />
        ) : status === 'assigned' ? (
          <AnimatedPressable style={styles.actionBtn} onPress={() => updateStatus('picked_up')}>
            <Text style={styles.actionBtnText}>Confirm Pickup</Text>
          </AnimatedPressable>
        ) : status === 'picked_up' ? (
          <AnimatedPressable style={[styles.actionBtn, { backgroundColor: COLORS.info }]} onPress={() => updateStatus('in_transit')}>
            <Text style={styles.actionBtnText}>Start Journey</Text>
          </AnimatedPressable>
        ) : status === 'in_transit' ? (
          <AnimatedPressable 
            style={[styles.actionBtn, { backgroundColor: COLORS.success }]} 
            onPress={() => navigation.navigate('OtpConfirm', { assignmentId: activeAssignment.id, orderId: order.id })}
          >
            <Text style={styles.actionBtnText}>Complete Delivery</Text>
          </AnimatedPressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.bg },
  emptyIcon: { fontSize: 60, marginBottom: 16 },
  emptyTitle: { ...FONTS.h2, marginBottom: 24 },
  backBtn: { backgroundColor: COLORS.brand, paddingHorizontal: 24, paddingVertical: 12, borderRadius: RADIUS.full },
  backBtnText: { ...FONTS.semibold, color: COLORS.black },
  emptySubtitle: { ...FONTS.regular, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 20, paddingHorizontal: SPACING.xl },
  retryBtn: { backgroundColor: COLORS.brand, paddingHorizontal: 24, paddingVertical: 12, borderRadius: RADIUS.full },
  retryBtnText: { ...FONTS.semibold, color: COLORS.black },
  header: { flexDirection: 'row', alignItems: 'center', padding: SPACING.lg, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  backButton: { marginRight: SPACING.md, padding: SPACING.xs },
  backButtonText: { fontSize: 24, color: COLORS.textPrimary },
  title: { ...FONTS.h1, fontSize: 20 },
  subtitle: { ...FONTS.caption, fontSize: 13, fontFamily: 'monospace', marginTop: 2 },
  scroll: { padding: SPACING.lg, paddingBottom: 100 },
  timelineBox: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: COLORS.surfaceLight, padding: SPACING.lg, borderRadius: RADIUS.md, marginBottom: SPACING.xl, borderWidth: 1, borderColor: COLORS.border },
  timelineItem: { alignItems: 'center', width: 70 },
  dot: { width: 16, height: 16, borderRadius: 8, backgroundColor: COLORS.border, marginBottom: 8 },
  dotActive: { backgroundColor: COLORS.brand },
  timelineText: { ...FONTS.caption, fontSize: 11, textAlign: 'center' },
  timelineTextActive: { color: COLORS.brand, fontWeight: '700' },
  line: { flex: 1, height: 2, backgroundColor: COLORS.border, marginHorizontal: -10, marginTop: -20 },
  lineActive: { backgroundColor: COLORS.brand },
  section: { marginBottom: SPACING.xl },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.sm },
  sectionTitle: { ...FONTS.h3 },
  mapBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surfaceLight, paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border },
  mapBtnText: { ...FONTS.semibold, fontSize: 12, color: COLORS.brand },
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.md, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.border },
  cardDimmed: { opacity: 0.5 },
  cardTitle: { ...FONTS.semibold, fontSize: 15, marginBottom: 8 },
  cardText: { ...FONTS.regular, lineHeight: 20 },
  callBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.success, alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 10, borderRadius: RADIUS.full, marginTop: 12 },
  callBtnText: { ...FONTS.semibold, color: COLORS.surface, marginLeft: 8, fontSize: 14 },
  notesBox: { marginTop: SPACING.md, padding: SPACING.md, backgroundColor: COLORS.warning + '15', borderRadius: RADIUS.sm, borderWidth: 1, borderColor: COLORS.warning + '50' },
  notesLabel: { ...FONTS.semibold, color: COLORS.warning, fontSize: 12, marginBottom: 4 },
  notesText: { ...FONTS.regular, color: COLORS.textPrimary, fontSize: 13, lineHeight: 18 },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: SPACING.lg, backgroundColor: COLORS.surface, borderTopWidth: 1, borderTopColor: COLORS.border },
  actionBtn: { backgroundColor: COLORS.brand, borderRadius: RADIUS.md, paddingVertical: 16, alignItems: 'center' },
  actionBtnText: { ...FONTS.bold, color: COLORS.black, fontSize: 16 },
  // Map styles (previously missing)
  mapContainer: {
    height: 260,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.xl,
  },
  map: { flex: 1 },
  customerMarker: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.success,
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Placeholder when no coordinates exist
  mapPlaceholder: {
    height: 260,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.xl,
    backgroundColor: COLORS.surfaceLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapPlaceholderText: {
    ...FONTS.medium,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
});
