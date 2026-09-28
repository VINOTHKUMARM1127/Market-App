import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { fetchActiveAssignment } from '../../store/slices/deliverySlice';
import { fetchDeliveryPartner } from '../../store/slices/authSlice';
import AnimatedPressable from '../../components/AnimatedPressable';
import { reconcileAcceptOrder } from '../../lib/reconcileTimeout';
import { ArrowLeft, Store, MapPin } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function AcceptOrderScreen({ route, navigation }) {
  const dispatch = useDispatch();
  const { deliveryPartner, profile } = useSelector((state) => state.auth);
  const { orderInfo } = route.params;
  
  const [loading, setLoading] = useState(false);

  async function handleAccept() {
    setLoading(true);
    try {
      // Client-side timeout: if the RPC doesn't resolve within 15s,
      // abort and let the user retry instead of spinning forever.
      const ACCEPT_TIMEOUT_MS = 15000;
      const rpcPromise = supabase.rpc('accept_delivery_order', {
        p_order_id: orderInfo.order_id
      });
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('REQUEST_TIMEOUT')), ACCEPT_TIMEOUT_MS)
      );

      const { data: assignmentId, error } = await Promise.race([rpcPromise, timeoutPromise]);

      if (error) {
        const msg = error.message || '';
        if (msg.includes('ALREADY_ASSIGNED')) {
          Alert.alert(
            'Order Already Taken',
            'This order has already been accepted by another delivery partner.'
          );
          navigation.goBack();
          return;
        }
        if (msg.includes('already has an active assignment') || msg.includes('ACTIVE_ASSIGNMENT_EXISTS')) {
          Alert.alert(
            'Active Delivery Exists',
            'You already have an active delivery. Complete it before accepting another order.'
          );
          navigation.goBack();
          return;
        }
        if (msg.includes('ORDER_NOT_READY')) {
          Alert.alert('Unavailable', 'This order is no longer available for pickup.');
          navigation.goBack();
          return;
        }
        if (msg.includes('OUT_OF_RANGE')) {
          Alert.alert('Too Far Away', 'You are outside the allowed pickup radius for this order. Move closer or increase your search radius.');
          navigation.goBack();
          return;
        }
        if (msg.includes('NOT_ELIGIBLE')) {
          Alert.alert('Not Available', 'This order is reserved for a store\u2019s own delivery team.');
          navigation.goBack();
          return;
        }
        if (msg.includes('LOCATION_UNKNOWN')) {
          Alert.alert('Location Required', 'Please enable location sharing before accepting orders.');
          setLoading(false);
          return;
        }
        if (msg.includes('PICKUP_UNKNOWN')) {
          Alert.alert('Pickup Location Missing', 'This order has no pickup location yet. Please contact admin.');
          setLoading(false);
          return;
        }
        if (msg.includes('not a verified, active') || msg.includes('Caller is not a verified')) {
          // Refetch partner state and show clear message
          if (profile?.id) dispatch(fetchDeliveryPartner(profile.id));
          Alert.alert('You Are Offline', 'Your online status has changed. Please go online again to accept orders.');
          setLoading(false);
          return;
        }
        throw error;
      }

      // Refresh active assignment state
      await dispatch(fetchActiveAssignment(deliveryPartner.id));
      
      // Navigate to the Dashboard stack's ActiveDelivery screen
      navigation.navigate('DashTab', { screen: 'ActiveDelivery' });
    } catch (err) {
      const errMsg = err.message || '';
      if (errMsg.includes('REQUEST_TIMEOUT')) {
        const { succeeded } = await reconcileAcceptOrder(orderInfo.order_id, deliveryPartner.id);
        if (succeeded) {
          await dispatch(fetchActiveAssignment(deliveryPartner.id));
          Alert.alert('Order Accepted', 'Your order was accepted successfully (confirmed after timeout).');
          navigation.navigate('DashTab', { screen: 'ActiveDelivery' });
          return;
        } else {
          Alert.alert('Request Timed Out', 'The server took too long to respond. Please check your connection and try again.');
        }
      } else if (errMsg.includes('ALREADY_ASSIGNED')) {
        Alert.alert('Order Already Taken', 'This order has already been accepted by another delivery partner.');
      } else if (errMsg.includes('already has an active assignment') || errMsg.includes('ACTIVE_ASSIGNMENT_EXISTS')) {
        Alert.alert('Active Delivery Exists', 'You already have an active delivery. Complete it before accepting another order.');
      } else if (errMsg.includes('ORDER_NOT_READY')) {
        Alert.alert('Unavailable', 'This order is no longer available for pickup.');
      } else if (errMsg.includes('OUT_OF_RANGE')) {
        Alert.alert('Too Far Away', 'You are outside the allowed pickup radius for this order.');
      } else if (errMsg.includes('NOT_ELIGIBLE')) {
        Alert.alert('Not Available', 'This order is reserved for a store\u2019s own delivery team.');
      } else if (errMsg.includes('LOCATION_UNKNOWN')) {
        Alert.alert('Location Required', 'Please enable location sharing before accepting orders.');
      } else {
        Alert.alert('Error', errMsg);
      }
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={24} />
        </TouchableOpacity>
        <Text style={styles.title}>Order Details</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Delivery Earning</Text>
          <Text style={styles.summaryValue}>₹{parseFloat(orderInfo.delivery_partner_earning || orderInfo.delivery_charge || 0).toLocaleString('en-IN')}</Text>
          <View style={styles.distanceDetails}>
            <View style={styles.distanceBadge}>
              <Text style={styles.distanceText}>Pickup: {parseFloat(orderInfo.distance_km || 0).toFixed(1)} km</Text>
            </View>
            <View style={styles.distanceBadge}>
              <Text style={styles.distanceText}>Delivery: {parseFloat(orderInfo.delivery_distance_km || 0).toFixed(1)} km</Text>
            </View>
            <View style={[styles.distanceBadge, styles.distanceBadgeTotal]}>
              <Text style={styles.totalDistanceText}>Total: {(parseFloat(orderInfo.distance_km || 0) + parseFloat(orderInfo.delivery_distance_km || 0)).toFixed(1)} km</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Pickup</Text>
          <View style={styles.locationCard}>
            <View style={styles.locationIconBox}><Store color={COLORS.textPrimary} size={24} /></View>
            <View style={styles.locationInfo}>
              <Text style={styles.locationName}>{orderInfo.store_name || 'Store Location'}</Text>
              <Text style={styles.locationAddress} numberOfLines={2}>{orderInfo.pickup_address}</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Drop-off</Text>
          <View style={styles.locationCard}>
            <View style={styles.locationIconBox}><MapPin color={COLORS.textPrimary} size={24} /></View>
            <View style={styles.locationInfo}>
              <Text style={styles.locationName}>Customer</Text>
              <Text style={styles.locationAddress}>{orderInfo.delivery_address}</Text>
            </View>
          </View>
        </View>

        <View style={styles.infoBox}>
          <Text style={styles.infoText}>
            Accepting this order means you commit to picking it up and delivering it promptly. 
            Once accepted, you will receive the exact store address and pickup instructions.
          </Text>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <AnimatedPressable
          style={[styles.acceptBtn, loading && styles.acceptBtnDisabled]}
          onPress={handleAccept}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color={COLORS.black} />
          ) : (
            <Text style={styles.acceptBtnText}>Accept Order</Text>
          )}
        </AnimatedPressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { flexDirection: 'row', alignItems: 'center', padding: SPACING.lg },
  backButton: { marginRight: SPACING.md, padding: SPACING.xs },
  backButtonText: { fontSize: 24, color: COLORS.textPrimary },
  title: { ...FONTS.h1, fontSize: 20 },
  scroll: { padding: SPACING.lg, paddingBottom: 100 },
  summaryCard: { backgroundColor: COLORS.brand + '15', borderRadius: RADIUS.md, padding: SPACING.xl, alignItems: 'center', borderWidth: 1, borderColor: COLORS.brand + '50', marginBottom: SPACING.xl },
  summaryLabel: { ...FONTS.medium, color: COLORS.brandDark, marginBottom: 8 },
  summaryValue: { ...FONTS.bold, fontSize: 28, color: COLORS.brand, marginBottom: 8 },
  distanceDetails: { flexDirection: 'row', alignItems: 'center', marginTop: 4, flexWrap: 'wrap', justifyContent: 'center' },
  distanceBadge: { backgroundColor: COLORS.surfaceLight, paddingHorizontal: 8, paddingVertical: 4, borderRadius: RADIUS.sm, marginHorizontal: 4, marginBottom: 4 },
  distanceBadgeTotal: { backgroundColor: COLORS.brand + '20', borderWidth: 1, borderColor: COLORS.brand },
  distanceText: { ...FONTS.regular, color: COLORS.textSecondary, fontSize: 13 },
  totalDistanceText: { ...FONTS.semibold, color: COLORS.brandDark, fontSize: 13 },
  section: { marginBottom: SPACING.xl },
  sectionTitle: { ...FONTS.h3, marginBottom: SPACING.md },
  locationCard: { flexDirection: 'row', backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center' },
  locationIconBox: { marginRight: SPACING.md, width: 32, alignItems: 'center' },
  locationInfo: { flex: 1 },
  locationName: { ...FONTS.semibold, fontSize: 15, marginBottom: 4 },
  locationAddress: { ...FONTS.regular, color: COLORS.textSecondary, lineHeight: 18 },
  infoBox: { backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.md, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.border, borderStyle: 'dashed' },
  infoText: { ...FONTS.caption, lineHeight: 20, textAlign: 'center' },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: SPACING.lg, backgroundColor: COLORS.surface, borderTopWidth: 1, borderTopColor: COLORS.border },
  acceptBtn: { backgroundColor: COLORS.brand, borderRadius: RADIUS.md, paddingVertical: 16, alignItems: 'center' },
  acceptBtnDisabled: { opacity: 0.7 },
  acceptBtnText: { ...FONTS.bold, color: COLORS.black, fontSize: 16 },
});
