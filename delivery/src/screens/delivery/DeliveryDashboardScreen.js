import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Switch, Alert, ActivityIndicator, TouchableOpacity, RefreshControl, ScrollView, Platform } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import supabase from '../../lib/supabase';
import { fetchActiveAssignment, fetchDeliveryHistory } from '../../store/slices/deliverySlice';
import { fetchDeliveryPartner } from '../../store/slices/authSlice';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import getAccurateLocation from '../../lib/getAccurateLocation';
import AnimatedPressable from '../../components/AnimatedPressable';
import { Store, MapPin, ChevronRight, Settings } from '../../constants/icons';
import { AlertTriangle } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { format } from 'date-fns';

import { setLocationError, clearLocationError } from '../../lib/locationErrorStore';

const LOCATION_TASK_NAME = 'background-location-task';

let IS_EXPO_GO = false;
try {
  const Constants = require('expo-constants').default;
  if (Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient') {
    IS_EXPO_GO = true;
  }
} catch (e) {
  // Ignore
}

TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
  if (error) {
    console.warn('Background location task error:', error.message || error);
    setLocationError(error.message || 'Background location task error');
    return;
  }
  if (data) {
    const { locations } = data;
    // Use the LAST location in the batch — it is the most recent
    const loc = locations && locations.length > 0 ? locations[locations.length - 1] : null;
    if (loc) {
      try {
        // Only update location fields and location_updated_at.
        // Do NOT write location_sharing_active (is_online) — a partner who
        // toggled offline must not be flipped back online by the task.
        const { error: rpcError } = await supabase.rpc('update_delivery_location_only', {
          p_lat: loc.coords.latitude,
          p_lng: loc.coords.longitude
        });
        if (rpcError) {
          console.warn('Background location update failed:', rpcError.message);
          setLocationError(rpcError.message);
        } else {
          clearLocationError();
        }
      } catch (err) {
        console.warn('Background location update exception:', err.message);
        setLocationError(err.message);
      }
    }
  }
});

