import React from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import { selectCartItems, selectCartTotal, updateQuantity, removeFromCart, clearCart } from '../../store/slices/cartSlice';
import { selectActiveColor } from '../../store/slices/themeSlice';
import ImageWithFallback from '../../components/ImageWithFallback';
import { MapPin, Package, ShoppingCart } from 'lucide-react-native';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';
import supabase from '../../lib/supabase';

export default function CartScreen({ navigation }) {
  const dispatch = useDispatch();
  const items = useSelector(selectCartItems);
  const total = useSelector(selectCartTotal);
  const activeColor = useSelector(selectActiveColor);
  const storeId = useSelector((state) => state.cart.storeId);
  const storeName = useSelector((state) => state.cart.storeName);

  if (items.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <ShoppingCart size={60} color={COLORS.textSecondary} />
        <Text style={styles.emptyTitle}>Your cart is empty</Text>
        <Text style={styles.emptySubtitle}>Add some products to get started</Text>
        <TouchableOpacity
          style={[styles.shopButton, { backgroundColor: activeColor }]}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.shopButtonText}>Start Shopping</Text>
        </TouchableOpacity>
      </View>
    );
  }

  function renderItem({ item }) {
    const handleProductPress = async () => {
      let productData = null;

      if (item.storeId) {
        const { data } = await supabase
          .from('store_products')
          .select('*, product:products(*, variants:product_variants(*))')
          .eq('store_id', item.storeId)
          .eq('product_id', item.productId)
          .single();
        if (data && data.product) {
          productData = { ...data.product, price: data.price, mrp: data.mrp };
        }
      } else {
        const { data } = await supabase
          .from('products')
          .select('*, variants:product_variants(*)')
          .eq('id', item.productId)
          .single();
        if (data) productData = data;
      }

      if (productData) {
        navigation.navigate('HomeTab', {
          screen: 'ProductDetail',
          params: {
            product: productData,
            sectionId: item.sectionId,
            storeId: item.storeId,
            storeName: item.storeName,
          },
        });
      }
    };

    return (
      <View style={styles.item}>
        <TouchableOpacity onPress={handleProductPress} style={{ flexDirection: 'row', flex: 1, alignItems: 'center', gap: SPACING.md }}>
          <ImageWithFallback uri={item.images?.[0]} style={styles.itemImage} />
          <View style={styles.itemInfo}>
            <Text style={styles.itemName} numberOfLines={2}>{item.productName}</Text>
            {item.unit && <Text style={styles.itemUnit}>{item.unit}</Text>}
            <Text style={[styles.itemPrice, { color: activeColor }]}>
              ₹{(item.unitPrice * item.quantity).toLocaleString('en-IN')}
            </Text>
          </View>
        </TouchableOpacity>
        <View style={styles.qControls}>
          <TouchableOpacity
            style={styles.qBtn}
            onPress={() => dispatch(updateQuantity({ id: item.id, quantity: item.quantity - 1 }))}
          >
            <Text style={styles.qBtnText}>−</Text>
          </TouchableOpacity>
          <Text style={styles.qValue}>{item.quantity}</Text>
          <TouchableOpacity
            style={[styles.qBtn, { backgroundColor: activeColor }]}
            onPress={() => dispatch(updateQuantity({ id: item.id, quantity: item.quantity + 1 }))}
          >
            <Text style={[styles.qBtnText, { color: COLORS.white }]}>+</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Path badge */}
      <View style={styles.pathInfo}>
        <View style={styles.pathRow}>
          {storeId ? <MapPin size={16} color={COLORS.textSecondary} /> : <Package size={16} color={COLORS.textSecondary} />}
          <Text style={styles.pathLabel}>
            {storeId ? ` ${storeName || 'Store Order'}` : ' Owner Stock Order'}
          </Text>
        </View>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={{ padding: SPACING.lg }}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />

      {/* Footer */}
      <View style={styles.footer}>
        <TouchableOpacity onPress={() => dispatch(clearCart())} style={styles.clearBtn}>
          <Text style={styles.clearText}>Clear Cart</Text>
        </TouchableOpacity>
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Subtotal</Text>
          <Text style={[styles.totalValue, { color: activeColor }]}>₹{total.toLocaleString('en-IN')}</Text>
        </View>
        <TouchableOpacity
          style={[styles.checkoutBtn, { backgroundColor: activeColor }]}
          onPress={() => navigation.navigate('Checkout')}
          activeOpacity={0.7}
        >
          <Text style={styles.checkoutText}>Proceed to Checkout</Text>
        </TouchableOpacity>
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
    backgroundColor: COLORS.surfaceLight,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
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
  itemImage: { width: 60, height: 60, borderRadius: RADIUS.sm },
  itemInfo: { flex: 1, gap: 2 },
  itemName: { ...FONTS.medium, fontSize: 14 },
  itemUnit: { ...FONTS.caption },
  itemPrice: { ...FONTS.bold, fontSize: 15 },
  qControls: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  qBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: COLORS.surfaceLight, justifyContent: 'center', alignItems: 'center' },
  qBtnText: { fontSize: 16, fontWeight: '700', color: COLORS.textPrimary },
  qValue: { ...FONTS.bold, fontSize: 15, minWidth: 24, textAlign: 'center' },
  separator: { height: 1, backgroundColor: COLORS.border, marginVertical: SPACING.md },
  footer: { padding: SPACING.xl, backgroundColor: COLORS.surface, borderTopWidth: 1, borderTopColor: COLORS.border, gap: SPACING.md },
  clearBtn: { alignSelf: 'flex-start' },
  clearText: { ...FONTS.small, color: COLORS.danger },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { ...FONTS.medium, fontSize: 16 },
  totalValue: { ...FONTS.bold, fontSize: 20 },
  checkoutBtn: { paddingVertical: 14, borderRadius: RADIUS.md, alignItems: 'center' },
  checkoutText: { ...FONTS.semibold, color: COLORS.white, fontSize: 15 },
});
