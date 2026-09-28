import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, ActivityIndicator, Alert, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useSelector, useDispatch } from 'react-redux';
import { fetchNearbyOrders } from '../../store/slices/deliverySlice';
import { fetchDeliveryPartner } from '../../store/slices/authSlice';
import supabase from '../../lib/supabase';
import useLocation from '../../hooks/useLocation';
import MapView, { Marker, Circle } from '../../components/Map';
import AnimatedPressable from '../../components/AnimatedPressable';
import { WifiOff, SearchX, ChevronRight, Crosshair } from '../../constants/icons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function AvailableOrdersScreen({ navigation }) {
  const dispatch = useDispatch();
  const insets = useSafeAreaInsets();
  const { deliveryPartner, profile } = useSelector((state) => state.auth);
  const { nearbyOrders, nearbyLoading, nearbyError } = useSelector((state) => state.delivery);
  
  const { status, coords, lowConfidence, hint, errorMessage, requestLocation, openSettings } = useLocation();
  const mapRef = React.useRef(null);
  const [mapReady, setMapReady] = useState(false);
  
  const locating = status === 'requesting_permission' || status === 'locating';
  
  const [radius, setRadius] = useState(deliveryPartner?.search_radius_km || 10); // km
  const [maxRadiusKm, setMaxRadiusKm] = useState(25); // Default fallback

  // Sync state if deliveryPartner updates from Preferences screen
  // Fetch the real max radius ceiling from app_settings
  useEffect(() => {
    async function loadMaxRadius() {
      try {
        const { data, error } = await supabase
          .from('app_settings')
          .select('value')
          .eq('key', 'max_delivery_radius_km')
          .single();
        if (!error && data?.value) {
          setMaxRadiusKm(Number(data.value));
        }
      } catch (err) {
        console.error('Failed to fetch max radius setting', err);
      }
    }
    loadMaxRadius();
  }, []);

  useEffect(() => {
    if (deliveryPartner?.search_radius_km) {
      setRadius(deliveryPartner.search_radius_km);
    }
  }, [deliveryPartner?.search_radius_km]);

  // Build dynamic radius options: base presets + real ceiling + partner's saved radius, deduped & sorted
  const radiusOptions = React.useMemo(() => {
    const base = [5, 10, 20];
    base.push(maxRadiusKm);
    if (radius && !base.includes(radius)) {
      base.push(radius);
    }
    return [...new Set(base)].filter(r => r > 0 && r <= maxRadiusKm).sort((a, b) => a - b);
  }, [maxRadiusKm, radius]);

  useEffect(() => {
    if (deliveryPartner?.location_sharing_active) {
      requestLocation();
    }
  }, [deliveryPartner?.location_sharing_active, radius]);

  // Fit the map to the circle when coords/radius change, or when map becomes ready
  useEffect(() => {
    if (coords && coords.latitude && coords.longitude) {
      dispatch(fetchNearbyOrders({
        lat: coords.latitude,
        lng: coords.longitude,
        radiusKm: radius
      }));
    }
  }, [coords, radius]);

  // Keep the latest fetch params in a ref so the realtime/poll callbacks
  // below don't need to re-subscribe every time coords or radius change.
  const nearbyParamsRef = useRef({ lat: null, lng: null, radiusKm: radius });
  useEffect(() => {
    nearbyParamsRef.current = { lat: coords?.latitude, lng: coords?.longitude, radiusKm: radius };
  }, [coords, radius]);

  const refetchNearby = useCallback(() => {
    const { lat, lng, radiusKm } = nearbyParamsRef.current;
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      dispatch(fetchNearbyOrders({ lat, lng, radiusKm }));
    }
  }, [dispatch]);

  // Dynamic order distribution: whenever any order enters/leaves the
  // 'ready' pool (a new order becomes ready, or another partner accepts
  // one), re-run the nearby-orders query so this screen stays live —
  // this is what lets a partner who just came online see a pending
  // order, and makes an order disappear the moment someone else takes it.
  useEffect(() => {
    if (!deliveryPartner?.location_sharing_active) return;
    let debounceTimer = null;
    const channel = supabase
      .channel('delivery-pool-events')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'delivery_pool_events' }, () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(refetchNearby, 400);
      })
      .subscribe();

    return () => {
      clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [deliveryPartner?.location_sharing_active, refetchNearby]);

  // Belt-and-suspenders polling in case the realtime socket drops —
  // only while this screen is focused and the partner is online.
  useFocusEffect(
    useCallback(() => {
      if (!deliveryPartner?.location_sharing_active) return undefined;
      const interval = setInterval(refetchNearby, 20000);
      return () => clearInterval(interval);
    }, [deliveryPartner?.location_sharing_active, refetchNearby])
  );

  useEffect(() => {
    if (coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude) && radius > 0) {
      if (mapRef.current) {
        mapRef.current.fitToCircle(coords, radius * 1000, {
          edgePadding: { top: 30, right: 30, bottom: 30, left: 30 },
          animated: true,
        });
      }
    }
  }, [coords, radius, mapReady]);

  const handleMapReady = useCallback(() => {
    setMapReady(true);
  }, []);

  async function handleRadiusChange(r) {
    if (r === radius) return;
    setRadius(r); // Optimistic update
    try {
      const { error } = await supabase.rpc('update_delivery_search_radius', { p_radius_km: r });
      if (!error && profile?.id) {
        dispatch(fetchDeliveryPartner(profile.id));
      }
    } catch (err) {
      console.error('Failed to persist radius change', err);
    }
  }

  const renderItem = ({ item }) => (
    <AnimatedPressable 
      style={styles.card}
      onPress={() => navigation.navigate('AcceptOrder', { orderInfo: item })}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.orderId}>Order #{item.order_id?.slice(0, 8) || '—'}</Text>
        <Text style={styles.distance}>{(parseFloat(item.distance_km || 0) + parseFloat(item.delivery_distance_km || 0)).toFixed(1)} km total</Text>
      </View>
      
      <View style={styles.addressBox}>
        <Text style={styles.addressLabel}>Drop-off</Text>
        <Text style={styles.addressText} numberOfLines={2}>{item.delivery_address}</Text>
      </View>

      <View style={styles.cardFooter}>
        <View style={{ gap: 2 }}>
          <Text style={styles.totalText}>Order Value: ₹{parseFloat(item.total).toLocaleString('en-IN')}</Text>
          <Text style={[styles.totalText, { color: COLORS.brand, fontWeight: '700' }]}>Earning: ₹{parseFloat(item.delivery_partner_earning || item.delivery_charge || 0).toLocaleString('en-IN')}</Text>
        </View>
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
      <View style={[styles.header, { paddingTop: Math.max(insets.top, SPACING.lg) }]}>
        <View style={styles.headerTop}>
          <Text style={styles.title}>Available Orders</Text>
          <TouchableOpacity onPress={requestLocation} disabled={locating} style={styles.refreshLocBtn}>
            {locating ? <ActivityIndicator size="small" color={COLORS.brand} /> : <Crosshair size={20} color={COLORS.brand} />}
          </TouchableOpacity>
        </View>
        <View style={styles.radiusSelector}>
          {radiusOptions.map(r => (
            <TouchableOpacity 
              key={r}
              style={[styles.radiusBtn, radius === r && styles.radiusBtnActive]}
              onPress={() => handleRadiusChange(r)}
            >
              <Text style={[styles.radiusText, radius === r && styles.radiusTextActive]}>{r}km</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {lowConfidence && (
        <View style={styles.warningBox}>
          <Text style={styles.warningText}>Your location may be imprecise — nearby orders might not be accurate</Text>
        </View>
      )}

      {status === 'denied' || status === 'blocked' || status === 'services_off' || status === 'error' || status === 'timeout' ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMessage}</Text>
          <TouchableOpacity 
            style={styles.retryBtn} 
            onPress={status === 'blocked' || (status === 'services_off' && Platform.OS === 'ios') ? openSettings : requestLocation}
          >
            <Text style={styles.retryText}>
              {status === 'blocked' || (status === 'services_off' && Platform.OS === 'ios') ? 'Open Settings' : 'Retry'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.contentContainer}>
          {coords && (
            <View style={styles.mapContainer}>
              <MapView
                ref={mapRef}
                style={styles.map}
                initialRegion={{
                  latitude: coords.latitude,
                  longitude: coords.longitude,
                  latitudeDelta: (radius * 2 / 111) * 1.3,
                  longitudeDelta: (radius * 2 / (111 * Math.cos(coords.latitude * Math.PI / 180))) * 1.3,
                }}
                showsUserLocation={true}
                userLocation={coords}
                showsMyLocationButton={false}
                pitchEnabled={false}
                rotateEnabled={false}
                zoomControlEnabled={true}
                onMapReady={handleMapReady}
              >
                {Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude) && radius > 0 && (
                  <Circle
                    identifier="search-radius"
                    center={{ latitude: coords.latitude, longitude: coords.longitude }}
                    radius={radius * 1000}
                    strokeColor={COLORS.brand}
                    strokeWidth={2}
                    fillColor={COLORS.brand}
                    fillOpacity={0.13}
                  />
                )}
                {nearbyOrders.map((item) => {
                  const lat = Number(item.pickup_lat);
                  const lng = Number(item.pickup_lng);
                  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
                  return (
                    <Marker
                      key={item.order_id}
                      coordinate={{ latitude: lat, longitude: lng }}
                      pinColor={COLORS.brand}
                      title={item.store_name || 'Pickup'}
                    />
                  );
                })}
              </MapView>
              <View style={styles.mapCaption} pointerEvents="none">
                <Text style={styles.mapCaptionText}>
                  {radius} km{nearbyOrders.length > 0 ? ` · ${nearbyOrders.length} order${nearbyOrders.length !== 1 ? 's' : ''}` : ''}
                </Text>
              </View>
            </View>
          )}
          
          <FlatList
            data={nearbyOrders}
            keyExtractor={item => item.order_id}
            renderItem={renderItem}
            contentContainerStyle={styles.list}
            refreshControl={<RefreshControl refreshing={nearbyLoading || locating} onRefresh={requestLocation} tintColor={COLORS.brand} title={hint || undefined} />}
            ListEmptyComponent={
              (nearbyLoading || locating) ? (
                hint ? (
                  <View style={{ padding: SPACING.xxxl, alignItems: 'center' }}>
                    <Text style={{ ...FONTS.caption, color: COLORS.textSecondary, marginTop: SPACING.md }}>{hint}</Text>
                  </View>
                ) : null
              ) : nearbyError ? (
                <View style={styles.errorRetryContainer}>
                  <Text style={styles.errorRetryTitle}>Couldn't load nearby orders</Text>
                  <Text style={styles.errorRetryMessage}>{nearbyError.message}{nearbyError.code ? ` (${nearbyError.code})` : ''}</Text>
                  <TouchableOpacity style={styles.errorRetryBtn} onPress={refetchNearby}>
                    <Text style={styles.errorRetryBtnText}>Tap to retry</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.emptyContainer}>
                  <SearchX color={COLORS.textMuted} size={48} style={styles.emptyIcon} />
                  <Text style={styles.emptyTitle}>No orders nearby</Text>
                  <Text style={styles.emptyDesc}>Try increasing your search radius or check back later.</Text>
                </View>
              )
            }
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { padding: SPACING.lg, paddingBottom: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.md },
  title: { ...FONTS.h1, fontSize: 24 },
  refreshLocBtn: { padding: SPACING.sm, backgroundColor: COLORS.brand + '20', borderRadius: RADIUS.full },
  radiusSelector: { flexDirection: 'row', gap: SPACING.sm },
  radiusBtn: { paddingHorizontal: 16, paddingVertical: 6, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surfaceLight },
  radiusBtnActive: { borderColor: COLORS.brand, backgroundColor: COLORS.brand + '20' },
  radiusText: { ...FONTS.medium, fontSize: 12, color: COLORS.textSecondary },
  radiusTextActive: { color: COLORS.brand, fontWeight: '700' },
  contentContainer: { flex: 1 },
  mapContainer: { height: 250, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  map: { flex: 1 },
  mapCaption: {
    position: 'absolute',
    bottom: SPACING.sm,
    left: SPACING.sm,
    backgroundColor: 'rgba(28,25,23,0.65)',
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.sm,
  },
  mapCaptionText: {
    ...FONTS.semibold,
    fontSize: 11,
    color: COLORS.white,
  },
  list: { padding: SPACING.lg, paddingBottom: 100, gap: SPACING.md, flexGrow: 1 },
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
  warningBox: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, backgroundColor: COLORS.warning + '15', padding: SPACING.sm, borderBottomWidth: 1, borderBottomColor: COLORS.warning + '30' },
  warningText: { ...FONTS.medium, fontSize: 12, color: '#9a6300', flex: 1 },
  errorRetryContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xxxl },
  errorRetryTitle: { ...FONTS.h3, color: COLORS.danger, marginBottom: SPACING.sm },
  errorRetryMessage: { ...FONTS.regular, fontSize: 13, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 20, marginBottom: SPACING.lg },
  errorRetryBtn: { backgroundColor: COLORS.danger, paddingHorizontal: 28, paddingVertical: 10, borderRadius: RADIUS.full },
  errorRetryBtnText: { ...FONTS.semibold, color: COLORS.white, fontSize: 14 },
});
