import { translate, useLanguage as useCustomerLanguage } from '../../lib/language';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { quote } from '../../lib/quote';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React from 'react';
import { View, Text, FlatList, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { SkeletonBlock, SkeletonLine, SkeletonRegion, SkeletonRows } from '../../components/Skeleton';

import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { useFocusEffect } from '@react-navigation/native';
import { useSelector, useDispatch } from 'react-redux';
import { selectCartItems, selectCartTotal, selectCartGroupName, adjustQuantityWithSync, removeFromCartWithSync, clearCartWithSync, removeUnavailableItems, syncCartPrices, fetchCart } from '../../store/slices/cartSlice';
import { selectActiveColor, selectSections } from '../../store/slices/themeSlice';
import FirstProductPhoto from '../../components/ProductPhoto';
import { MapPin, Package, ShoppingCart, Layers } from 'lucide-react-native';
import { getSectionIcon } from '../../lib/sectionIcons';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import supabase from '../../lib/supabase';
import { validateCartItems } from '../../lib/cartValidation';
import { showAlert } from '../../lib/alert';
import useRequireAuth from '../../hooks/useRequireAuth';
import { useDeliveryZone } from '../../hooks/useDeliveryZone';

export default function CartScreen({ navigation }) {
  useCustomerLanguage();
  const insets = useSafeAreaInsets();
  const dispatch = useDispatch();
  const items = useSelector(selectCartItems);
  const total = useSelector(selectCartTotal);
  const activeColor = useSelector(selectActiveColor);
  const cartGroupName = useSelector(selectCartGroupName);
  const sections = useSelector(selectSections);
  const storeId = useSelector((state) => state.cart.storeId);
  const storeName = useSelector((state) => state.cart.storeName);
  const { profile, user } = useSelector((state) => state.auth);
  const cartError = useSelector((state) => state.cart.error);
  const cartLoading = useSelector((state) => state.cart.loading);
  const requireAuth = useRequireAuth();
  const [validating, setValidating] = React.useState(false);
  const { isDesktop } = useResponsiveLayout();

  const distinctSectionIds = React.useMemo(() => [...new Set(items.map((i) => i.sectionId))], [items]);
  const hasMultipleSections = distinctSectionIds.length > 1;

  const { checkZone, checking: checkingZone, result: zoneResult, error: zoneError, resetZone } = useDeliveryZone();
  const [defaultAddress, setDefaultAddress] = React.useState(null);
  const [addressError, setAddressError] = React.useState(false);
  const [feeAttempt, retryFees] = React.useState(0);
  const [loadingAddress, setLoadingAddress] = React.useState(false);

  useFocusEffect(
    React.useCallback(() => {
      let isMounted = true;
      async function loadDefaultAddress() {
        if (!profile?.id) {
          setDefaultAddress(null);
          resetZone();
          return;
        }
        setLoadingAddress(true);
        setAddressError(false);
        try {
          const { data, error } = await withTimeout(supabase
            .from('addresses')
            .select('*')
            .eq('user_id', profile.id)
            .order('is_default', { ascending: false })
            .limit(1));

          if (error) throw error;
          const addr = data?.[0] || null;
          if (isMounted) {
            setDefaultAddress(addr);
            if (addr?.lat != null && addr?.lng != null) {
              checkZone(addr.lat, addr.lng);
            } else {
              resetZone();
            }
          }
        } catch (err) {
          console.error('Failed to load default address in cart:', err);
          if (isMounted) {
            setAddressError(true);
            setDefaultAddress(null);
            resetZone();
          }
        } finally {
          if (isMounted) {
            setLoadingAddress(false);
          }
        }
      }

      loadDefaultAddress();

      return () => {
        isMounted = false;
      };
    }, [profile?.id, storeId, checkZone, resetZone, feeAttempt])
  );

  useFocusEffect(
    React.useCallback(() => {
      if (profile?.id && items.length > 0) {
        dispatch(syncCartPrices(profile.id)).unwrap().then(res => {
          if (res?.changes) {
            showAlert(translate("Prices Updated"), translate("Some items in your cart had price changes."));
          }
        }).catch(console.error);
      }
    }, [dispatch, profile?.id, items.length])
  );

  const hasDefaultCoords = Boolean(profile?.id && defaultAddress?.lat != null && defaultAddress?.lng != null);
  const isCheckingFees = Boolean(profile?.id && (loadingAddress || checkingZone));
  const { priced, deliveryCharge, platformFeePercent, platformFee, grandTotal } = quote(
    distinctSectionIds.map(id => ({ items: items.filter(item => item.sectionId === id) })), zoneResult);

  const [issues, setIssues] = React.useState([]);
  const [stockError, setStockError] = React.useState(false);
  useFocusEffect(React.useCallback(() => {
    let active = true;
    setStockError(false);
    validateCartItems(items, storeId).then(result => {
      if (active) setIssues(result.unavailableIds);
    }).catch(() => { if (active) setStockError(true); });
    return () => { active = false; };
  }, [items, storeId]));

  const retryCart = () => { if (user?.id) dispatch(fetchCart(user.id)); };
  const loadError = cartError && (
    <View style={{ padding: SPACING.md, alignItems: 'center' }}>
      <Text accessibilityRole="alert">{cartError}</Text>
      <TouchableOpacity accessibilityRole="button" onPress={retryCart} style={{ padding: SPACING.sm }}>
        <Text style={{ color: activeColor }}>{translate("Retry cart")}</Text>
      </TouchableOpacity>
    </View>
  );

  if (items.length === 0 && (cartError || cartLoading)) {
    return cartLoading ? <CartSkeleton isDesktop={isDesktop} /> : <View style={styles.emptyContainer}>{loadError}</View>;
  }

  if (items.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <ShoppingCart size={60} color={COLORS.textSecondary} />
        <Text style={styles.emptyTitle}>{translate("Your cart is empty")}</Text>
        <Text style={styles.emptySubtitle}>{translate("Add some products to get started")}</Text>
        <TouchableOpacity
          style={[styles.shopButton, { backgroundColor: activeColor }]}
          onPress={() => navigation.navigate('HomeTab')}
        >
          <Text style={styles.shopButtonText}>{translate("Start Shopping")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  function renderItem({ item, index }) {
    const itemSec = sections.find((s) => s.id === item.sectionId);
    const prevItem = index > 0 ? items[index - 1] : null;
    const isFirstInSection = index === 0 || prevItem?.sectionId !== item.sectionId;

    const handleProductPress = () => {
      navigation.navigate('HomeTab', {
        screen: 'ProductDetail',
        params: { id: item.productId, storeId: item.storeId || undefined },
      });
    };

    return (
      <View>
        {isFirstInSection && hasMultipleSections && (
          <View style={styles.sectionHeaderRow}>
            {itemSec && getSectionIcon(itemSec.icon, { size: 14, color: itemSec.theme_color || activeColor })}
            <Text style={[styles.sectionHeaderText, { color: itemSec?.theme_color || activeColor }]}>
              {itemSec?.name || translate("Category")}
            </Text>
          </View>
        )}
        <View style={styles.item}>
          <TouchableOpacity onPress={handleProductPress} style={{ flexDirection: 'row', flex: 1, alignItems: 'center', gap: SPACING.md }}>
            <FirstProductPhoto images={item.images} name={item.productName} style={styles.itemImage} />
            <View style={styles.itemInfo}>
              <Text style={styles.itemName} numberOfLines={2}>{item.productName}</Text>
              {item.unit && <Text style={styles.itemUnit}>{item.unit}</Text>}
              <Text style={[styles.itemPrice, { color: itemSec?.theme_color || activeColor }]}>
                ₹{(item.unitPrice * item.quantity).toLocaleString('en-IN')}
              </Text>
            </View>
          </TouchableOpacity>
          {issues.includes(item.id) ? <TouchableOpacity style={{ maxWidth: '38%' }}
            onPress={() => dispatch(removeFromCartWithSync({ userId: profile?.id, itemId: item.id }))}>
            <Text style={{ color: COLORS.danger }}>{translate("Insufficient stock · Remove")}</Text>
          </TouchableOpacity> : <View style={styles.qControls}>
            <TouchableOpacity
              style={styles.qBtn}
              onPress={() => dispatch(adjustQuantityWithSync({ userId: profile?.id, id: item.id, delta: -1 }))}
              role="button"
              accessibilityLabel={translate("Decrease quantity of {0}", [item.productName])}
            >
              <Text style={styles.qBtnText}>−</Text>
            </TouchableOpacity>
            <Text style={styles.qValue}>{item.quantity}</Text>
            <TouchableOpacity
              style={[styles.qBtn, { backgroundColor: itemSec?.theme_color || activeColor }]}
              onPress={() => dispatch(adjustQuantityWithSync({ userId: profile?.id, id: item.id, delta: 1 })).unwrap().catch(() => showAlert(translate("Quantity unavailable"), translate("Check stock and try again.")))}
              role="button"
              accessibilityLabel={translate("Increase quantity of {0}", [item.productName])}
            >
              <Text style={[styles.qBtnText, { color: COLORS.white }]}>+</Text>
            </TouchableOpacity>
          </View>}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, isDesktop && styles.desktopContainer]}>
      {loadError}
      {stockError && <Text accessibilityRole="alert">{translate("Could not check stock. Stock will be checked again at checkout.")}</Text>}
      {isDesktop && (
        <View style={styles.desktopTitleWrap}>
          <Text style={styles.desktopTitle}>{translate("Your cart")}</Text>
          <Text style={styles.desktopTitleSub}>{items.length} {items.length === 1 ? translate("item") : translate("items")}</Text>
        </View>
      )}
      {/* Path & Group badge */}
      <View style={[styles.pathInfo, isDesktop && styles.pathInfoDesktop]}>
        <View style={styles.pathRow}>
          <Layers size={15} color={activeColor} />
          <Text style={[styles.pathLabel, { color: activeColor, fontWeight: 'bold' }]}>
            {cartGroupName ? translate("{0} Cart", [cartGroupName]) : translate("Cart")}
          </Text>
          <Text style={{ color: COLORS.textMuted }}>•</Text>
          {storeId ? <MapPin size={14} color={COLORS.textSecondary} /> : <Package size={14} color={COLORS.textSecondary} />}
          <Text style={styles.pathLabel}>
            {storeId ? (storeName || translate("Store Order")) : translate("Owner Stock")}
          </Text>
        </View>
        {hasMultipleSections && (
          <Text style={styles.multiSectionNotice}>{translate("Items from")} {distinctSectionIds.length} {translate("sections will be split into separate orders at checkout.")} </Text>
        )}
      </View>

      {validating && (
        <View style={styles.validatingOverlay}>
          <ActivityIndicator size="large" color={activeColor} />
          <Text style={styles.validatingText}>{translate("Validating items...")}</Text>
        </View>
      )}

      <View style={isDesktop ? styles.desktopRow : styles.mobileRow}>
        <View style={isDesktop ? styles.desktopColLeft : styles.mobileCol}>
          <FlatList
            data={items}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={{ padding: SPACING.lg }}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
          />
        </View>

        <ScrollView style={isDesktop ? styles.desktopColRight : { flexShrink: 1, maxHeight: '65%' }}>
          {/* Footer */}
      <View style={[styles.footer, !isDesktop && { paddingBottom: SPACING.md + insets.bottom }]}>
        <TouchableOpacity onPress={() => {
          showAlert(translate("Clear Cart"), translate("Remove all items from your cart?"), [
            { text: translate("Cancel"), style: 'cancel' },
            { text: translate("Clear"), style: 'destructive', onPress: () => dispatch(clearCartWithSync(profile?.id)) },
          ]);
        }} style={styles.clearBtn}>
          <Text style={styles.clearText}>{translate("Clear Cart")}</Text>
        </TouchableOpacity>
        <View style={styles.priceDetailsCard}>
          <Text style={styles.priceDetailsTitle}>{translate("Price Details")}</Text>
          <View style={styles.priceRow}>
            <Text style={styles.priceLabel}>{translate("Subtotal")}</Text>
            <Text style={styles.priceValue}>₹{total.toLocaleString('en-IN')}</Text>
          </View>

          {isCheckingFees ? (
            <SkeletonRegion label={translate("Calculating delivery fees")}><CartPriceSkeleton feesOnly /></SkeletonRegion>
          ) : addressError || zoneError ? (
            <TouchableOpacity accessibilityRole="button" onPress={() => retryFees(n => n + 1)}>
              <Text style={styles.notDeliverableText}>{translate("Could not check delivery fees. Please retry.")} {translate("Retry")}</Text>
            </TouchableOpacity>
          ) : hasDefaultCoords ? (
            !zoneResult?.in_range ? (
              <Text style={styles.notDeliverableText}>{translate("Not deliverable to your address")}</Text>
            ) : !priced ? (
              <Text style={styles.notDeliverableText}>{translate("Delivery pricing unavailable for this address")}</Text>
            ) : (
              <>
                <View style={styles.priceRow}>
                  <Text style={styles.priceLabel}>{translate("Delivery Fee")}</Text>
                  <Text style={styles.priceValue}>₹{deliveryCharge.toLocaleString('en-IN')}</Text>
                </View>
                <View style={styles.priceRow}>
                  <Text style={styles.priceLabel}>{translate("Platform Fee (")}{platformFeePercent}%)</Text>
                  <Text style={styles.priceValue}>₹{platformFee.toLocaleString('en-IN')}</Text>
                </View>
                <View style={styles.priceDivider} />
                <View style={styles.priceRow}>
                  <Text style={styles.totalLabel}>{translate("Total")}</Text>
                  <Text style={[styles.totalValue, { color: activeColor }]}>₹{grandTotal.toLocaleString('en-IN')}</Text>
                </View>
              </>
            )
          ) : (
            <Text style={styles.priceNoticeText}>{translate("Delivery and platform fee will be calculated at checkout")}</Text>
          )}
        </View>
        <TouchableOpacity
          style={[styles.checkoutBtn, { backgroundColor: activeColor }, validating && { opacity: 0.7 }]}
          onPress={() => {
            requireAuth(translate("Sign in to place your order."), null, async () => {
              if (validating) return;
              setValidating(true);
              try {
                const result = await validateCartItems(items, storeId);
                if (!result.valid) {
                  setIssues(result.unavailableIds);
                  showAlert(
                    translate("Items unavailable"),
                    translate("Some items in your cart are no longer available or have no purchasable price:") +
                    result.messages.join('\n')
                  );
                } else {
                  navigation.navigate('Checkout');
                }
              } catch (err) {
                console.error('Validation error:', err);
                showAlert(translate("Error"), translate("Failed to validate cart items. Please try again."));
              } finally {
                setValidating(false);
              }
            });
          }}
          activeOpacity={0.7}
          disabled={validating}
        >
          <Text style={styles.checkoutText}>{translate("Proceed to Checkout")}</Text>
        </TouchableOpacity>
        </View>
      </ScrollView>
      </View>
    </View>
  );
}

function CartSkeleton({ isDesktop }) {
  useCustomerLanguage();
  return (
    <View style={[styles.container, isDesktop && styles.desktopContainer]}>
      {isDesktop && <View style={styles.desktopTitleWrap}><Text style={styles.desktopTitle}>{translate("Your cart")}</Text></View>}
      <SkeletonRegion label={translate("Loading cart information")} style={[styles.pathInfo, isDesktop && styles.pathInfoDesktop]}>
        <SkeletonLine width={155} />
      </SkeletonRegion>
      <View style={isDesktop ? styles.desktopRow : styles.mobileRow}>
        <View style={isDesktop ? styles.desktopColLeft : styles.mobileCol}>
          <ScrollView contentContainerStyle={{ padding: SPACING.lg }}>
            <SkeletonRegion label={translate("Loading cart items")}>
              <SkeletonRows count={3} renderRow={(index) => (
                <>
                  {index !== 0 && <View style={styles.separator} />}
                  <View style={styles.item}>
                    <SkeletonBlock style={styles.itemImage} radius={16} />
                    <View style={styles.itemInfo}>
                      <SkeletonLine width="88%" />
                      <SkeletonLine width="40%" lineHeight={16} height={8} />
                      <SkeletonLine width="53%" height={12} />
                    </View>
                    <View style={styles.qControls}>
                      <SkeletonBlock style={styles.qBtn} radius={12} />
                      <SkeletonLine width={24} />
                      <SkeletonBlock style={styles.qBtn} radius={12} />
                    </View>
                  </View>
                </>
              )} />
            </SkeletonRegion>
          </ScrollView>
        </View>
        <View style={isDesktop ? styles.desktopColRight : styles.mobileCol}>
          <View style={styles.footer}>
            <SkeletonRegion label={translate("Loading cart summary")}>
              <SkeletonLine width={64} lineHeight={16} style={{ marginBottom: SPACING.md }} />
              <View style={styles.priceDetailsCard}>
                <Text style={styles.priceDetailsTitle}>{translate("Price Details")}</Text>
                <CartPriceSkeleton />
              </View>
              <SkeletonBlock height={54} radius={16} style={{ marginTop: SPACING.md }} />
            </SkeletonRegion>
          </View>
        </View>
      </View>
    </View>
  );
}

function CartPriceSkeleton({ feesOnly = false }) {
  useCustomerLanguage();
  return (
    <View style={{ gap: 10 }}>
      {!feesOnly && <View style={styles.priceRow}>
        <Text style={styles.priceLabel}>{translate("Subtotal")}</Text><SkeletonLine width={56} />
      </View>}
      <View style={styles.priceRow}>
        <Text style={styles.priceLabel}>{translate("Delivery Fee")}</Text><SkeletonLine width={48} />
      </View>
      <View style={styles.priceRow}>
        <Text style={styles.priceLabel}>{translate("Platform Fee")}</Text><SkeletonLine width={48} />
      </View>
      <View style={styles.priceDivider} />
      <View style={styles.totalRow}>
        <Text style={styles.totalLabel}>{translate("Total")}</Text><SkeletonLine width={66} height={15} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  emptyContainer: { flex: 1, backgroundColor: COLORS.bg, justifyContent: 'center', alignItems: 'center', padding: SPACING.xxl },
  emptyTitle: { ...FONTS.h2, marginTop: SPACING.xl },
  emptySubtitle: { ...FONTS.caption, marginTop: SPACING.sm },
  shopButton: { marginTop: SPACING.xl, paddingHorizontal: SPACING.xxl, paddingVertical: 14, borderRadius: RADIUS.md },
  shopButtonText: { ...FONTS.semibold, color: COLORS.white },
  pathInfo: {
    padding: SPACING.md,
    backgroundColor: '#F4FAF6',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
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
  item: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  itemImage: { width: 72, height: 72, borderRadius: 16, backgroundColor: '#F4FAF6' },
  itemInfo: { flex: 1, gap: 2 },
  itemName: { ...FONTS.medium, fontSize: 14 },
  itemUnit: { ...FONTS.caption },
  itemPrice: { ...FONTS.bold, fontSize: 15 },
  qControls: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  qBtn: { width: 34, height: 34, borderRadius: 12, backgroundColor: COLORS.surfaceLight, justifyContent: 'center', alignItems: 'center' },
  qBtnText: { fontSize: 16, fontWeight: '700', color: COLORS.textPrimary },
  qValue: { ...FONTS.bold, fontSize: 15, minWidth: 24, textAlign: 'center' },
  separator: { height: 1, backgroundColor: COLORS.border, marginVertical: SPACING.md },
  footer: { padding: SPACING.xl, backgroundColor: COLORS.surface, borderTopWidth: 1, borderTopColor: COLORS.border, gap: SPACING.md },
  clearBtn: { alignSelf: 'flex-start' },
  clearText: { ...FONTS.small, color: COLORS.danger },
  priceDetailsCard: {
    backgroundColor: '#F4FAF6',
    borderRadius: 18,
    padding: SPACING.lg,
    gap: 10,
  },
  priceDetailsTitle: {
    ...FONTS.semibold,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  priceLabel: {
    ...FONTS.medium,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  priceValue: {
    ...FONTS.semibold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  priceDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 4,
  },
  priceNoticeText: {
    ...FONTS.regular,
    fontSize: 12,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
    marginTop: 2,
  },
  notDeliverableText: {
    ...FONTS.medium,
    fontSize: 12,
    color: COLORS.danger,
    marginTop: 2,
  },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { ...FONTS.medium, fontSize: 16 },
  totalValue: { ...FONTS.bold, fontSize: 22, fontFamily: 'PlusJakartaSans_800ExtraBold' },
  checkoutBtn: { height: 54, justifyContent: 'center', borderRadius: 16, alignItems: 'center' },
  checkoutText: { ...FONTS.bold, color: COLORS.white, fontSize: 16 },
  validatingOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.7)', zIndex: 10, justifyContent: 'center', alignItems: 'center' },
  validatingText: { ...FONTS.medium, marginTop: SPACING.md },
  
  /* Desktop Layout Styles */
  desktopContainer: {
    alignItems: 'center',
  },
  pathInfoDesktop: { alignSelf: 'flex-start', marginLeft: 48, marginTop: 12, marginBottom: 4, borderRadius: 14, borderWidth: 1, borderColor: COLORS.borderLight, borderBottomWidth: 1 },
  desktopTitleWrap: { width: '100%', maxWidth: 1440, paddingHorizontal: 48, paddingTop: 32, flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  desktopTitle: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 34, lineHeight: 42, letterSpacing: -0.6, color: COLORS.textPrimary },
  desktopTitleSub: { ...FONTS.medium, fontSize: 16, color: COLORS.textMuted },
  desktopRow: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 1440,
    flex: 1,
    paddingHorizontal: 48,
    paddingTop: 16,
    paddingBottom: 32,
    gap: 32,
    alignItems: 'flex-start',
  },
  mobileRow: {
    flex: 1,
    width: '100%',
  },
  desktopColLeft: {
    flex: 1,
    alignSelf: 'flex-start',
    backgroundColor: COLORS.surface,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  desktopColRight: {
    width: 460,
    flexShrink: 0,
    backgroundColor: COLORS.surface,
    borderRadius: 24,
    overflow: 'hidden',
    position: 'sticky',
    top: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  mobileCol: {
    flex: 1,
  },
  multiSectionNotice: {
    ...FONTS.regular,
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 4,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 4,
    marginTop: 8,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  sectionHeaderText: {
    ...FONTS.bold,
    fontSize: 13,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});