export default function DeliveryDashboardScreen({ navigation }) {
  const dispatch = useDispatch();
  const { deliveryPartner, profile } = useSelector((state) => state.auth);
  const { activeAssignment, history, activeLoading } = useSelector((state) => state.delivery);
  
  const [toggleLoading, setToggleLoading] = useState(false);
  const [locationHint, setLocationHint] = useState(null);
  const [lowConfidenceWarning, setLowConfidenceWarning] = useState(false);
  const [wasAutoOfflined, setWasAutoOfflined] = useState(false);
  const prevOnlineRef = React.useRef(deliveryPartner?.location_sharing_active);

  // Detect auto-offline: online→offline transition NOT triggered by user toggle
  useEffect(() => {
    const wasOnline = prevOnlineRef.current;
    const isOnline = deliveryPartner?.location_sharing_active;
    if (wasOnline && !isOnline && !toggleLoading) {
      // Server set us offline (auto-offline job or admin)
      setWasAutoOfflined(true);
    }
    prevOnlineRef.current = isOnline;
  }, [deliveryPartner?.location_sharing_active, toggleLoading]);

  useEffect(() => {
    if (deliveryPartner?.id) {
      dispatch(fetchActiveAssignment(deliveryPartner.id));
      dispatch(fetchDeliveryHistory(deliveryPartner.id));
    }
  }, [deliveryPartner?.id]);

  // Refetch on screen focus (e.g. tab switch, back navigation)
  useFocusEffect(
    useCallback(() => {
      if (deliveryPartner?.id) {
        dispatch(fetchActiveAssignment(deliveryPartner.id));
        dispatch(fetchDeliveryHistory(deliveryPartner.id));
      }
    }, [deliveryPartner?.id])
  );

  const [bgPermissionDenied, setBgPermissionDenied] = useState(false);
  const heartbeatRef = React.useRef(null);

  useEffect(() => {
    // Start or stop background location tracking based on online status
    async function syncLocationTracking() {
      if (Platform.OS === 'web') return;

      const isOnline = deliveryPartner?.location_sharing_active;
      const hasActiveDelivery = !!activeAssignment;

      // Stop tracking if offline
      if (!isOnline) {
        if (!IS_EXPO_GO) {
          try {
            const hasStarted = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
            if (hasStarted) {
              await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
            }
          } catch (e) { /* ignore */ }
        }
        // Stop heartbeat
        if (heartbeatRef.current) {
          clearInterval(heartbeatRef.current);
          heartbeatRef.current = null;
        }
        return;
      }

      // Check permissions
      const { status: fg } = await Location.getForegroundPermissionsAsync();
      if (fg !== 'granted') return;

      const { status: bg } = await Location.getBackgroundPermissionsAsync();
      const bgGranted = bg === 'granted';
      setBgPermissionDenied(!bgGranted);

      if (!bgGranted) {
        Alert.alert(
          'Background Location Required',
          'Background location access is needed to keep sharing your location while using other apps. Without it, location updates will only work while the app is open.',
          [
            { text: 'Open Settings', onPress: () => { import('react-native').then(rn => rn.Linking.openSettings()); } },
            { text: 'Later', style: 'cancel' }
          ]
        );
      }

      // Choose tracking profile based on delivery state
      const trackingOptions = hasActiveDelivery
        ? {
            // Active delivery: high accuracy, ~10s interval
            accuracy: Location.Accuracy.High,
            timeInterval: 10000,
            distanceInterval: 0,
            foregroundService: {
              notificationTitle: 'Active Delivery',
              notificationBody: 'Sharing location for delivery',
            },
          }
        : {
            // Online but idle: balanced accuracy, ~30s interval
            accuracy: Location.Accuracy.Balanced,
            timeInterval: 30000,
            distanceInterval: 0,
            foregroundService: {
              notificationTitle: 'Delivery Mode Active',
              notificationBody: 'Sharing location for new orders',
            },
          };

      // Start/restart background task (skip in Expo Go)
      if (bgGranted && !IS_EXPO_GO) {
        try {
          const hasStarted = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
          if (hasStarted) {
            await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
          }
          await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, trackingOptions);
        } catch (err) {
          console.warn('Failed to start background location tracking:', err.message);
        }
      }

      // Foreground heartbeat: send position every 15-20s while app is open
      if (heartbeatRef.current) {
        clearInterval(heartbeatRef.current);
      }
      heartbeatRef.current = setInterval(async () => {
        try {
          const position = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.High,
          });
          const { error: rpcError } = await supabase.rpc('update_delivery_location_only', {
            p_lat: position.coords.latitude,
            p_lng: position.coords.longitude,
          });
          if (rpcError) {
            console.warn('Heartbeat location update failed:', rpcError.message);
          }
        } catch (e) {
          console.warn('Heartbeat location error:', e.message);
        }
      }, 15000);
    }

    syncLocationTracking();

    return () => {
      if (heartbeatRef.current) {
        clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;
      }
    };
  }, [deliveryPartner?.location_sharing_active, activeAssignment?.id]);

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
    setLocationHint(null);
    setLowConfidenceWarning(false);
    try {
      let lat = deliveryPartner.current_lat || 0;
      let lng = deliveryPartner.current_lng || 0;

      if (newState) {
        const { coords, lowConfidence } = await getAccurateLocation({
          onAttempt: (attempt, accuracy) => {
            setLocationHint(`Refining location… (±${Math.round(accuracy)}m)`);
          }
        });
        lat = coords.latitude;
        lng = coords.longitude;
        setLowConfidenceWarning(lowConfidence);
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
      setLocationHint(null);
    }
  }

  const todayHistory = history.filter(h => {
    const completionDate = h.updated_at ? new Date(h.updated_at) : new Date(h.created_at);
    return completionDate.toDateString() === new Date().toDateString();
  });

  const todayEarnings = todayHistory.reduce((sum, h) => 
    sum + parseFloat(h.order?.delivery_partner_earning || h.order?.delivery_charge || 0), 0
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.md }}>
          <View style={styles.statusToggle}>
            <Text style={[styles.statusText, deliveryPartner?.location_sharing_active ? styles.statusActive : styles.statusInactive]}>
              {deliveryPartner?.location_sharing_active ? 'Online' : 'Offline'}
            </Text>
            {toggleLoading ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 8 }}>
                <ActivityIndicator color={COLORS.brand} />
                {locationHint && <Text style={{ ...FONTS.caption, marginLeft: 4 }}>{locationHint}</Text>}
              </View>
            ) : (
              <Switch
                value={deliveryPartner?.location_sharing_active || false}
                onValueChange={toggleAvailability}
                trackColor={{ false: COLORS.border, true: COLORS.success + '80' }}
                thumbColor={deliveryPartner?.location_sharing_active ? COLORS.success : COLORS.textMuted}
              />
            )}
          </View>
          <TouchableOpacity onPress={() => navigation.navigate('DeliveryPreferences')} style={styles.settingsBtn}>
            <Settings color={COLORS.textSecondary} size={20} />
          </TouchableOpacity>
        </View>
      </View>
      
      {lowConfidenceWarning && deliveryPartner?.location_sharing_active && (
        <View style={styles.warningBox}>
          <AlertTriangle size={16} color={COLORS.warning} />
          <Text style={styles.warningText}>Location may be imprecise</Text>
        </View>
      )}

      {bgPermissionDenied && deliveryPartner?.location_sharing_active && (
        <TouchableOpacity
          style={[styles.warningBox, { backgroundColor: COLORS.danger + '15', borderColor: COLORS.danger + '30' }]}
          onPress={() => { import('react-native').then(rn => rn.Linking.openSettings()); }}
        >
          <AlertTriangle size={16} color={COLORS.danger} />
          <Text style={[styles.warningText, { color: COLORS.danger }]}>Background location denied. Tap to open settings.</Text>
        </TouchableOpacity>
      )}

      {IS_EXPO_GO && deliveryPartner?.location_sharing_active && (
        <View style={[styles.warningBox, { backgroundColor: COLORS.info + '15', borderColor: COLORS.info + '30' }]}>
          <Text style={[styles.warningText, { color: COLORS.info }]}>Background tracking needs a development or production build.</Text>
        </View>
      )}

      {!deliveryPartner?.location_sharing_active && (
        <View style={styles.offlineBox}>
          <Text style={styles.offlineTitle}>You are currently offline</Text>
          <Text style={styles.offlineText}>Go online to start receiving delivery orders in your area.</Text>
        </View>
      )}

      {wasAutoOfflined && !deliveryPartner?.location_sharing_active && (
        <TouchableOpacity
          style={[styles.warningBox, { backgroundColor: COLORS.warning + '20', borderWidth: 1, borderColor: COLORS.warning + '40', marginBottom: SPACING.md }]}
          onPress={() => { setWasAutoOfflined(false); toggleAvailability(); }}
        >
          <AlertTriangle size={16} color={COLORS.warning} />
          <Text style={[styles.warningText, { color: '#9a6300' }]}>You were set offline because no location was received. Tap to go online again.</Text>
        </TouchableOpacity>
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
              <Text style={styles.orderId}>Order #{activeAssignment.order_id?.slice(0, 8) || '—'}</Text>
              <View style={[styles.badge, { backgroundColor: COLORS.info + '20', borderColor: COLORS.info }]}>
                <Text style={[styles.badgeText, { color: COLORS.info }]}>
                  {(activeAssignment.status || '').replace(/_/g, ' ').toUpperCase()}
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
              <Text style={styles.earningLabel}>Earning: <Text style={styles.earningValue}>₹{parseFloat(activeAssignment.order?.delivery_partner_earning || activeAssignment.order?.delivery_charge || 0).toLocaleString('en-IN')}</Text></Text>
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
  settingsBtn: { padding: 8, backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border },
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
  warningBox: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, backgroundColor: COLORS.warning + '15', padding: SPACING.sm, borderRadius: RADIUS.sm, marginBottom: SPACING.md, borderWidth: 1, borderColor: COLORS.warning + '30' },
  warningText: { ...FONTS.medium, fontSize: 12, color: '#9a6300', flex: 1 },
});
