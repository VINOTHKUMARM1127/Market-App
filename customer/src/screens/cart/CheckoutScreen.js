import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import { SkeletonBlock, SkeletonLine, SkeletonRegion } from '../../components/Skeleton';
import { quote } from '../../lib/quote';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useState, useCallback, useRef } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Pressable, StyleSheet, ActivityIndicator, Image, Platform } from 'react-native';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { showAlert } from '../../lib/alert';
import { useFocusEffect } from '@react-navigation/native';
import { useSelector, useDispatch } from 'react-redux';
import supabase, { SecureStoreAdapter } from '../../lib/supabase';
import { selectCartItems, selectCartGroupName, fetchCart, removeUnavailableItems, syncCartPrices } from '../../store/slices/cartSlice';
import { selectActiveColor, selectSections } from '../../store/slices/themeSlice';
import { useDeliveryZone } from '../../hooks/useDeliveryZone';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { MapPin, XCircle, CheckCircle, CreditCard, Lightbulb, ShieldCheck, Home, Check, Banknote, Shield, Package, Layers } from 'lucide-react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import MapView, { Marker } from '../../components/Map';
import { validateCartItems } from '../../lib/cartValidation';
import RequireLogin from '../../components/RequireLogin';

/**
 * Checkout screen — rules 4.2 + 4.3.
 *
 * 4.2: Verification gating — non-verified sees Razorpay ONLY, COD not rendered.
 * 4.3: Delivery zone check — calls RPC, blocks if out of range.
 */
