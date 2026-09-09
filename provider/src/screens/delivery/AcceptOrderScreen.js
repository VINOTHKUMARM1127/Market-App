import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { fetchActiveAssignment } from '../../store/slices/deliverySlice';
import AnimatedPressable from '../../components/AnimatedPressable';
import { ArrowLeft, Store, MapPin } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function AcceptOrderScreen({ route, navigation }) {
  const dispatch = useDispatch();
  const { deliveryPartner } = useSelector((state) => state.auth);
  const { orderInfo } = route.params;
  
  const [loading, setLoading] = useState(false);

  async function handleAccept() {
    setLoading(true);
    try {
      const { data: assignmentId, error } = await supabase.rpc('accept_delivery_order', {
        p_order_id: orderInfo.order_id
      });

      if (error) {
        // Handle specific error cases gracefully
        if (error.message.includes('already has an active assignment')) {
          Alert.alert('Too Late', 'Another partner already accepted this order.');
          navigation.goBack();
          return;
        }
        throw error;
      }

      // Refresh active assignment state
      await dispatch(fetchActiveAssignment(deliveryPartner.id));
      
      // Navigate to the Dashboard stack's ActiveDelivery screen
      navigation.navigate('DashTab', { screen: 'ActiveDelivery' });
    } catch (err) {
      if (err.message && err.message.includes('ALREADY_ASSIGNED')) {
        Alert.alert('Too Late', 'Another delivery partner has already accepted this order.');
      } else {
        Alert.alert('Error', err.message);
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
          {/* Note: In a real app we'd fetch the full order details here to show the exact delivery charge. 
              For now we use a generic placeholder or assume it's part of the total if not passed explicitly */}
          <Text style={styles.summaryValue}>View on pickup</Text>
          <Text style={styles.distanceText}>{parseFloat(orderInfo.distance_km).toFixed(1)} km from your current location</Text>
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
  distanceText: { ...FONTS.regular, color: COLORS.textSecondary },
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
