import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, ActivityIndicator, Alert } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { fetchNearbyOrders } from '../../store/slices/deliverySlice';
import * as Location from 'expo-location';
import AnimatedPressable from '../../components/AnimatedPressable';
import { WifiOff, SearchX, ChevronRight } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function AvailableOrdersScreen({ navigation }) {
  const dispatch = useDispatch();
  const { deliveryPartner } = useSelector((state) => state.auth);
  const { nearbyOrders, nearbyLoading } = useSelector((state) => state.delivery);
  
  const [locationError, setLocationError] = useState(null);
  const [locating, setLocating] = useState(false);
  const [radius, setRadius] = useState(10); // km

  useEffect(() => {
    if (deliveryPartner?.location_sharing_active) {
      loadNearbyOrders();
    }
  }, [deliveryPartner?.location_sharing_active, radius]);

  async function loadNearbyOrders() {
    setLocating(true);
    setLocationError(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocationError('Location permission denied. Cannot find nearby orders.');
        return;
      }

      const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      
      dispatch(fetchNearbyOrders({
        lat: location.coords.latitude,
        lng: location.coords.longitude,
        radiusKm: radius
      }));
    } catch (err) {
      setLocationError(err.message || 'Failed to get location');
    } finally {
      setLocating(false);
    }
  }

  const renderItem = ({ item }) => (
    <AnimatedPressable 
      style={styles.card}
      onPress={() => navigation.navigate('AcceptOrder', { orderInfo: item })}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.orderId}>Order #{item.order_id.slice(0, 8)}</Text>
        <Text style={styles.distance}>{parseFloat(item.distance_km).toFixed(1)} km away</Text>
      </View>
      
      <View style={styles.addressBox}>
        <Text style={styles.addressLabel}>Drop-off</Text>
        <Text style={styles.addressText} numberOfLines={2}>{item.delivery_address}</Text>
      </View>

      <View style={styles.cardFooter}>
        <Text style={styles.totalText}>Order Value: ₹{parseFloat(item.total).toLocaleString('en-IN')}</Text>
        <View style={styles.viewRow}>
          <Text style={styles.viewText}>View</Text>
          <ChevronRight color={COLORS.brand} size={16} />
        </View>
      </View>
    </AnimatedPressable>
  );

  if (!deliveryPartner?.location_sharing_active) {
    return (
      <View style={styles.emptyContainer}>
        <WifiOff color={COLORS.textMuted} size={48} style={styles.emptyIcon} />
        <Text style={styles.emptyTitle}>You are offline</Text>
        <Text style={styles.emptyDesc}>Go online from the home screen to see available orders in your area.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Available Orders</Text>
        <View style={styles.radiusSelector}>
          {[5, 10, 20].map(r => (
            <TouchableOpacity 
              key={r}
              style={[styles.radiusBtn, radius === r && styles.radiusBtnActive]}
              onPress={() => setRadius(r)}
            >
              <Text style={[styles.radiusText, radius === r && styles.radiusTextActive]}>{r}km</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {locationError ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{locationError}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={loadNearbyOrders}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={nearbyOrders}
          keyExtractor={item => item.order_id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={nearbyLoading || locating} onRefresh={loadNearbyOrders} tintColor={COLORS.brand} />}
          ListEmptyComponent={
            (nearbyLoading || locating) ? null : (
              <View style={styles.emptyContainer}>
                <SearchX color={COLORS.textMuted} size={48} style={styles.emptyIcon} />
                <Text style={styles.emptyTitle}>No orders nearby</Text>
                <Text style={styles.emptyDesc}>Try increasing your search radius or check back later.</Text>
              </View>
            )
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { padding: SPACING.lg, paddingBottom: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  title: { ...FONTS.h1, fontSize: 24, marginBottom: SPACING.md },
  radiusSelector: { flexDirection: 'row', gap: SPACING.sm },
  radiusBtn: { paddingHorizontal: 16, paddingVertical: 6, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surfaceLight },
  radiusBtnActive: { borderColor: COLORS.brand, backgroundColor: COLORS.brand + '20' },
  radiusText: { ...FONTS.medium, fontSize: 12, color: COLORS.textSecondary },
  radiusTextActive: { color: COLORS.brand, fontWeight: '700' },
  list: { padding: SPACING.lg, paddingBottom: 100, gap: SPACING.md },
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.md, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.border },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.md },
  orderId: { ...FONTS.semibold, fontSize: 14, fontFamily: 'monospace' },
  distance: { ...FONTS.bold, fontSize: 13, color: COLORS.brand },
  addressBox: { backgroundColor: COLORS.surfaceLight, padding: SPACING.md, borderRadius: RADIUS.sm, marginBottom: SPACING.md },
  addressLabel: { ...FONTS.caption, fontSize: 11, marginBottom: 4 },
  addressText: { ...FONTS.regular, fontSize: 13, lineHeight: 18 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: SPACING.sm, borderTopWidth: 1, borderTopColor: COLORS.border },
  totalText: { ...FONTS.medium, fontSize: 13, color: COLORS.textSecondary },
  viewRow: { flexDirection: 'row', alignItems: 'center' },
  viewText: { ...FONTS.semibold, fontSize: 14, color: COLORS.brand },
  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xxxl },
  emptyIcon: { marginBottom: 16 },
  emptyTitle: { ...FONTS.h3, marginBottom: 8 },
  emptyDesc: { ...FONTS.regular, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 20 },
  errorBox: { margin: SPACING.lg, padding: SPACING.lg, backgroundColor: COLORS.danger + '20', borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.danger, alignItems: 'center' },
  errorText: { ...FONTS.medium, color: COLORS.danger, textAlign: 'center', marginBottom: SPACING.md },
  retryBtn: { backgroundColor: COLORS.danger, paddingHorizontal: 24, paddingVertical: 8, borderRadius: RADIUS.full },
  retryText: { ...FONTS.semibold, color: COLORS.white },
});
