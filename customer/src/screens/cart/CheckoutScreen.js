import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Pressable, StyleSheet, ActivityIndicator, Image } from 'react-native';
import { showAlert } from '../../lib/alert';
import { useFocusEffect } from '@react-navigation/native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { selectCartItems, selectCartTotal, selectCartGroupName, clearCartWithSync, removeUnavailableItems, syncCartPrices } from '../../store/slices/cartSlice';
import { selectActiveColor, selectSections } from '../../store/slices/themeSlice';
import { useDeliveryZone } from '../../hooks/useDeliveryZone';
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
  const dispatch = useDispatch();
  const items = useSelector(selectCartItems);
  const subtotal = useSelector(selectCartTotal);
  const activeColor = useSelector(selectActiveColor);
  const sections = useSelector(selectSections);
  const cartGroupName = useSelector(selectCartGroupName);
  const { profile } = useSelector((state) => state.auth);
  const storeId = useSelector((state) => state.cart.storeId);
  const storeName = useSelector((state) => state.cart.storeName);
  const sectionId = useSelector((state) => state.cart.sectionId);
  const adminStoreId = useSelector((state) => state.storeContext.adminStoreId);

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

  const { checkZone, checking, result: zoneResult, resetZone } = useDeliveryZone();
  const [addresses, setAddresses] = useState([]);
  const [selectedAddress, setSelectedAddress] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('razorpay');
  const [submitting, setSubmitting] = useState(false);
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
            showAlert('Prices Updated', 'Some items in your cart had price changes.');
          }
        }).catch(console.error);
      }
    }, [profile?.id, items.length, dispatch])
  );

  useEffect(() => {
    async function loadSettings() {
      const { data: settings } = await supabase
        .from('app_settings')
        .select('key, value');
      const settingsMap = {};
      (settings || []).forEach((s) => { settingsMap[s.key] = s.value; });
      setAppSettings(settingsMap);
    }
    loadSettings();
  }, []);

  const hasPickedDefault = React.useRef(false);
  const selectedAddressRef = React.useRef(null);

  function handleAddressSelect(addr) {
    setSelectedAddress(addr);
    selectedAddressRef.current = addr;
    if (addr?.lat && addr?.lng) {
      checkZone(addr.lat, addr.lng);
    } else {
      resetZone();
    }
  }

  const fetchAddresses = useCallback(async () => {
    if (!profile?.id) return;
    const { data: addr } = await supabase
      .from('addresses')
      .select('*')
      .eq('user_id', profile.id)
      .order('is_default', { ascending: false });
    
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

  useFocusEffect(useCallback(() => { fetchAddresses(); }, [fetchAddresses]));

  // Computed totals from the RPC response — never local constants (rule 4.3)
  const deliveryCharge = zoneResult?.in_range ? parseFloat(zoneResult.delivery_charge || 0) : 0;
  const platformFeePercent = zoneResult?.in_range ? parseFloat(zoneResult.platform_fee_percent || 0) : 0;
  const platformFee = Math.round(subtotal * platformFeePercent / 100);
  const grandTotal = subtotal + deliveryCharge + platformFee;

  const canCheckout = zoneResult?.in_range && selectedAddress && !submitting;

  async function handlePlaceOrder() {
    if (!canCheckout) return;
    setSubmitting(true);

    try {
      // 0. Pre-validate items
      const result = await validateCartItems(items, storeId);
      if (!result.valid) {
        dispatch(removeUnavailableItems(result.unavailableIds));
        showAlert(
          'Items Removed',
          'Some items in your cart are no longer available or have no purchasable price:\n\n' +
          result.messages.join('\n')
        );
        navigation.goBack();
        return;
      }

      // 1. Prevent duplicate orders for Razorpay (Rule 1.3)
      let order = null;
      if (paymentMethod === 'razorpay') {
        const { data: existingOrder } = await supabase
          .from('orders')
          .select('id, created_at')
          .eq('customer_id', profile.id)
          .eq('section_id', sectionId)
          .eq('status', 'pending')
          .eq('payment_method', 'razorpay')
          .eq('store_id', storeId || adminStoreId)
          .gte('created_at', new Date(Date.now() - 10 * 60000).toISOString())
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (existingOrder) {
          // Verify the existing order still matches the current cart
          const { data: existingFull } = await supabase
            .from('orders').select('total, delivery_address, delivery_lat, delivery_lng, order_items(product_id, quantity, variant_id)')
            .eq('id', existingOrder.id).single();

          const itemsMatch = existingFull?.order_items?.length === items.length &&
            existingFull.order_items.every(oi =>
              items.some(ci =>
                ci.productId === oi.product_id &&
                ci.quantity === oi.quantity &&
                (ci.variantId || null) === (oi.variant_id || null)
              )
            );

          const addressMatch =
            existingFull?.delivery_address === selectedAddress.address_text &&
            existingFull?.delivery_lat === selectedAddress.lat &&
            existingFull?.delivery_lng === selectedAddress.lng;

          if (itemsMatch && addressMatch) {
            order = existingOrder;
          } else {
            // Cart changed — cancel stale order and create a new one
            await supabase.from('orders').update({ status: 'cancelled' }).eq('id', existingOrder.id);
          }
        }
      }

      if (!order) {
        if (itemsBySection.length > 1) {
          if (paymentMethod === 'cod') {
            // Place one individual order per section
            const placedOrderIds = [];
            for (let i = 0; i < itemsBySection.length; i++) {
              const secGroup = itemsBySection[i];
              const { data: newOrderId, error: orderErr } = await supabase.rpc('place_order', {
                p_section_id: secGroup.sectionId,
                p_store_id: storeId || null,
                p_items: secGroup.items.map((item) => ({
                  product_id: item.productId,
                  variant_id: item.variantId || null,
                  quantity: item.quantity,
                })),
                p_payment_method: 'cod',
                p_delivery_address: selectedAddress.address_text,
                p_delivery_lat: selectedAddress.lat,
                p_delivery_lng: selectedAddress.lng,
              });
              if (orderErr) throw orderErr;
              placedOrderIds.push(newOrderId);
            }
            dispatch(clearCartWithSync(profile.id));
            navigation.replace('OrderConfirmation', { orderId: placedOrderIds[0], orderIds: placedOrderIds });
            return;
          } else {
            // Razorpay with multiple sections: place order for selected section
            const targetSec = itemsBySection[selectedSectionIdx] || itemsBySection[0];
            const { data: newOrderId, error: orderErr } = await supabase.rpc('place_order', {
              p_section_id: targetSec.sectionId,
              p_store_id: storeId || null,
              p_items: targetSec.items.map((item) => ({
                product_id: item.productId,
                variant_id: item.variantId || null,
                quantity: item.quantity,
              })),
              p_payment_method: 'razorpay',
              p_delivery_address: selectedAddress.address_text,
              p_delivery_lat: selectedAddress.lat,
              p_delivery_lng: selectedAddress.lng,
            });
            if (orderErr) throw orderErr;
            const { data: fullOrder, error: fetchErr } = await supabase
              .from('orders').select('*').eq('id', newOrderId).single();
            if (fetchErr) throw fetchErr;
            const serverGrandTotal = Number(fullOrder.total) + Number(fullOrder.delivery_charge) + Number(fullOrder.platform_fee);
            navigation.replace('Payment', { orderId: fullOrder.id, amount: serverGrandTotal });
            return;
          }
        } else {
          // Single section checkout
          const targetSectionId = itemsBySection[0]?.sectionId || sectionId;
          const { data: newOrderId, error: orderErr } = await supabase.rpc('place_order', {
            p_section_id: targetSectionId,
            p_store_id: storeId || null,
            p_items: items.map((item) => ({
              product_id: item.productId,
              variant_id: item.variantId || null,
              quantity: item.quantity,
            })),
            p_payment_method: paymentMethod,
            p_delivery_address: selectedAddress.address_text,
            p_delivery_lat: selectedAddress.lat,
            p_delivery_lng: selectedAddress.lng,
          });
          if (orderErr) throw orderErr;

          // Re-fetch the authoritative row — server may have priced this differently
          const { data: fullOrder, error: fetchErr } = await supabase
            .from('orders').select('*').eq('id', newOrderId).single();
          if (fetchErr) throw fetchErr;
          order = fullOrder;
        }
      }

      if (paymentMethod === 'razorpay') {
        const serverGrandTotal = Number(order.total) + Number(order.delivery_charge) + Number(order.platform_fee);
        navigation.replace('Payment', { orderId: order.id, amount: serverGrandTotal });
      } else {
        // COD payment row is now created inside place_order
        dispatch(clearCartWithSync(profile.id));
        navigation.replace('OrderConfirmation', { orderId: order.id });
      }
    } catch (err) {
      if (err.message && err.message.includes('WORLD_CONFLICT:')) {
        const msg = err.message.replace('WORLD_CONFLICT:', '').trim();
        showAlert('Account Conflict', msg, [
          { text: 'Sign Out', onPress: () => supabase.auth.signOut(), style: 'destructive' },
          { text: 'Cancel', style: 'cancel' },
        ]);
      } else {
        showAlert('Error', err.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <RequireLogin>
      <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        
        {/* Path & Group badge */}
        <View style={styles.pathInfo}>
          <View style={styles.pathRow}>
            <Layers size={15} color={activeColor} />
            <Text style={[styles.pathLabel, { color: activeColor, fontWeight: 'bold' }]}>
              {cartGroupName ? `${cartGroupName} Checkout` : 'Checkout'}
            </Text>
            <Text style={{ color: COLORS.textMuted }}>•</Text>
            {storeId ? <MapPin size={14} color={COLORS.textSecondary} /> : <Package size={14} color={COLORS.textSecondary} />}
            <Text style={styles.pathLabel}>
              {storeId ? (storeName || 'Store Order') : 'Owner Stock'}
            </Text>
          </View>
        </View>

        {/* Address Selection (Bento Style) */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Delivery Details</Text>
          {addresses.length === 0 ? (
            <TouchableOpacity
              style={styles.addAddressBtn}
              onPress={() => navigation.navigate('AddAddress')}
            >
              <Text style={[styles.addAddressText, { color: activeColor }]}>+ Add an Address</Text>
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
                    {addr.lat && addr.lng ? (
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
                        source={{uri: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBmgbi0BR3DYeRsPZgJr5TsOvkNtqy1oUvByx50a0sjC5l3oQsI1asV1EuRlGQxklPpRlwUFFHMW9zCRnPHnncI1arTaZhnVrsu7qOKszOWHmBYhV9K-6AVerdZumpPRBXHwHMxBffpQWPyAC5O-miApAWxYsXVsm1aHOd121UTLuTcKgReOR35QyDfHtTeK9Wsx4eq4QsYGt-4VQiomwukboQJDyAUUoU9Gtyfer4s91XI1OZv8uFc'}}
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
                      <Text style={styles.addressLabel}>{addr.label}</Text>
                      {selectedAddress?.id !== addr.id && (
                        <Text style={[styles.selectText, { color: activeColor }]}>Select</Text>
                      )}
                    </View>
                    <Text style={styles.addressText} numberOfLines={2}>{addr.address_text}</Text>
                    <Text style={styles.deliveryTimeText}>
                      {zoneResult?.in_range
                        ? `Delivery Zone: ${zoneResult.zone_name}`
                        : 'Delivery time calculated at checkout'}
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
                <Text style={[styles.addAddressText, { color: activeColor }]}>+ Add New Address</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Delivery zone check result — rule 4.3 */}
        {checking && <ActivityIndicator color={activeColor} style={{ padding: SPACING.xl }} />}
        {selectedAddress && !selectedAddress.lat && !selectedAddress.lng && !zoneResult && (
          <View style={styles.zoneError}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
              <XCircle size={18} color={COLORS.danger} style={{ marginRight: 6 }} />
              <Text style={styles.zoneErrorTitle}>Location Required</Text>
            </View>
            <Text style={styles.zoneErrorText}>
              Your selected address has no map location. Please edit the address and set your location to check delivery availability.
            </Text>
          </View>
        )}
        {zoneResult && !zoneResult.in_range && (
          <View style={styles.zoneError}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
              <XCircle size={18} color={COLORS.danger} style={{ marginRight: 6 }} />
              <Text style={styles.zoneErrorTitle}>Delivery Not Available</Text>
            </View>
            <Text style={styles.zoneErrorText}>
              Your selected address is outside our delivery zones. Please choose a different address or contact support.
            </Text>
          </View>
        )}
        {zoneResult?.in_range && (
          <View style={styles.zoneOk}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <CheckCircle size={16} color={COLORS.success} style={{ marginRight: 6 }} />
              <Text style={styles.zoneOkText}>Delivery available — {zoneResult.zone_name}</Text>
            </View>
          </View>
        )}

        {/* Payment Method (Bento Style) */}
        <View style={styles.section}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.md }}>
            <Text style={{ ...FONTS.h3, fontSize: 18 }}>Payment Method</Text>
            {!checkingVerification && (
              liveIsVerified ? (
                <View style={[styles.verifiedBadge, { backgroundColor: activeColor + '20', paddingHorizontal: 8, paddingVertical: 4 }]}>
                  <ShieldCheck size={12} color={activeColor} />
                  <Text style={[styles.verifiedBadgeText, { color: activeColor }]}>VERIFIED CUSTOMER</Text>
                </View>
              ) : (
                <View style={[styles.verifiedBadge, { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.borderLight, paddingHorizontal: 8, paddingVertical: 4 }]}>
                  <Text style={[styles.verifiedBadgeText, { color: COLORS.textMuted }]}>NOT VERIFIED</Text>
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
              <Text style={styles.paymentCardTitle}>Pay Online (Razorpay)</Text>
              <Text style={styles.paymentCardDesc}>Credit/Debit Cards, UPI, Wallets</Text>
              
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
              <Text style={{ ...FONTS.medium, fontSize: 13, color: COLORS.textSecondary }}>Checking eligibility...</Text>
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
                  <Text style={styles.paymentCardTitle}>Cash on Delivery</Text>
                  <View style={[styles.verifiedBadge, { backgroundColor: activeColor + '20' }]}>
                    <ShieldCheck size={10} color={activeColor} />
                    <Text style={[styles.verifiedBadgeText, { color: activeColor }]}>VERIFIED</Text>
                  </View>
                </View>
                <Text style={styles.paymentCardDesc}>Pay with cash when your order arrives. Please keep exact change ready.</Text>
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
              <Text style={styles.codNote}>
                Complete your first order to unlock Cash on Delivery
              </Text>
            </View>
          )}
          </>
          )}
        </View>

        {/* Order Summary (Bento Style with Section Breakdown) */}
        <View style={styles.section}>
          <View style={styles.summaryHeaderRow}>
            <Text style={styles.sectionTitle}>Order Summary</Text>
            <Text style={styles.summaryItemsText}>{items.length} {items.length === 1 ? 'Item' : 'Items'}</Text>
          </View>

          {itemsBySection.length > 1 && (
            <View style={styles.multiSecNoticeBox}>
              <Layers size={14} color={activeColor} />
              <Text style={styles.multiSecNoticeText}>
                {paymentMethod === 'cod'
                  ? `Items will be split into ${itemsBySection.length} section orders.`
                  : `Online payments are processed per section order below:`}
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
                      {secGroup.section?.name || 'Section'} (₹{secGroup.subtotal.toLocaleString('en-IN')})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
          
          <View style={styles.summaryCard}>
            {itemsBySection.map((secGroup, gIdx) => (
              <View key={secGroup.sectionId || gIdx} style={gIdx > 0 && styles.sectionGroupDivider}>
                {itemsBySection.length > 1 && (
                  <View style={styles.secGroupHeader}>
                    <Text style={[styles.secGroupTitle, { color: secGroup.section?.theme_color || activeColor }]}>
                      {secGroup.section?.name || 'Category'}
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
                <Text style={styles.summaryTotalLabel}>Subtotal</Text>
                <Text style={styles.summaryTotalLabel}>₹{subtotal.toLocaleString('en-IN')}</Text>
              </View>
              <View style={styles.summaryTotalRow}>
                <Text style={styles.summaryTotalLabel}>Delivery Fee</Text>
                <Text style={styles.summaryTotalLabel}>
                  {!selectedAddress
                    ? 'Select address'
                    : checking
                    ? 'Checking...'
                    : !zoneResult?.in_range
                    ? 'Not deliverable'
                    : `₹${deliveryCharge.toLocaleString('en-IN')}`}
                </Text>
              </View>
              <View style={styles.summaryTotalRow}>
                <Text style={styles.summaryTotalLabel}>
                  {zoneResult?.in_range
                    ? `Platform Fee (${platformFeePercent}%)`
                    : 'Platform Fee'}
                </Text>
                <Text style={styles.summaryTotalLabel}>
                  {!selectedAddress
                    ? 'Select address'
                    : checking
                    ? 'Checking...'
                    : !zoneResult?.in_range
                    ? 'Not deliverable'
                    : `₹${platformFee.toLocaleString('en-IN')}`}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Place order CTA panel */}
      <View style={styles.footer}>
        <View style={styles.footerContent}>
          <View style={styles.footerTotalCol}>
            <Text style={styles.footerTotalLabel}>Total Amount</Text>
            <Text style={styles.footerTotalPrice}>₹{grandTotal.toLocaleString('en-IN')}</Text>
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
                  <Text style={styles.placeBtnText}>Place Order</Text>
                </>
              )}
            </Pressable>
          </Animated.View>
        </View>
      </View>
    </View>
    </RequireLogin>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.lg, paddingBottom: 100 },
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
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: SPACING.lg, 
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
    paddingVertical: 14, 
    borderRadius: 30, 
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  placeBtnText: { ...FONTS.bold, color: COLORS.white, fontSize: 16 },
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