export default function CheckoutScreen({ navigation }) {
  useCustomerLanguage();
  const { isDesktop } = useResponsiveLayout();
  const dispatch = useDispatch();
  const items = useSelector(selectCartItems);
  const activeColor = useSelector(selectActiveColor);
  const sections = useSelector(selectSections);
  const cartGroupName = useSelector(selectCartGroupName);
  const { profile } = useSelector((state) => state.auth);
  const storeId = useSelector((state) => state.cart.storeId);
  const storeName = useSelector((state) => state.cart.storeName);
  const sectionId = useSelector((state) => state.cart.sectionId);

  // Group items by section
  const itemsBySection = React.useMemo(() => {
    const map = {};
    items.forEach((item) => {
      const sId = item.sectionId || 'default';
      if (!map[sId]) {
        map[sId] = {
          sectionId: item.sectionId,
          section: sections.find((s) => s.id === item.sectionId),
          items: [],
          subtotal: 0,
        };
      }
      map[sId].items.push(item);
      map[sId].subtotal += item.unitPrice * item.quantity;
    });
    return Object.values(map);
  }, [items, sections]);

  const [selectedSectionIdx, setSelectedSectionIdx] = useState(0);

  const btnScale = useSharedValue(1);
  const animatedBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: btnScale.value }]
  }));

  const { checkZone, checking, result: zoneResult, error: zoneError, resetZone } = useDeliveryZone();
  const [addresses, setAddresses] = useState([]);
  const [addressResult, setAddressResult] = useState(null);
  const addressRequest = useRef(0);
  const addressLoading = Boolean(profile?.id && addressResult?.userId !== profile.id);
  const [selectedAddress, setSelectedAddress] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('razorpay');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [liveIsVerified, setLiveIsVerified] = useState(profile?.verification_status === 'verified');
  const [checkingVerification, setCheckingVerification] = useState(true);

  // Verification status — fetch live on focus so it's never stale
  useFocusEffect(
    useCallback(() => {
      async function checkVerification() {
        if (!profile?.id) {
          setCheckingVerification(false);
          return;
        }
        
        const { data, error } = await supabase
          .from('users')
          .select('verification_status')
          .eq('id', profile.id)
          .single();
          
        if (!error && data) {
          setLiveIsVerified(data.verification_status === 'verified');
        }
        setCheckingVerification(false);
      }
      checkVerification();
      
      if (profile?.id && items.length > 0) {
        dispatch(syncCartPrices(profile.id)).unwrap().then(res => {
          if (res?.changes) {
            showAlert(translate("Prices Updated"), translate("Some items in your cart had price changes."));
          }
        }).catch(console.error);
      }
    }, [profile?.id, items.length, dispatch])
  );

  const hasPickedDefault = React.useRef(false);
  const selectedAddressRef = React.useRef(null);

  function handleAddressSelect(addr) {
    setSelectedAddress(addr);
    selectedAddressRef.current = addr;
    if (addr?.lat != null && addr?.lng != null) {
      checkZone(addr.lat, addr.lng);
    } else {
      resetZone();
    }
  }

  const fetchAddresses = useCallback(async () => {
    if (!profile?.id) return;
    const requestId = ++addressRequest.current;
    setAddressResult((current) => current?.error ? null : current);
    const { data: addr, error } = await withTimeout(supabase
      .from('addresses')
      .select('*')
      .eq('user_id', profile.id)
      .order('is_default', { ascending: false })).catch((error) => ({ error }));

    if (requestId !== addressRequest.current) return;
    if (error) {
      setAddressResult({ userId: profile.id, error: true });
      return;
    }
    setAddressResult({ userId: profile.id });
    setAddresses(addr || []);
    
    if (addr?.length > 0) {
      if (!hasPickedDefault.current) {
        const defaultAddr = addr.find(a => a.is_default) || addr[0];
        handleAddressSelect(defaultAddr);
        hasPickedDefault.current = true;
      } else if (selectedAddressRef.current) {
        // Re-sync: the selected address may have been edited or deleted
        const refreshed = addr.find(a => a.id === selectedAddressRef.current.id);
        if (refreshed) {
          handleAddressSelect(refreshed);
        } else {
          const fallback = addr.find(a => a.is_default) || addr[0];
          handleAddressSelect(fallback);
        }
      }
    } else {
      setSelectedAddress(null);
      selectedAddressRef.current = null;
      resetZone();
    }
  }, [profile?.id]);

  useFocusEffect(useCallback(() => {
    fetchAddresses();
    return () => { addressRequest.current += 1; };
  }, [fetchAddresses]));

  const insets = useSafeAreaInsets();
  const [minimumPending, setMinimumPending] = useState(true);
  const [reload, retry] = useState(0);
  const [minimum, setMinimum] = useState(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    setMinimumPending(true);
    setMinimum(null);
    supabase.from('app_settings').select('value').eq('key','min_order_amount').single()
      .then(({ data }) => {
        if (active) setMinimumPending(false);
        if (active) setMinimum(Number.isFinite(data?.value) && data.value >= 0 ? data.value : null);
      });
    return () => { active = false; };
  }, [reload]));

  const orderGroups = paymentMethod === 'razorpay'
    ? [itemsBySection[selectedSectionIdx] || itemsBySection[0]].filter(Boolean)
    : itemsBySection;
  const { subtotal, priced: pricingAvailable, platformFeePercent, deliveryCharge, platformFee, grandTotal } = quote(orderGroups, zoneResult);
  const feeStatus = !selectedAddress ? translate("Select address")
    : checking ? translate("Checking…")
    : zoneError || !zoneResult ? translate("Unavailable")
    : !zoneResult.in_range ? translate("Not deliverable")
    : !pricingAvailable ? translate("Pricing unavailable")
    : null;
  const belowMinimum = minimum != null && Math.round(subtotal * 100) < Math.round(minimum * 100);
  const canCheckout = Boolean(!addressResult?.error && !addressLoading && minimum != null && !belowMinimum && profile?.id && pricingAvailable && selectedAddress &&
    orderGroups.length && !checking && !checkingVerification && !submitting &&
    (paymentMethod !== 'cod' || liveIsVerified));

  async function handlePlaceOrder() {
    if (!canCheckout || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const selectedItems = orderGroups.flatMap((group) => group.items);
      const result = await validateCartItems(selectedItems, storeId);
      if (!result.valid) {
        navigation.navigate('Cart');
        showAlert(translate("Items Unavailable"), result.messages.join('\n'));
        return;
      }

      const refreshed = await checkZone(selectedAddress.lat, selectedAddress.lng);
      if (quote(orderGroups, refreshed).grandTotal !== grandTotal) {
        showAlert(translate('Pricing unavailable'), translate('Review delivery charges and try again.'));
        return;
      }
      const orderSections = orderGroups.map((group) => ({
        quoted_amount: quote([group], refreshed).grandTotal,
        section_id: group.sectionId || sectionId,
        items: group.items.map((item) => ({
          product_id: item.productId,
          variant_id: item.variantId || null,
          quoted_unit_price: item.unitPrice,
          quantity: item.quantity,
        })).sort((a, b) => (a.product_id + a.variant_id).localeCompare(b.product_id + b.variant_id)),
      })).sort((a, b) => String(a.section_id).localeCompare(String(b.section_id)));

      const fingerprint = JSON.stringify([orderSections.map(({ section_id, items }) => ({ section_id, items })), storeId, paymentMethod,
        selectedAddress.id, selectedAddress.updated_at]);
      const attemptKey = `checkout-attempt.${profile.id}`;
      const saved = JSON.parse(await SecureStoreAdapter.getItem(attemptKey) || 'null');
      const requestId = saved?.fingerprint === fingerprint
        ? saved.requestId
        : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
      await SecureStoreAdapter.setItem(attemptKey, JSON.stringify({ fingerprint, requestId }));

      const { data: placed, error } = await supabase.rpc('place_market_checkout', {
        p_request_id: requestId,
        p_sections: orderSections,
        p_store_id: storeId || null,
        p_payment_method: paymentMethod,
        p_delivery_address: selectedAddress.address_text,
        p_delivery_lat: selectedAddress.lat,
        p_delivery_lng: selectedAddress.lng,
      });
      if (error) throw error;
      const first = placed?.[0];
      if (!first) throw new Error(translate("The order could not be loaded. Please retry."));
      // Retain the retry key only while the server response is unknown. The
      // checkout RPC can resume an existing pending Razorpay order on its own.
      await SecureStoreAdapter.removeItem(attemptKey).catch(() => {});
      if (first.status === 'cancelled') {
        showAlert(translate("Checkout Expired"), translate("Place the order again to continue."));
        return;
      }

      if (paymentMethod === 'razorpay' && first.status === 'pending') {
        navigation.replace('Payment', { orderId: first.order_id, amount: Number(first.amount) });
        return;
      }

      await dispatch(fetchCart(profile.id));
      navigation.replace('OrderConfirmation', { orderId: first.order_id, orderIds: placed.map((order) => order.order_id) });
    } catch (err) {
      if (selectedAddress) checkZone(selectedAddress.lat, selectedAddress.lng);
      retry(n => n + 1);
      showAlert(translate("Checkout Could Not Finish"), err.message || String(err));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const placeOrderPanel = (
      <View style={[styles.footer, isDesktop ? styles.footerDesktop : { paddingBottom: SPACING.md + insets.bottom }]}>
        {minimumPending ? <ActivityIndicator /> : minimum == null && <TouchableOpacity onPress={() => retry(n => n+1)}>
          <Text accessibilityRole="alert">{translate('Minimum order amount unavailable. Refresh checkout.')} {translate('Retry')}</Text>
        </TouchableOpacity>}
        {belowMinimum && <Text accessibilityRole="alert" style={{ color: COLORS.danger, marginBottom: 8 }}>{translate("Minimum item subtotal is ₹")}{minimum.toLocaleString('en-IN')}{translate(". Delivery and fees are excluded.")} </Text>}
        <View style={styles.footerContent}>
          <View style={styles.footerTotalCol}>
            <Text style={styles.footerTotalLabel}>{translate("Total Amount")}</Text>
            <Text style={styles.footerTotalPrice}>{feeStatus || `₹${grandTotal.toLocaleString('en-IN')}`}</Text>
          </View>
          <Animated.View style={[animatedBtnStyle, { flex: 1.2 }]}>
            <Pressable
              style={[styles.placeBtn, { backgroundColor: activeColor }, !canCheckout && styles.disabled]}
              onPress={handlePlaceOrder}
              disabled={!canCheckout}
              onPressIn={() => (btnScale.value = withSpring(0.96))}
              onPressOut={() => (btnScale.value = withSpring(1))}
            >
              {submitting ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <>
                  <Shield size={20} color={COLORS.white} />
                  <Text style={styles.placeBtnText}>{translate("Place Order")}</Text>
                </>
              )}
            </Pressable>
          </Animated.View>
        </View>
      </View>
  );

  return (
    <RequireLogin>
      <View style={styles.container}>
      <ScrollView contentContainerStyle={[styles.scroll, isDesktop && styles.scrollDesktop]} showsVerticalScrollIndicator={false}>
        {isDesktop && <Text style={styles.deskTitle}>{translate("Checkout")}</Text>}
        <View style={isDesktop ? styles.deskRow : undefined}>
        <View style={isDesktop ? styles.deskLeft : undefined}>
        {/* Path & Group badge */}
        <View style={styles.pathInfo}>
          <View style={styles.pathRow}>
            <Layers size={15} color={activeColor} />
            <Text style={[styles.pathLabel, { color: activeColor, fontWeight: 'bold' }]}>
              {cartGroupName ? translate("{0} Checkout", [cartGroupName]) : translate("Checkout")}
            </Text>
            <Text style={{ color: COLORS.textMuted }}>•</Text>
            {storeId ? <MapPin size={14} color={COLORS.textSecondary} /> : <Package size={14} color={COLORS.textSecondary} />}
            <Text style={styles.pathLabel}>
              {storeId ? (storeName || translate("Store Order")) : translate("Owner Stock")}
            </Text>
          </View>
        </View>

        {/* Address Selection (Bento Style) */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{translate("Delivery Details")}</Text>
          {addressResult?.error && (
            <TouchableOpacity accessibilityRole="button" onPress={fetchAddresses}>
              <Text accessibilityRole="alert" style={styles.zoneErrorText}>{translate("Could not load addresses. Tap to retry.")}</Text>
            </TouchableOpacity>
          )}
          {addressLoading && addresses.length === 0 ? (
            <SkeletonRegion label={translate("Loading delivery addresses")}>
              <View style={styles.addressCard}>
                <SkeletonBlock style={styles.mapHeader} radius={0} />
                <View style={styles.addressContent}>
                  <SkeletonLine width="28%" style={{ marginBottom: 4 }} />
                  <SkeletonLine width="73%" />
                  <SkeletonLine width="45%" style={{ marginBottom: 8 }} />
                  <SkeletonLine width="62%" lineHeight={16} height={8} />
                </View>
              </View>
            </SkeletonRegion>
          ) : addressResult?.error && addresses.length === 0 ? null : addresses.length === 0 ? (
            <TouchableOpacity
              style={styles.addAddressBtn}
              onPress={() => navigation.navigate('AddAddress')}
            >
              <Text style={[styles.addAddressText, { color: activeColor }]}>{translate("+ Add an Address")}</Text>
            </TouchableOpacity>
          ) : (
            <>
              {addresses.map((addr) => (
                <TouchableOpacity
                  key={addr.id}
                  style={[
                    styles.addressCard, 
                    selectedAddress?.id === addr.id && { borderColor: activeColor, backgroundColor: activeColor + '08' }
                  ]}
                  onPress={() => handleAddressSelect(addr)}
                >
                  {/* Map Header Area */}
                  <View style={styles.mapHeader}>
                    {addr.lat != null && addr.lng != null ? (
                      <MapView
                        style={styles.mapImage}
                        initialRegion={{
                          latitude: addr.lat,
                          longitude: addr.lng,
                          latitudeDelta: 0.05,
                          longitudeDelta: 0.05,
                        }}
                        scrollEnabled={false}
                        zoomEnabled={false}
                        pitchEnabled={false}
                        rotateEnabled={false}
                      >
                        <Marker coordinate={{ latitude: addr.lat, longitude: addr.lng }} />
                      </MapView>
                    ) : (
                      <Image 
                        source={require('../../../assets/address-placeholder.png')}
                        style={styles.mapImage}
                      />
                    )}
                    <View style={styles.mapOverlay} />
                    <View style={[styles.mapPinBox, { backgroundColor: activeColor }]}>
                      <Home size={14} color={COLORS.white} />
                    </View>
                  </View>
                  
                  <View style={styles.addressContent}>
                    <View style={styles.addressHeaderRow}>
                      <Text style={styles.addressLabel}>{translate(addr.label?.toUpperCase())}</Text>
                      {selectedAddress?.id !== addr.id && (
                        <Text style={[styles.selectText, { color: activeColor }]}>{translate("Select")}</Text>
                      )}
                    </View>
                    <Text style={styles.addressText} numberOfLines={2}>{addr.address_text}</Text>
                    <Text style={styles.deliveryTimeText}>
                      {zoneResult?.in_range
                        ? translate("Delivery Zone: {0}", [zoneResult.zone_name])
                        : translate("Delivery time calculated at checkout")}
                    </Text>
                  </View>

                  {selectedAddress?.id === addr.id && (
                    <View style={[styles.addressCheckIcon, { backgroundColor: activeColor }]}>
                      <Check size={14} color={COLORS.white} />
                    </View>
                  )}
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                style={[styles.addAddressBtn, { marginTop: 8 }]}
                onPress={() => navigation.navigate('AddAddress')}
              >
                <Text style={[styles.addAddressText, { color: activeColor }]}>{translate("+ Add New Address")}</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Delivery zone check result — rule 4.3 */}
        {zoneError && <Text accessibilityRole="alert" style={{ color: COLORS.danger }}>{translate('Could not check delivery fees. Please retry.')}</Text>}
        {zoneResult?.in_range && !pricingAvailable && (
          <Text accessibilityRole="alert" style={styles.zoneErrorText}>{translate("Delivery pricing is unavailable for this address. Select another address or contact support.")}</Text>
        )}
        {selectedAddress && (selectedAddress.lat == null || selectedAddress.lng == null) && !zoneResult && (
          <View style={styles.zoneError}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
              <XCircle size={18} color={COLORS.danger} style={{ marginRight: 6 }} />
              <Text style={styles.zoneErrorTitle}>{translate("Location Required")}</Text>
            </View>
            <Text style={styles.zoneErrorText}>{translate("Your selected address has no map location. Please edit the address and set your location to check delivery availability.")} </Text>
          </View>
        )}
        {zoneResult && !zoneResult.in_range && (
          <View style={styles.zoneError}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
              <XCircle size={18} color={COLORS.danger} style={{ marginRight: 6 }} />
              <Text style={styles.zoneErrorTitle}>{translate("Delivery Not Available")}</Text>
            </View>
            <Text style={styles.zoneErrorText}>{translate("Your selected address is outside our delivery zones. Please choose a different address or contact support.")} </Text>
          </View>
        )}
        {pricingAvailable && (
          <View style={styles.zoneOk}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <CheckCircle size={16} color={COLORS.success} style={{ marginRight: 6 }} />
              <Text style={styles.zoneOkText}>{translate("Delivery available —")} {zoneResult.zone_name}</Text>
            </View>
          </View>
        )}

        {/* Payment Method (Bento Style) */}
        <View style={styles.section}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.md }}>
            <Text style={{ ...FONTS.h3, fontSize: 18 }}>{translate("Payment Method")}</Text>
            {!checkingVerification && (
              liveIsVerified ? (
                <View style={[styles.verifiedBadge, { backgroundColor: activeColor + '20', paddingHorizontal: 8, paddingVertical: 4 }]}>
                  <ShieldCheck size={12} color={activeColor} />
                  <Text style={[styles.verifiedBadgeText, { color: activeColor }]}>{translate("VERIFIED CUSTOMER")}</Text>
                </View>
              ) : (
                <View style={[styles.verifiedBadge, { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderLight, paddingHorizontal: 8, paddingVertical: 4 }]}>
                  <Text style={[styles.verifiedBadgeText, { color: COLORS.textMuted }]}>{translate("NOT VERIFIED")}</Text>
                </View>
              )
            )}
          </View>

          {/* Razorpay — always available */}
          <TouchableOpacity
            style={[
              styles.paymentCard, 
              paymentMethod === 'razorpay' && { borderColor: activeColor, backgroundColor: activeColor + '08' }
            ]}
            onPress={() => setPaymentMethod('razorpay')}
          >
            <View style={styles.paymentIconBox}>
              <CreditCard size={20} color={activeColor} />
            </View>
            
            <View style={styles.paymentCardContent}>
              <Text style={styles.paymentCardTitle}>{translate("Pay Online (Razorpay)")}</Text>
              <Text style={styles.paymentCardDesc}>{translate("Credit/Debit Cards, UPI, Wallets")}</Text>
              
              <View style={styles.trustBadgesRow}>
                <View style={styles.trustBadgeSm}><Text style={styles.trustBadgeText}>VISA</Text></View>
                <View style={styles.trustBadgeSm}><Text style={styles.trustBadgeText}>MC</Text></View>
                <View style={styles.trustBadgeSm}><Text style={styles.trustBadgeText}>UPI</Text></View>
              </View>
            </View>

            <View style={[
              styles.paymentCheckCircle, 
              paymentMethod === 'razorpay' ? { backgroundColor: activeColor, opacity: 1 } : { opacity: 0 }
            ]}>
              <Check size={14} color={COLORS.white} />
            </View>
          </TouchableOpacity>

          {/* COD — ONLY for verified customers (rule 4.2) */}
          {/* Non-verified: COD is not rendered at all, not just disabled */}
          {checkingVerification ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: SPACING.sm, padding: SPACING.sm }}>
              <ActivityIndicator color={activeColor} size="small" style={{ marginRight: 8 }} />
              <Text style={{ ...FONTS.medium, fontSize: 13, color: COLORS.textSecondary }}>{translate("Checking eligibility...")}</Text>
            </View>
          ) : (
            <>
              {liveIsVerified && (
            <TouchableOpacity
              style={[
                styles.paymentCard, 
                paymentMethod === 'cod' && { borderColor: activeColor, backgroundColor: activeColor + '08' }
              ]}
              onPress={() => setPaymentMethod('cod')}
            >
              <View style={styles.paymentIconBox}>
                <Banknote size={20} color={COLORS.textSecondary} />
              </View>
              
              <View style={styles.paymentCardContent}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.paymentCardTitle}>{translate("Cash on Delivery")}</Text>
                  <View style={[styles.verifiedBadge, { backgroundColor: activeColor + '20' }]}>
                    <ShieldCheck size={10} color={activeColor} />
                    <Text style={[styles.verifiedBadgeText, { color: activeColor }]}>{translate("VERIFIED")}</Text>
                  </View>
                </View>
                <Text style={styles.paymentCardDesc}>{translate("Pay with cash when your order arrives. Please keep exact change ready.")}</Text>
              </View>

              <View style={[
                styles.paymentCheckCircle, 
                paymentMethod === 'cod' ? { backgroundColor: activeColor, opacity: 1 } : { opacity: 0 }
              ]}>
                <Check size={14} color={COLORS.white} />
              </View>
            </TouchableOpacity>
          )}

          {!liveIsVerified && (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: SPACING.sm }}>
              <Lightbulb size={14} color={COLORS.textMuted} style={{ marginRight: 6 }} />
              <Text style={styles.codNote}>{translate("Complete your first order to unlock Cash on Delivery")} </Text>
            </View>
          )}
          </>
          )}
        </View>

        </View>
        <View style={isDesktop ? styles.deskRight : undefined}>
        {/* Order Summary (Bento Style with Section Breakdown) */}
        <View style={[styles.section, isDesktop && styles.summaryDesktop]}>
          <View style={styles.summaryHeaderRow}>
            <Text style={styles.sectionTitle}>{translate("Order Summary")}</Text>
            <Text style={styles.summaryItemsText}>{items.length} {items.length === 1 ? translate("Item") : translate("Items")}</Text>
          </View>

          {itemsBySection.length > 1 && (
            <View style={styles.multiSecNoticeBox}>
              <Layers size={14} color={activeColor} />
              <Text style={styles.multiSecNoticeText}>
                {paymentMethod === 'cod'
                  ? translate("Items will be split into {0} section orders.", [itemsBySection.length])
                  : translate("Online payments are processed per section order below:")}
              </Text>
            </View>
          )}

          {itemsBySection.length > 1 && paymentMethod === 'razorpay' && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.secTabsRow}>
              {itemsBySection.map((secGroup, sIdx) => {
                const isSelected = selectedSectionIdx === sIdx;
                return (
                  <TouchableOpacity
                    key={secGroup.sectionId || sIdx}
                    style={[
                      styles.secTabChip,
                      isSelected && { backgroundColor: activeColor, borderColor: activeColor },
                    ]}
                    onPress={() => setSelectedSectionIdx(sIdx)}
                  >
                    <Text style={[styles.secTabChipText, isSelected && { color: COLORS.white, fontWeight: 'bold' }]}>
                      {secGroup.section?.name || translate("Section")} (₹{secGroup.subtotal.toLocaleString('en-IN')})
                    </Text>
                  </TouchableOpacity>
                );
              })}
      </ScrollView>
          )}
          
          <View style={styles.summaryCard}>
            {orderGroups.map((secGroup, gIdx) => (
              <View key={secGroup.sectionId || gIdx} style={gIdx > 0 && styles.sectionGroupDivider}>
                {itemsBySection.length > 1 && (
                  <View style={styles.secGroupHeader}>
                    <Text style={[styles.secGroupTitle, { color: secGroup.section?.theme_color || activeColor }]}>
                      {secGroup.section?.name || translate("Category")}
                    </Text>
                    <Text style={styles.secGroupSubtotal}>₹{secGroup.subtotal.toLocaleString('en-IN')}</Text>
                  </View>
                )}
                <View style={styles.summaryItemsList}>
                  {secGroup.items.map((item, idx) => (
                    <View key={item.id || idx} style={styles.summaryItemRow}>
                      <Text style={styles.summaryItemName} numberOfLines={1}>
                        {item.productName} {item.quantity > 1 ? `× ${item.quantity}` : ''}
                      </Text>
                      <Text style={styles.summaryItemPrice}>₹{(item.unitPrice * item.quantity).toLocaleString('en-IN')}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ))}
            
            <View style={styles.summaryTotalsArea}>
              <View style={styles.summaryTotalRow}>
                <Text style={styles.summaryTotalLabel}>{translate("Subtotal")}</Text>
                <Text style={styles.summaryTotalLabel}>₹{subtotal.toLocaleString('en-IN')}</Text>
              </View>
              <View style={styles.summaryTotalRow}>
                <Text style={styles.summaryTotalLabel}>{translate("Delivery Fee")}</Text>
                {checking ? (
                  <SkeletonRegion label={translate("Checking delivery fee")}><SkeletonLine width={50} /></SkeletonRegion>
                ) : <Text style={styles.summaryTotalLabel}>
                  {feeStatus || `₹${deliveryCharge.toLocaleString('en-IN')}`}
                </Text>}
              </View>
              <View style={styles.summaryTotalRow}>
                <Text style={styles.summaryTotalLabel}>
                  {pricingAvailable
                    ? translate("Platform Fee ({0}%)", [platformFeePercent])
                    : translate("Platform Fee")}
                </Text>
                {checking ? (
                  <SkeletonRegion label={translate("Checking platform fee")}><SkeletonLine width={50} /></SkeletonRegion>
                ) : <Text style={styles.summaryTotalLabel}>
                  {feeStatus || `₹${platformFee.toLocaleString('en-IN')}`}
                </Text>}
              </View>
            </View>
          </View>
        </View>
        {isDesktop && placeOrderPanel}
        </View>
        </View>
      </ScrollView>

      {!isDesktop && placeOrderPanel}
    </View>
    </RequireLogin>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.md },
  scrollDesktop: { paddingHorizontal: 48, paddingTop: 32, paddingBottom: 48, width: '100%', maxWidth: 1440, alignSelf: 'center' },
  deskTitle: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 34, lineHeight: 42, letterSpacing: -0.6, marginBottom: 24 },
  deskRow: { flexDirection: 'row', gap: 32, alignItems: 'flex-start' },
  deskLeft: { flex: 1 },
  deskRight: { width: 460, flexShrink: 0, ...(Platform.OS === 'web' ? { position: 'sticky', top: 24 } : {}) },
  summaryDesktop: { backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 24, padding: 24, marginBottom: 0 },
  footerDesktop: { position: 'relative', backgroundColor: '#fff', borderWidth: 1, borderColor: COLORS.borderLight, borderTopWidth: 1, borderRadius: 24, padding: 20, marginTop: 16 },
  section: { marginBottom: SPACING.xxl },
  sectionTitle: { ...FONTS.h3, fontSize: 18, marginBottom: SPACING.md },
  
  pathInfo: {
    padding: SPACING.md,
    backgroundColor: COLORS.surfaceLight,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: SPACING.lg,
    borderRadius: RADIUS.xl,
  },
  pathRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pathLabel: {
    ...FONTS.medium,
    color: COLORS.textSecondary,
  },

  addAddressBtn: { padding: SPACING.lg, borderRadius: RADIUS.xl, borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.border, alignItems: 'center' },
  addAddressText: { ...FONTS.medium },
  
  addressCard: { 
    backgroundColor: COLORS.surfaceLight, 
    borderRadius: RADIUS.xl, 
    marginBottom: SPACING.md, 
    borderWidth: 2, 
    borderColor: COLORS.borderLight,
    overflow: 'hidden',
    position: 'relative'
  },
  mapHeader: {
    height: 96,
    width: '100%',
    backgroundColor: COLORS.surface,
    position: 'relative',
  },
  mapImage: {
    width: '100%',
    height: '100%',
    opacity: 0.6,
  },
  mapOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 60,
    // Note: React Native requires a library like expo-linear-gradient for true gradients. 
    // We'll use a semi-transparent view instead for simplicity without adding deps.
    backgroundColor: 'rgba(255,255,255,0.7)',
  },
  mapPinBox: {
    position: 'absolute',
    bottom: 8,
    left: 16,
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: COLORS.white,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
  },
  addressContent: {
    padding: SPACING.md,
  },
  addressHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  addressLabel: { ...FONTS.bold, fontSize: 14, textTransform: 'capitalize' },
  selectText: { ...FONTS.bold, fontSize: 12 },
  addressText: { ...FONTS.regular, color: COLORS.textSecondary, fontSize: 13, marginBottom: 8 },
  deliveryTimeText: { ...FONTS.medium, color: COLORS.textSecondary, fontSize: 12 },
  addressCheckIcon: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },

  zoneError: { padding: SPACING.lg, backgroundColor: 'rgba(239,68,68,0.1)', borderRadius: RADIUS.xl, marginBottom: SPACING.xxl },
  zoneErrorTitle: { ...FONTS.semibold, color: COLORS.danger },
  zoneErrorText: { ...FONTS.caption, color: COLORS.danger, lineHeight: 18 },
  zoneOk: { padding: SPACING.md, backgroundColor: 'rgba(34,197,94,0.1)', borderRadius: RADIUS.xl, marginBottom: SPACING.xxl },
  zoneOkText: { ...FONTS.medium, color: COLORS.success, fontSize: 13 },
  
  paymentCard: {
    flexDirection: 'row', 
    alignItems: 'flex-start', 
    padding: SPACING.md, 
    backgroundColor: COLORS.surfaceLight, 
    borderRadius: RADIUS.xl, 
    marginBottom: SPACING.md, 
    borderWidth: 2, 
    borderColor: COLORS.borderLight, 
    gap: SPACING.md 
  },
  paymentIconBox: {
    width: 48,
    height: 32,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginTop: 2,
  },
  paymentCardContent: {
    flex: 1,
  },
  paymentCardTitle: { ...FONTS.bold, fontSize: 14, marginBottom: 4 },
  paymentCardDesc: { ...FONTS.medium, fontSize: 12, color: COLORS.textSecondary, lineHeight: 18 },
  trustBadgesRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  trustBadgeSm: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: COLORS.surface,
    borderRadius: 4,
  },
  trustBadgeText: { ...FONTS.bold, fontSize: 8, color: COLORS.textSecondary },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  verifiedBadgeText: { ...FONTS.bold, fontSize: 9 },
  paymentCheckCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  codNote: { ...FONTS.medium, fontSize: 12, color: COLORS.textMuted },
  
  summaryHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  summaryItemsText: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  summaryCard: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  summaryItemsList: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    paddingBottom: SPACING.md,
    marginBottom: SPACING.md,
    gap: 8,
  },
  summaryItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  summaryItemName: {
    ...FONTS.medium,
    fontSize: 14,
    flex: 1,
    paddingRight: SPACING.md,
  },
  summaryItemPrice: {
    ...FONTS.bold,
    fontSize: 14,
  },
  summaryMoreText: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  summaryTotalsArea: {
    gap: 6,
  },
  summaryTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryTotalLabel: {
    ...FONTS.medium,
    fontSize: 13,
    color: COLORS.textSecondary,
  },

  footer: {
    padding: SPACING.md, 
    backgroundColor: 'rgba(255,255,255,0.95)', 
    borderTopWidth: 1, 
    borderTopColor: COLORS.borderLight,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 10,
  },
  footerContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.md,
  },
  footerTotalCol: {
    flex: 1,
  },
  footerTotalLabel: { ...FONTS.bold, fontSize: 12, color: COLORS.textSecondary },
  footerTotalPrice: { ...FONTS.bold, fontSize: 20 },
  placeBtn: { 
    paddingHorizontal: 6,
    paddingVertical: 14,
    borderRadius: 30, 
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  placeBtnText: { flexShrink: 1, textAlign: 'center', ...FONTS.bold, color: COLORS.white, fontSize: 16 },
  disabled: { opacity: 0.5 },
  multiSecNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  multiSecNoticeText: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.textSecondary,
    flex: 1,
  },
  secTabsRow: {
    gap: 8,
    paddingBottom: SPACING.sm,
  },
  secTabChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  secTabChipText: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  sectionGroupDivider: {
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    paddingTop: SPACING.sm,
    marginTop: SPACING.sm,
  },
  secGroupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 4,
    marginBottom: 4,
  },
  secGroupTitle: {
    ...FONTS.bold,
    fontSize: 13,
    textTransform: 'uppercase',
  },
  secGroupSubtotal: {
    ...FONTS.semibold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
});
