import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Linking } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { fetchActiveAssignment } from '../../store/slices/deliverySlice';
import AnimatedPressable from '../../components/AnimatedPressable';
import { Bike, ArrowLeft, Navigation } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import { format } from 'date-fns';

export default function ActiveDeliveryScreen({ navigation }) {
  const dispatch = useDispatch();
  const { deliveryPartner } = useSelector((state) => state.auth);
  const { activeAssignment } = useSelector((state) => state.delivery);
  
  const [loading, setLoading] = useState(false);

  if (!activeAssignment) {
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

  const { order, status } = activeAssignment;

  if (!order) {
    return (
      <View style={styles.emptyContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={[styles.emptyTitle, { marginTop: SPACING.md }]}>Loading order details...</Text>
      </View>
    );
  }

  async function updateStatus(newStatus) {
    setLoading(true);
    try {
      const { error } = await supabase
        .from('delivery_assignments')
        .update({ status: newStatus })
        .eq('id', activeAssignment.id);

      if (error) throw error;
      await dispatch(fetchActiveAssignment(deliveryPartner.id));
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setLoading(false);
    }
  }

  function openMaps(lat, lng, label) {
    const url = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    Linking.openURL(url).catch(() => {
      Alert.alert('Error', 'Could not open maps application.');
    });
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={24} />
        </TouchableOpacity>
        <View>
          <Text style={styles.title}>Delivery Details</Text>
          <Text style={styles.subtitle}>Order #{order.id.slice(0, 8)}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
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

        {/* Store Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>1. Pickup at Store</Text>
            {status === 'assigned' && (
              <TouchableOpacity style={styles.mapBtn} onPress={() => {
                const lat = order.store?.lat || 11.3410;
                const lng = order.store?.lng || 77.7172;
                const name = order.store?.name || 'Owner Warehouse';
                openMaps(lat, lng, name);
              }}>
                <Text style={styles.mapBtnText}>Navigate</Text>
                <Navigation color={COLORS.brand} size={14} style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            )}
          </View>
          <View style={[styles.card, status !== 'assigned' && styles.cardDimmed]}>
            <Text style={styles.cardTitle}>{order.store?.name || 'Owner Warehouse'}</Text>
            <Text style={styles.cardText}>{order.store?.address || 'Main Warehouse, Erode'}</Text>
          </View>
        </View>

        {/* Customer Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>2. Deliver to Customer</Text>
            {(status === 'picked_up' || status === 'in_transit') && (
              <TouchableOpacity style={styles.mapBtn} onPress={() => openMaps(order.delivery_lat, order.delivery_lng, 'Customer')}>
                <Text style={styles.mapBtnText}>Navigate</Text>
                <Navigation color={COLORS.brand} size={14} style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            )}
          </View>
          <View style={[styles.card, (status === 'assigned') && styles.cardDimmed]}>
            <Text style={styles.cardTitle}>Customer Address</Text>
            <Text style={styles.cardText}>{order.delivery_address}</Text>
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
            <Text style={styles.cardText}>Your Earnings: ₹{parseFloat(order.delivery_charge).toLocaleString('en-IN')}</Text>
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
  notesBox: { marginTop: SPACING.md, padding: SPACING.md, backgroundColor: COLORS.warning + '15', borderRadius: RADIUS.sm, borderWidth: 1, borderColor: COLORS.warning + '50' },
  notesLabel: { ...FONTS.semibold, color: COLORS.warning, fontSize: 12, marginBottom: 4 },
  notesText: { ...FONTS.regular, color: COLORS.textPrimary, fontSize: 13, lineHeight: 18 },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: SPACING.lg, backgroundColor: COLORS.surface, borderTopWidth: 1, borderTopColor: COLORS.border },
  actionBtn: { backgroundColor: COLORS.brand, borderRadius: RADIUS.md, paddingVertical: 16, alignItems: 'center' },
  actionBtnText: { ...FONTS.bold, color: COLORS.black, fontSize: 16 },
});
