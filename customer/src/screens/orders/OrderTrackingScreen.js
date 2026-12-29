import { nanoid } from '@reduxjs/toolkit';
import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity, ScrollView, Linking, RefreshControl } from 'react-native';
import { useSelector } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectActiveColor } from '../../store/slices/themeSlice';
import { Phone, Check, Truck, HelpCircle, ArrowLeft, RefreshCw } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { LinearGradient } from 'expo-linear-gradient'; // if available, or fallback to View
import MapView, { Marker } from '../../components/Map';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';

/**
 * Order tracking screen — rule 4.7:
 * The order owner can request the delivery code after pickup.
 */
export default function OrderTrackingScreen({ route, navigation }) {
  useCustomerLanguage();
  const { orderId } = route.params || {};
  const activeColor = useSelector(selectActiveColor);
  const [order, setOrder] = useState(null);
  const [history, setHistory] = useState([]);
  const [assignment, setAssignment] = useState(null);
  const [otp, setOtp] = useState(null);
  const [fetchError, setFetchError] = useState(null);
  const [codeError, setCodeError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const { isDesktop, isTablet } = useResponsiveLayout();

  const fetchData = useCallback(async () => {
    if (!orderId) {
      setLoading(false);
      return;
    }
    const [orderRes, historyRes, assignmentRes, codeRes] = await Promise.all([
      supabase.from('orders').select('*').eq('id', orderId).single(),
      supabase.from('order_status_history').select('*').eq('order_id', orderId).order('created_at'),
      supabase.from('delivery_assignments').select('id, status, partner:delivery_partners(name, phone)').eq('order_id', orderId).neq('status', 'cancelled').order('created_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.rpc('get_delivery_code', { p_order_id: orderId }),
    ]);
    const failed = orderRes.error || historyRes.error || assignmentRes.error;
    setFetchError(failed ? translate("Could not refresh tracking details. Try again.") : null);
    if (!orderRes.error) setOrder(orderRes.data);
    if (!historyRes.error) setHistory(historyRes.data || []);
    if (!assignmentRes.error) setAssignment(assignmentRes.data);
    setCodeError(Boolean(codeRes.error));
    setOtp(codeRes.error ? null : codeRes.data || null);
    setLoading(false);
  }, [orderId]);

  async function onRefresh() {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }

  useEffect(() => {
    fetchData();

    const channel = supabase
      .channel(`order-${orderId}-${nanoid()}`)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'orders',
        filter: `id=eq.${orderId}`,
      }, fetchData)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'delivery_assignments',
        filter: `order_id=eq.${orderId}`,
      }, fetchData)
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [orderId, fetchData]);

  if (!loading && !order) return (
    <View style={styles.center}>
      <Text style={styles.error}>{fetchError || translate("Order not found")}</Text>
      <TouchableOpacity onPress={fetchData}><Text>{translate("Retry")}</Text></TouchableOpacity>
    </View>
  );

  const isDeliveryActive = ['assigned', 'picked_up', 'in_transit'].includes(assignment?.status);
  const pickupComplete = ['picked_up', 'in_transit'].includes(assignment?.status);
  const deliveryStep = pickupComplete ? 'Out for Delivery' : 'Driver Assigned';
  const deliveryDescription = pickupComplete ? 'Arriving soon' : 'Waiting for pickup';

  const isRazorpay = order?.payment_method === 'razorpay';
  
  const steps = isRazorpay ? [
    { key: 'pending', title: translate("Awaiting Payment"), desc: 'Waiting for confirmation' },
    { key: 'confirmed', title: translate("Payment Confirmed"), desc: 'Order placed' },
    { key: 'processing', title: translate("Processing"), desc: 'Items securely packed' },
    { key: 'ready', title: translate("Ready for Pickup"), desc: 'Courier arrived at store' },
    { key: 'out_for_delivery', title: translate(deliveryStep), desc: deliveryDescription },
    { key: 'delivered', title: translate("Delivered"), desc: 'Order complete' }
  ] : [
    { key: 'pending', title: translate("Order Placed"), desc: 'Pending confirmation' },
    { key: 'confirmed', title: translate("Confirmed"), desc: 'Order accepted' },
    { key: 'processing', title: translate("Processing"), desc: 'Items securely packed' },
    { key: 'ready', title: translate("Ready for Pickup"), desc: 'Courier arrived at store' },
    { key: 'out_for_delivery', title: translate(deliveryStep), desc: deliveryDescription },
    { key: 'delivered', title: translate("Delivered"), desc: 'Order complete' }
  ];

  let currentStepIndex = steps.findIndex(s => s.key === order?.status);
  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerBtn} accessibilityRole="button" accessibilityLabel={translate("Back")} onPress={() => navigation.goBack()}>
          <ArrowLeft size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{translate("Tracking #")}{(order?.id || orderId || '').slice(0, 8).toUpperCase()}</Text>
        <TouchableOpacity style={styles.headerBtn} accessibilityRole="button" accessibilityLabel={translate("Refresh tracking")} onPress={onRefresh} disabled={refreshing || loading}>
          <RefreshCw size={20} color={activeColor} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.headerBtn} accessibilityRole="button" accessibilityLabel={translate("Support")} onPress={() => navigation.navigate('ProfileTab', { screen: 'Support' })}>
          <HelpCircle size={24} color={activeColor} />
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={activeColor} />}
      >
        
        {loading ? (
          <SkeletonRegion label={translate("Loading delivery tracking")}>
            <SkeletonBlock style={[styles.mapContainer, isDesktop ? styles.mapContainerDesktop : isTablet ? styles.mapContainerTablet : null]} radius={0} />
            <View style={styles.trackerSection}>
              <Text style={styles.trackerTitle}>{translate("Order Status")}</Text>
              <View style={styles.stepperContainer}>
                <SkeletonRows count={steps.length} renderRow={(index) => (
                  <View style={styles.stepRow}>
                    <View style={styles.stepIconCol}>
                      <SkeletonBlock width={28} height={28} radius={14} />
                      {index < steps.length - 1 && <View style={[styles.stepLine, { backgroundColor: COLORS.borderLight }]} />}
                    </View>
                    <View style={styles.stepContentCol}>
                      <SkeletonLine width={120 - (index % 3) * 15} height={11} />
                      {index === 0 && <SkeletonLine width={140} height={8} />}
                    </View>
                  </View>
                )} />
              </View>
            </View>
          </SkeletonRegion>
        ) : <>
        {/* Map Header */}
        <View style={[styles.mapContainer, isDesktop ? styles.mapContainerDesktop : isTablet ? styles.mapContainerTablet : null]}>
          {order?.delivery_lat && order?.delivery_lng ? (
            <MapView
              style={styles.mapImage}
              initialRegion={{
                latitude: Number(order.delivery_lat),
                longitude: Number(order.delivery_lng),
                latitudeDelta: 0.01,
                longitudeDelta: 0.01,
              }}
              scrollEnabled={false}
              zoomEnabled={false}
            >
              <Marker coordinate={{ latitude: Number(order.delivery_lat), longitude: Number(order.delivery_lng) }} />
            </MapView>
          ) : (
            <View style={[styles.mapImage, { backgroundColor: COLORS.surfaceLight, justifyContent: 'center', alignItems: 'center' }]}>
              <Truck size={32} color={COLORS.textMuted} />
            </View>
          )}
          {/* Gradient Overlay approximation using semi-transparent view since expo-linear-gradient might not be installed, we use a simple view */}
          <View style={styles.mapGradient} />
        </View>

        {fetchError && <Text accessibilityRole="alert" style={styles.error}>{fetchError}</Text>}
        {codeError && <Text accessibilityRole="alert" style={styles.error}>{translate("Could not load the delivery code. Refresh to try again.")}</Text>}

        {order.status === 'cancelled' && (
          <View style={styles.cancelledBanner}>
            <Text style={styles.cancelledText}>{translate("This order has been cancelled.")}</Text>
          </View>
        )}

        {/* Floating Cards (Delivery Partner & OTP) */}
        <View style={styles.floatingCardsSection}>
          
          {/* Delivery Partner Card */}
          {isDeliveryActive && (
            <View style={styles.partnerCard}>
              <View style={styles.partnerAvatarBox}>
                <View style={[styles.partnerAvatar, { backgroundColor: activeColor + '20', justifyContent: 'center', alignItems: 'center' }]}>
                  <Text style={{ fontWeight: '700', color: activeColor, fontSize: 18 }}>
                    {(assignment?.partner?.name || 'D').charAt(0).toUpperCase()}
                  </Text>
                </View>
              </View>
              <View style={styles.partnerInfo}>
                <Text style={styles.partnerName}>{assignment?.partner?.name}</Text>
                <Text style={styles.partnerMeta}>{translate("Delivery Partner")}</Text>
              </View>
              <TouchableOpacity 
                style={[styles.callBtn, { backgroundColor: activeColor + '20' }]}
                onPress={() => {
                  const phone = assignment?.partner?.phone;
                  if (phone) Linking.openURL(`tel:${phone}`);
                }}
              >
                <Phone size={20} color={activeColor} />
              </TouchableOpacity>
            </View>
          )}

          {/* Prominent OTP */}
          {isDeliveryActive && otp && (
            <View style={styles.otpCard}>
              <View style={styles.otpTextCol}>
                <Text style={[styles.otpLabel, { color: activeColor }]}>{translate("DELIVERY PIN")}</Text>
                <Text style={styles.otpDesc}>{translate("Share this with")} {assignment?.partner?.name?.split(' ')[0] || translate("your partner")}</Text>
              </View>
              <View style={styles.otpBox}>
                <Text style={[styles.otpValue, { color: activeColor }]}>{otp}</Text>
              </View>
            </View>
          )}
          
          {isDeliveryActive && !otp && !codeError && (
            <View style={[styles.otpCard, { justifyContent: 'center' }]}>
              <Text style={styles.otpDesc}>{pickupComplete ? translate("Delivery code unavailable. Pull to refresh.") : translate("Your delivery partner is heading to pickup.")}</Text>
            </View>
          )}

        </View>

        {/* Vertical Stepper */}
        {order.status !== 'cancelled' && (
          <View style={styles.trackerSection}>
            <Text style={styles.trackerTitle}>{translate("Order Status")}</Text>
            
            <View style={styles.stepperContainer}>
              {steps.map((step, index) => {
              const isCompleted = index < currentStepIndex;
              const isActive = index === currentStepIndex;
              const isFuture = index > currentStepIndex;
              
              const historyEntry = history?.find(h => 
                h.status === step.key || (step.key === 'pending' && h.status === 'confirmed')
              );
              
              const timeStr = historyEntry 
                ? new Date(historyEntry.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) 
                : '';

              return (
                <View key={step.key} style={styles.stepRow}>
                  {/* Icon & Line Column */}
                  <View style={styles.stepIconCol}>
                    {isCompleted ? (
                      <View style={[styles.stepIconBox, { backgroundColor: activeColor }]}>
                        <Check size={14} color={COLORS.white} />
                      </View>
                    ) : isActive ? (
                      <View style={[styles.stepIconBoxActive, { backgroundColor: activeColor + '20', borderColor: activeColor }]}>
                        <Truck size={16} color={activeColor} />
                      </View>
                    ) : (
                      <View style={styles.stepIconBoxFuture} />
                    )}
                    
                    {index < steps.length - 1 && (
                      <View style={[
                        styles.stepLine, 
                        isCompleted || isActive ? { backgroundColor: activeColor, opacity: 0.8 } : { backgroundColor: COLORS.borderLight }
                      ]} />
                    )}
                  </View>
                  
                  {/* Content Column */}
                  <View style={styles.stepContentCol}>
                    <Text style={[
                      styles.stepTitle, 
                      isActive ? { color: activeColor, ...FONTS.h3, fontSize: 16 } : isFuture ? { color: COLORS.textMuted } : {}
                    ]}>
                      {step.title}
                    </Text>
                    {(!isFuture || isActive) && (
                      <Text style={styles.stepDesc}>
                        {timeStr ? `${timeStr} • ` : ''}{translate(step.desc)}
                      </Text>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        </View>
        )}

        </>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  error: { ...FONTS.medium, color: COLORS.danger },
  
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.lg,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    zIndex: 50,
  },
  headerBtn: { padding: SPACING.sm },
  headerTitle: { ...FONTS.h3, fontSize: 18 },
  
  scrollContent: { paddingBottom: 100 },
  
  mapContainer: {
    width: '100%',
    height: 280,
    backgroundColor: COLORS.surfaceLight,
    position: 'relative',
  },
  mapContainerDesktop: { height: 400 },
  mapContainerTablet: { height: 350 },
  mapImage: {
    width: '100%',
    height: '100%',
    opacity: 0.8,
  },
  mapGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 80,
    backgroundColor: 'rgba(255,255,255,0.7)',
  },
  
  cancelledBanner: {
    backgroundColor: COLORS.danger + '20',
    padding: SPACING.md,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    borderRadius: RADIUS.md,
    alignItems: 'center',
  },
  cancelledText: {
    ...FONTS.semibold,
    color: COLORS.danger,
  },
  floatingCardsSection: {
    paddingHorizontal: SPACING.lg,
    marginTop: -60,
    zIndex: 10,
    gap: SPACING.md,
  },
  partnerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)',
    padding: SPACING.md,
    borderRadius: RADIUS.xl,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: SPACING.md,
  },
  partnerAvatarBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: COLORS.surface,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceLight,
  },
  partnerAvatar: {
    width: '100%',
    height: '100%',
  },
  partnerInfo: { flex: 1 },
  partnerName: { ...FONTS.bold, fontSize: 16 },
  partnerMeta: { ...FONTS.medium, fontSize: 13, color: COLORS.textSecondary, marginTop: 2 },
  callBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  otpCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#eef2ff', // Light indigo/purple shade from the design
    padding: SPACING.md,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: 'rgba(99, 102, 241, 0.1)',
  },
  otpTextCol: { flex: 1 },
  otpLabel: { ...FONTS.bold, fontSize: 12, letterSpacing: 1 },
  otpDesc: { ...FONTS.medium, fontSize: 13, color: COLORS.textSecondary, marginTop: 2 },
  otpBox: {
    backgroundColor: COLORS.white,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  otpValue: { ...FONTS.bold, fontSize: 22, letterSpacing: 4 },
  
  trackerSection: {
    paddingHorizontal: SPACING.xl,
    marginTop: SPACING.xxl,
  },
  trackerTitle: { ...FONTS.h3, fontSize: 18, marginBottom: SPACING.xl },
  stepperContainer: {
    flexDirection: 'column',
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  stepIconCol: {
    alignItems: 'center',
    marginRight: SPACING.lg,
    width: 32,
  },
  stepIconBox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  stepIconBoxActive: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
    backgroundColor: COLORS.surface,
  },
  stepIconBoxFuture: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceLight,
    zIndex: 10,
    marginTop: 2,
  },
  stepLine: {
    width: 2,
    height: 40,
    marginVertical: 4,
  },
  stepContentCol: {
    flex: 1,
    paddingBottom: SPACING.xl,
    paddingTop: 2,
  },
  stepTitle: { ...FONTS.bold, fontSize: 15 },
  stepDesc: { ...FONTS.medium, fontSize: 13, color: COLORS.textSecondary, marginTop: 4 },
});
