import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, BackHandler, ScrollView } from 'react-native';
import { useSelector } from 'react-redux';
import { CommonActions } from '@react-navigation/native';
import { selectActiveColor } from '../../store/slices/themeSlice';
import LottieView from 'lottie-react-native';
import OrderSummarySkeleton from '../../components/OrderSummarySkeleton';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';
import supabase from '../../lib/supabase';
import { MapPin, CreditCard, Banknote, Check } from 'lucide-react-native';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function OrderConfirmationScreen({ route, navigation }) {
  useCustomerLanguage();
  const { orderId: firstId, orderIds } = route.params || {};
  const [orderId, setOrderId] = useState(firstId);
  const activeColor = useSelector(selectActiveColor);
  const animation = useRef(null);
  const { isDesktop, isTablet } = useResponsiveLayout();
  const wide = isDesktop || isTablet;

  const [order, setOrder] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const resetToHome = useCallback(() => {
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: 'HomeTab', state: { routes: [{ name: 'Home' }] } }],
      })
    );
  }, [navigation]);

  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      resetToHome();
      return true;
    });

    if (animation.current) {
      animation.current.play();
    }

    let cancelled = false;
    async function loadOrder() {
      setLoading(true);
      const [orderRes, itemsRes] = await Promise.all([
        supabase.from('orders').select('*').eq('id', orderId).single(),
        supabase.from('order_items').select('*').eq('order_id', orderId),
      ]);
      if (cancelled) return;
      setOrder(orderRes.data || null);
      setItems(itemsRes.data || []);
      setLoading(false);
    }
    loadOrder();

    return () => {
      cancelled = true;
      backHandler.remove();
    };
  }, [navigation, orderId]);

  const grandTotal = order
    ? parseFloat(order.total) + parseFloat(order.delivery_charge || 0) + parseFloat(order.platform_fee || 0)
    : null;

  return (
    <View style={styles.container}>
      <View style={[styles.lottie, { pointerEvents: 'none' }]}>
      <LottieView
        ref={animation}
        source={require('../../../assets/lottie/confetti.json')}
        autoPlay
        loop={false}
        style={{ width: '100%', height: '100%' }}
      />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.scroll, wide && styles.scrollWide]} showsVerticalScrollIndicator={false}>
        <View style={styles.heroSection}>
          <View style={[styles.checkCircle, { backgroundColor: activeColor }]}><Check size={34} color="#fff" strokeWidth={3} /></View>
          <Text style={styles.title}>{translate("Order Placed!")}</Text>
          <Text style={styles.subtitle}>{translate("Your order has been placed successfully")}</Text>
          <View style={styles.orderIdBox}>
            <Text style={styles.orderIdLabel}>{translate("Order ID")}</Text>
            <Text style={styles.orderIdValue}>{orderId?.slice(0, 8).toUpperCase() || '—'}</Text>
          </View>
        </View>

        {orderIds?.length > 1 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{translate("Orders in This Checkout")}</Text>
            {orderIds.map((id) => (
              <TouchableOpacity key={id} onPress={() => setOrderId(id)} accessibilityRole="button"
                accessibilityState={{ selected: id === orderId }} style={[styles.card, { marginBottom: SPACING.sm }]}>
                <Text style={{ color: id === orderId ? activeColor : COLORS.textPrimary }}>{translate("Order #")}{id.slice(0, 8).toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {loading ? (
          <>
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{translate("Order Summary")}</Text>
              <View style={styles.card}>
                <SkeletonRegion label={translate("Loading order summary")}>
                  <OrderSummarySkeleton layout={styles} totalLabel="Total Paid" />
                </SkeletonRegion>
              </View>
            </View>
            <SkeletonRegion label={translate("Loading delivery and payment details")} style={styles.section}>
              <SkeletonRows count={2} renderRow={() => (
                <View style={styles.infoRow}>
                  <SkeletonBlock style={styles.infoIconBox} />
                  <View style={{ flex: 1 }}>
                    <SkeletonLine width="40%" height={8} lineHeight={16} />
                    <SkeletonLine width="69%" />
                  </View>
                </View>
              )} />
            </SkeletonRegion>
          </>
        ) : order ? (
          <>
            {/* Items */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{translate("Order Summary")}</Text>
              <View style={styles.card}>
                <View style={styles.itemsList}>
                  {items.map((item) => (
                    <View key={item.id} style={styles.itemRow}>
                      <View style={{ flex: 1, paddingRight: SPACING.md }}>
                        <Text style={styles.itemName} numberOfLines={1}>{item.product_name}</Text>
                        <Text style={styles.itemMeta}>{translate("Qty")} {item.quantity}{item.variant_label ? ` · ${item.variant_label}` : ''}
                        </Text>
                      </View>
                      <Text style={styles.itemPrice}>₹{parseFloat(item.total_price).toLocaleString('en-IN')}</Text>
                    </View>
                  ))}
                </View>

                <View style={styles.totalsArea}>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>{translate("Subtotal")}</Text>
                    <Text style={styles.totalValue}>₹{parseFloat(order.total).toLocaleString('en-IN')}</Text>
                  </View>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>{translate("Delivery Fee")}</Text>
                    <Text style={styles.totalValue}>₹{parseFloat(order.delivery_charge || 0).toLocaleString('en-IN')}</Text>
                  </View>
                  {parseFloat(order.platform_fee || 0) > 0 && (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>{translate("Platform Fee")}</Text>
                      <Text style={styles.totalValue}>₹{parseFloat(order.platform_fee).toLocaleString('en-IN')}</Text>
                    </View>
                  )}
                  <View style={styles.divider} />
                  <View style={styles.totalRow}>
                    <Text style={styles.grandLabel}>{translate("Total Paid")}</Text>
                    <Text style={[styles.grandValue, { color: activeColor }]}>₹{grandTotal.toLocaleString('en-IN')}</Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Delivery + payment method */}
            <View style={styles.section}>
              <View style={styles.infoRow}>
                <View style={styles.infoIconBox}>
                  <MapPin size={16} color={activeColor} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.infoLabel}>{translate("Delivering to")}</Text>
                  <Text style={styles.infoValue} numberOfLines={2}>{order.delivery_address}</Text>
                </View>
              </View>
              <View style={styles.infoRow}>
                <View style={styles.infoIconBox}>
                  {order.payment_method === 'razorpay'
                    ? <CreditCard size={16} color={activeColor} />
                    : <Banknote size={16} color={activeColor} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.infoLabel}>{translate("Payment Method")}</Text>
                  <Text style={styles.infoValue}>
                    {order.payment_method === 'razorpay' ? translate("Paid Online (Razorpay)") : translate("Cash on Delivery")}
                  </Text>
                </View>
              </View>
            </View>
          </>
        ) : (
          <Text style={styles.errorText}>{translate("Couldn't load order details right now.")}</Text>
        )}
      </ScrollView>

      <View style={[styles.footer, wide && styles.footerWide]}>
        <TouchableOpacity
          style={[styles.trackBtn, wide && styles.btnWide, { backgroundColor: activeColor }]}
          onPress={() => navigation.navigate('OrdersTab', { screen: 'OrderTracking', params: { orderId } })}
          activeOpacity={0.7}
        >
          <Text style={styles.trackText}>{translate("Track Order")}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.homeBtn, wide && styles.btnWide]}
          onPress={resetToHome}
          activeOpacity={0.7}
        >
          <Text style={[styles.homeText, { color: activeColor }]}>{translate("Back to Home")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  lottie: { width: 300, height: 300, position: 'absolute', top: 50, alignSelf: 'center' },

  scroll: { padding: SPACING.lg, paddingTop: 120, paddingBottom: 140 },

  scrollWide: { paddingTop: 72, width: '100%', maxWidth: 720, alignSelf: 'center' },
  footerWide: { alignItems: 'center' },
  btnWide: { maxWidth: 720 },
  checkCircle: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: SPACING.lg },
  heroSection: { alignItems: 'center', marginBottom: SPACING.xl },
  title: { ...FONTS.h1, fontSize: 28, textAlign: 'center' },
  subtitle: { ...FONTS.caption, fontSize: 14, marginTop: SPACING.sm, textAlign: 'center' },
  orderIdBox: { marginTop: SPACING.xl, padding: SPACING.lg, backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.lg, alignItems: 'center', minWidth: 200 },
  orderIdLabel: { ...FONTS.caption },
  orderIdValue: { ...FONTS.bold, fontSize: 20, marginTop: 4, letterSpacing: 2 },

  section: { marginBottom: SPACING.lg },
  sectionTitle: { ...FONTS.h3, fontSize: 16, marginBottom: SPACING.md },

  card: {
    backgroundColor: '#F4FAF6',
    borderRadius: 24,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  itemsList: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    paddingBottom: SPACING.md,
    marginBottom: SPACING.md,
    gap: SPACING.sm,
  },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  itemName: { ...FONTS.medium, fontSize: 14 },
  itemMeta: { ...FONTS.caption, marginTop: 2 },
  itemPrice: { ...FONTS.bold, fontSize: 14 },

  totalsArea: { gap: 6 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { ...FONTS.medium, fontSize: 13, color: COLORS.textSecondary },
  totalValue: { ...FONTS.medium, fontSize: 13 },
  divider: { height: 1, backgroundColor: COLORS.borderLight, marginVertical: SPACING.sm },
  grandLabel: { ...FONTS.bold, fontSize: 15 },
  grandValue: { ...FONTS.bold, fontSize: 18 },

  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
    padding: SPACING.md,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: SPACING.sm,
  },
  infoIconBox: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  infoLabel: { ...FONTS.caption, marginBottom: 2 },
  infoValue: { ...FONTS.medium, fontSize: 13 },

  errorText: { ...FONTS.caption, textAlign: 'center', marginTop: SPACING.xl },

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
  trackBtn: { paddingHorizontal: SPACING.xxxl, paddingVertical: 14, borderRadius: 16, height: 54, justifyContent: 'center', width: '100%', alignItems: 'center' },
  trackText: { ...FONTS.semibold, color: COLORS.white, fontSize: 15 },
  homeBtn: { marginTop: SPACING.md, padding: SPACING.sm, alignItems: 'center' },
  homeText: { ...FONTS.medium },
});
