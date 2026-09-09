import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Switch, Alert, ActivityIndicator, TouchableOpacity, RefreshControl, ScrollView } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { fetchActiveAssignment, fetchDeliveryHistory } from '../../store/slices/deliverySlice';
import { fetchDeliveryPartner } from '../../store/slices/authSlice';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import AnimatedPressable from '../../components/AnimatedPressable';
import { Store, MapPin, ChevronRight } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { format } from 'date-fns';

const LOCATION_TASK_NAME = 'background-location-task';

TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
  if (error) {
    console.error('Background location task error:', error);
    return;
  }
  if (data) {
    const { locations } = data;
    const loc = locations[0];
    if (loc) {
      try {
        await supabase.rpc('update_delivery_location', {
          p_lat: loc.coords.latitude,
          p_lng: loc.coords.longitude,
          p_location_sharing_active: true
        });
      } catch (err) {
        console.error('Failed to update background location:', err.message);
      }
    }
  }
});

export default function DeliveryDashboardScreen({ navigation }) {
  const dispatch = useDispatch();
  const { deliveryPartner, profile } = useSelector((state) => state.auth);
  const { activeAssignment, history, activeLoading } = useSelector((state) => state.delivery);
  
  const [toggleLoading, setToggleLoading] = useState(false);

  useEffect(() => {
    if (deliveryPartner?.id) {
      dispatch(fetchActiveAssignment(deliveryPartner.id));
      dispatch(fetchDeliveryHistory(deliveryPartner.id));
    }
  }, [deliveryPartner?.id]);

  useEffect(() => {
    // Start or stop background location tracking based on online status
    async function syncLocationTracking() {
      const isOnline = deliveryPartner?.location_sharing_active;
      const hasStarted = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
      
      if (isOnline && !hasStarted) {
        const { status: fg } = await Location.getForegroundPermissionsAsync();
        const { status: bg } = await Location.getBackgroundPermissionsAsync();
        if (fg === 'granted' && bg === 'granted') {
          await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: 30000,
            distanceInterval: 10,
            showsBackgroundLocationIndicator: true,
          });
        }
      } else if (!isOnline && hasStarted) {
        await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
      }
    }
    syncLocationTracking();
  }, [deliveryPartner?.location_sharing_active]);

  function refresh() {
    if (deliveryPartner?.id) {
      dispatch(fetchActiveAssignment(deliveryPartner.id));
      dispatch(fetchDeliveryHistory(deliveryPartner.id));
      dispatch(fetchDeliveryPartner(profile.id));
    }
  }

  async function toggleAvailability() {
    const newState = !deliveryPartner.location_sharing_active;
    
    if (newState) {
      // Request location permissions before enabling
      const { status: fg } = await Location.requestForegroundPermissionsAsync();
      if (fg !== 'granted') {
        Alert.alert('Permission Denied', 'Location access is required to receive orders.');
        return;
      }
      const { status: bg } = await Location.requestBackgroundPermissionsAsync();
      if (bg !== 'granted') {
        Alert.alert('Background Permission Denied', 'Background location is required to stay online while using other apps.');
        return;
      }
    }

    setToggleLoading(true);
    try {
      let lat = deliveryPartner.current_lat || 0;
      let lng = deliveryPartner.current_lng || 0;

      if (newState) {
        const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        lat = location.coords.latitude;
        lng = location.coords.longitude;
      }

      const { error } = await supabase.rpc('update_delivery_location', {
        p_lat: lat,
        p_lng: lng,
        p_location_sharing_active: newState
      });
      if (error) throw error;

      dispatch(fetchDeliveryPartner(profile.id));
    } catch (err) {
      Alert.alert('Update Failed', err.message);
    } finally {
      setToggleLoading(false);
    }
  }

  const todayHistory = history.filter(h => 
    new Date(h.created_at).toDateString() === new Date().toDateString()
  );

  const todayEarnings = todayHistory.reduce((sum, h) => 
    sum + parseFloat(h.order?.delivery_charge || 0), 0
  );

  return (
    <ScrollView 
      style={styles.container} 
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={activeLoading} onRefresh={refresh} tintColor={COLORS.brand} />}
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Hello,</Text>
          <Text style={styles.name}>{deliveryPartner?.name || 'Partner'}</Text>
        </View>
        <View style={styles.statusToggle}>
          <Text style={[styles.statusText, deliveryPartner?.location_sharing_active ? styles.statusActive : styles.statusInactive]}>
            {deliveryPartner?.location_sharing_active ? 'Online' : 'Offline'}
          </Text>
          {toggleLoading ? (
            <ActivityIndicator color={COLORS.brand} style={{ marginLeft: 8 }} />
          ) : (
            <Switch
              value={deliveryPartner?.location_sharing_active || false}
              onValueChange={toggleAvailability}
              trackColor={{ false: COLORS.border, true: COLORS.success + '80' }}
              thumbColor={deliveryPartner?.location_sharing_active ? COLORS.success : COLORS.textMuted}
            />
          )}
        </View>
      </View>

      {!deliveryPartner?.location_sharing_active && (
        <View style={styles.offlineBox}>
          <Text style={styles.offlineTitle}>You are currently offline</Text>
          <Text style={styles.offlineText}>Go online to start receiving delivery orders in your area.</Text>
        </View>
      )}

      {/* Active Assignment Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Current Delivery</Text>
        {activeAssignment ? (
          <AnimatedPressable 
            style={styles.activeCard}
            onPress={() => navigation.navigate('DashTab', { screen: 'ActiveDelivery' })}
          >
            <View style={styles.activeHeader}>
              <Text style={styles.orderId}>Order #{activeAssignment.order_id.slice(0, 8)}</Text>
              <View style={[styles.badge, { backgroundColor: COLORS.info + '20', borderColor: COLORS.info }]}>
                <Text style={[styles.badgeText, { color: COLORS.info }]}>
                  {activeAssignment.status.replace(/_/g, ' ').toUpperCase()}
                </Text>
              </View>
            </View>
            
            <View style={styles.storeInfo}>
              <View style={styles.storeIconBox}><Store color={COLORS.brand} size={20} /></View>
              <View>
                <Text style={styles.storeName}>{activeAssignment.order?.store?.name}</Text>
                <Text style={styles.addressText} numberOfLines={1}>{activeAssignment.order?.store?.address}</Text>
              </View>
            </View>
            
            <View style={styles.divider} />
            
            <View style={styles.customerInfo}>
              <View style={styles.storeIconBox}><MapPin color={COLORS.brand} size={20} /></View>
              <View>
                <Text style={styles.storeName}>Deliver to Customer</Text>
                <Text style={styles.addressText} numberOfLines={2}>{activeAssignment.order?.delivery_address}</Text>
              </View>
            </View>
            
            <View style={styles.activeFooter}>
              <Text style={styles.earningLabel}>Earning: <Text style={styles.earningValue}>₹{parseFloat(activeAssignment.order?.delivery_charge || 0).toLocaleString('en-IN')}</Text></Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={styles.actionText}>View details</Text>
                <ChevronRight color={COLORS.brand} size={16} />
              </View>
            </View>
          </AnimatedPressable>
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No active deliveries</Text>
            {deliveryPartner?.location_sharing_active && (
              <AnimatedPressable 
                style={styles.findButton}
                onPress={() => navigation.navigate('OrdersTab')}
              >
                <Text style={styles.findButtonText}>Find Orders</Text>
              </AnimatedPressable>
            )}
          </View>
        )}
      </View>

      {/* Today's Summary */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Today's Summary</Text>
        <View style={styles.summaryCards}>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryValue}>{todayHistory.length}</Text>
            <Text style={styles.summaryLabel}>Deliveries</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={styles.summaryValue}>₹{todayEarnings.toLocaleString('en-IN')}</Text>
            <Text style={styles.summaryLabel}>Earnings</Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.lg, paddingBottom: 100 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: SPACING.xl },
  greeting: { ...FONTS.caption, fontSize: 14 },
  name: { ...FONTS.h1, fontSize: 24 },
  statusToggle: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surfaceLight, paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border },
  statusText: { ...FONTS.semibold, fontSize: 13, marginRight: 8 },
  statusActive: { color: COLORS.success },
  statusInactive: { color: COLORS.textMuted },
  offlineBox: { backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, padding: SPACING.lg, marginBottom: SPACING.xl, borderWidth: 1, borderColor: COLORS.border },
  offlineTitle: { ...FONTS.semibold, fontSize: 16, marginBottom: 4 },
  offlineText: { ...FONTS.regular, color: COLORS.textSecondary, lineHeight: 20 },
  section: { marginBottom: SPACING.xl },
  sectionTitle: { ...FONTS.h3, marginBottom: SPACING.md },
  activeCard: { backgroundColor: COLORS.surface, borderRadius: RADIUS.md, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.info },
  activeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.md },
  orderId: { ...FONTS.semibold, fontSize: 14, fontFamily: 'monospace' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADIUS.sm, borderWidth: 1 },
  badgeText: { ...FONTS.bold, fontSize: 10 },
  storeInfo: { flexDirection: 'row', alignItems: 'center', marginBottom: SPACING.md },
  customerInfo: { flexDirection: 'row', alignItems: 'center', marginTop: SPACING.md, marginBottom: SPACING.md },
  storeIconBox: { marginRight: SPACING.md, width: 32, alignItems: 'center' },
  storeName: { ...FONTS.medium, fontSize: 14 },
  addressText: { ...FONTS.caption, fontSize: 12, marginTop: 2, paddingRight: 40 },
  divider: { height: 1, backgroundColor: COLORS.border },
  activeFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: SPACING.sm, paddingTop: SPACING.md, borderTopWidth: 1, borderTopColor: COLORS.border },
  earningLabel: { ...FONTS.regular, color: COLORS.textSecondary },
  earningValue: { ...FONTS.bold, color: COLORS.brand, fontSize: 16 },
  actionText: { ...FONTS.semibold, color: COLORS.brand, fontSize: 14 },
  emptyCard: { backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, padding: SPACING.xl, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border, borderStyle: 'dashed' },
  emptyText: { ...FONTS.regular, color: COLORS.textSecondary, marginBottom: SPACING.md },
  findButton: { backgroundColor: COLORS.brand, paddingHorizontal: SPACING.xl, paddingVertical: 10, borderRadius: RADIUS.full },
  findButtonText: { ...FONTS.semibold, color: COLORS.black },
  summaryCards: { flexDirection: 'row', gap: SPACING.md },
  summaryCard: { flex: 1, backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, padding: SPACING.lg, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  summaryValue: { ...FONTS.bold, fontSize: 24, color: COLORS.textPrimary, marginBottom: 4 },
  summaryLabel: { ...FONTS.caption, fontSize: 12 },
});
