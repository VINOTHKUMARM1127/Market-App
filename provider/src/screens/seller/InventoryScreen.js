import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Switch,
  RefreshControl, Image, Modal, TextInput, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { Alert } from '../../lib/alert';
import { useFocusEffect } from '@react-navigation/native';
import { withTimeout } from '../../lib/fetchWithTimeout';
import RefreshButton from '../../components/RefreshButton';
import ScreenStatus from '../../components/ScreenStatus';
import { fetchInventory } from '../../store/slices/sellerSlice';
import { Package, Pencil, FileText } from '../../constants/icons';
import AnimatedPressable from '../../components/AnimatedPressable';
import Skeleton from '../../components/Skeleton';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function InventoryScreen({ navigation }) {
  const dispatch = useDispatch();
  const { store } = useSelector((state) => state.auth);
  const { inventory, inventoryLoading, inventorySupportsStock, errors } = useSelector((state) => state.seller);
  
  // Local state for optimistic updates for toggles
  const [updating, setUpdating] = useState({}); 

  // Edit price modal state
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [editPriceInput, setEditPriceInput] = useState('');
  const [stockInput, setStockInput] = useState('');
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(() => {
    if (store?.id) dispatch(fetchInventory(store.id));
  }, [dispatch, store?.id]);
  useFocusEffect(refresh);

  async function toggleAvailability(item) {
    if (updating[item.id]) return;

    setUpdating(prev => ({ ...prev, [item.id]: true }));
    const newStatus = !item.is_available;
    
    try {
      const { error } = await withTimeout(supabase
        .from('store_products')
        .update({ is_available: newStatus })
        .eq('id', item.id).eq('store_id', store.id).select('id').single());
        
      if (error) throw error;
      
      // Background refresh to sync state
      dispatch(fetchInventory(store.id));
    } catch (err) {
      Alert.alert('Update Failed', err.message);
    } finally {
      setUpdating(prev => ({ ...prev, [item.id]: false }));
    }
  }

  // --- Edit price ---
  function openEditPrice(item, variant = null) {
    const row = variant ? item.packs?.find(p => p.variant_id === variant.id) : item;
    setEditingItem({ ...item, variant, original: row });
    setEditPriceInput(row ? String(row.price) : '');
    setStockInput(row?.stock_quantity == null ? '' : String(row.stock_quantity));
    setEditModalVisible(true);
  }

  async function handleEditPriceSubmit() {
    if (saving || !editingItem) return;
    const parsedPrice = Number(editPriceInput);
    if (!/^\d+(\.\d{1,2})?$/.test(editPriceInput.trim()) || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      Alert.alert('Invalid Price', 'Please enter a valid number greater than 0.');
      return;
    }

    const stock = stockInput.trim() === '' ? null : Number(stockInput);
    if ((editingItem.variant && stock === null) || (stock !== null && (!Number.isSafeInteger(stock) || stock < 0))) {
      Alert.alert('Invalid Stock', 'Enter a whole number of available units.');
      return;
    }
    setSaving(true);
    try {
      const changes = { price: parsedPrice, stock_quantity: stock };
      const { variant, original } = editingItem;
      let query;
      if (!variant) {
        query = supabase.from('store_products').update(changes)
          .eq('id', editingItem.id).eq('store_id', store.id).eq('price', original.price);
        query = original.stock_quantity == null ? query.is('stock_quantity', null) : query.eq('stock_quantity', original.stock_quantity);
      } else if (original) {
        query = supabase.from('store_variant_inventory').update(changes)
          .eq('store_product_id', editingItem.id).eq('variant_id', variant.id)
          .eq('stock_quantity', original.stock_quantity).eq('price', original.price);
      } else {
        query = supabase.from('store_variant_inventory').insert({
          store_product_id: editingItem.id, variant_id: variant.id, ...changes,
        });
      }
      const { error } = await withTimeout(query.select('price').single());
      if (error) {
        refresh();
        throw new Error('Could not save. Close this form and check the latest price and stock before trying again.');
      }

      setEditModalVisible(false);
      setEditingItem(null);
      dispatch(fetchInventory(store.id));
    } catch (err) {
      Alert.alert('Update Failed', err.message);
    } finally {
      setSaving(false);
    }
  }

  function handleEditPriceCancel() {
    if (saving) return;
    setEditModalVisible(false);
    setEditingItem(null);
    setEditPriceInput('');
  }

  // --- Remove from inventory ---
  function confirmRemove(item) {
    const productName = item.product?.name || 'this product';
    Alert.alert(
      'Remove Product',
      `Are you sure you want to remove "${productName}" from your inventory?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => removeFromInventory(item),
        },
      ]
    );
  }

  async function removeFromInventory(item) {
    try {
      const { error } = await withTimeout(supabase
        .from('store_products')
        .delete()
        .eq('id', item.id).eq('store_id', store.id).select('id').single());

      if (error) throw error;
      dispatch(fetchInventory(store.id));
    } catch (err) {
      Alert.alert('Remove Failed', err.message);
    }
  }

  const renderItem = ({ item }) => {
    const product = item.product || {};
    const imageUrl = product.images?.[0];
    const variants = (product.variants || []).filter(v => v.is_active).sort((a,b) => a.sort_order - b.sort_order);
    const configured = Boolean(item.packs?.length);
    const inStock = item.is_available && (configured
      ? variants.some(v => item.packs.some(p => p.variant_id === v.id && p.stock_quantity > 0))
      : item.stock_quantity !== 0);
    
    return (
      <View style={[styles.card, !item.is_available && styles.cardInactive]}>
        {imageUrl ? <Image source={{ uri: imageUrl }} style={styles.image} /> : <Package size={28} color={COLORS.textMuted} />}
        
        <View style={styles.details}>
          <Text style={styles.name} numberOfLines={2}>{product.name}</Text>
          {!configured && <>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit ${product.name || 'product'}`} onPress={() => openEditPrice(item)} activeOpacity={0.6} style={styles.priceRow}>
            <Text style={styles.price}>₹{parseFloat(item.price).toLocaleString('en-IN')}</Text>
            <Pencil color={COLORS.brand} size={14} style={{ marginLeft: 4 }} />
          </TouchableOpacity>
          <Text style={styles.unit}>{product.unit}{item.stock_quantity != null ? ` · ${item.stock_quantity} available` : ''}</Text>
          </>}
          {variants.map(variant => {
            const pack = item.packs?.find(p => p.variant_id === variant.id);
            return <TouchableOpacity key={variant.id} accessibilityRole="button"
              onPress={() => openEditPrice(item, variant)} style={{ paddingVertical: 8 }}>
              <Text style={styles.price}>{variant.label} · {pack ? '₹' + Number(pack.price).toLocaleString('en-IN') : 'Set price'}</Text>
              <Text style={styles.unit}>{pack ? pack.stock_quantity + ' available · Edit' : 'Configure separate stock'}</Text>
            </TouchableOpacity>;
          })}
        </View>
        
        <View style={styles.actions}>
          <View style={styles.actionsTop}>
            <Text style={[styles.statusText, inStock ? styles.statusActive : styles.statusInactive]}>
              {inStock ? 'In Stock' : 'Out of Stock'}
            </Text>
            <Switch
              accessibilityLabel={`Availability for ${product.name || 'product'}`}
              value={item.is_available}
              onValueChange={() => toggleAvailability(item)}
              trackColor={{ false: COLORS.border, true: COLORS.success + '80' }}
              thumbColor={item.is_available ? COLORS.success : COLORS.textMuted}
              disabled={updating[item.id]}
            />
          </View>
          <TouchableOpacity
            style={styles.removeBtn}
            accessibilityRole="button"
            onPress={() => confirmRemove(item)}
            activeOpacity={0.6}
          >
            <Text style={styles.removeBtnText}>Remove</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={styles.title}>Inventory</Text>
          <AnimatedPressable 
            style={styles.addButton}
            accessibilityRole="button"
            onPress={() => navigation.navigate('AddProduct')}
          >
            <Text style={styles.addButtonText}>+ Add Product</Text>
          </AnimatedPressable>
        </View>
        <View style={styles.headerBottom}>
          <RefreshButton loading={inventoryLoading} onPress={refresh} />
          <TouchableOpacity onPress={() => navigation.navigate('RequestProduct')} style={styles.textBtn}>
            <Text style={styles.textBtnText}>Request New Product</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.navigate('MyProductRequests')} style={styles.textBtn}>
            <FileText size={14} color={COLORS.textSecondary} style={{ marginRight: 4 }} />
            <Text style={styles.textBtnText}>My Requests</Text>
          </TouchableOpacity>
        </View>
      </View>

      {errors.inventory && <ScreenStatus message="Unable to load inventory." onRetry={refresh} />}
      <FlatList
        data={inventory}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={inventoryLoading} onRefresh={refresh} tintColor={COLORS.brand} />}
        ListEmptyComponent={
          inventoryLoading ? (
            <View style={styles.list}>
              <Skeleton height={100} style={{ marginBottom: SPACING.md }} />
              <Skeleton height={100} style={{ marginBottom: SPACING.md }} />
              <Skeleton height={100} />
            </View>
          ) : !errors.inventory && (
            <View style={styles.empty}>
              <Package color={COLORS.textMuted} size={48} style={styles.emptyIcon} />
              <Text style={styles.emptyText}>No products in your store.</Text>
              <Text style={styles.emptySubtext}>Tap 'Add Product' to start building your catalog.</Text>
            </View>
          )
        }
      />

      {/* Edit price modal — same pattern as AddProductScreen price modal */}
      <Modal
        visible={editModalVisible}
        transparent
        animationType="fade"
        onRequestClose={handleEditPriceCancel}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{inventorySupportsStock ? 'Edit Price and Stock' : 'Edit Price'}</Text>
            <Text style={styles.modalSubtitle}>
              {editingItem?.variant ? editingItem.variant.label + ' · ' : ''}Update price for {editingItem?.product?.name || 'this product'}
              {!editingItem?.variant && editingItem?.product?.unit ? ` (per ${editingItem.product.unit})` : ''}:
            </Text>

            {editingItem?.variant && <Text style={styles.modalSubtitle}>
              Only configured variants with stock can be sold after the first save. The base stock is kept separate.
              Set stock to 0 to stop selling this variant.
            </Text>}
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. 120"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="numeric"
              accessibilityLabel="Price"
              value={editPriceInput}
              onChangeText={setEditPriceInput}
              autoFocus
              selectTextOnFocus
            />

            {inventorySupportsStock && <TextInput
              style={styles.modalInput}
              accessibilityLabel="Stock quantity"
              placeholder={editingItem?.variant ? 'Stock quantity (required)' : 'Stock quantity (optional)'}
              placeholderTextColor={COLORS.textMuted}
              keyboardType="number-pad"
              value={stockInput}
              onChangeText={setStockInput}
            />}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={handleEditPriceCancel}
                activeOpacity={0.7}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalSaveBtn, !editPriceInput.trim() && { opacity: 0.5 }]}
                onPress={handleEditPriceSubmit}
                accessibilityRole="button"
                disabled={saving || !editPriceInput.trim()}
                activeOpacity={0.7}
              >
                <Text style={styles.modalSaveText}>Save Price</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { 
    padding: SPACING.lg, 
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTop: {
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  headerBottom: { flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.lg,
  },
  textBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  textBtnText: {
    ...FONTS.medium,
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  title: { ...FONTS.h1, fontSize: 24 },
  addButton: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
  },
  addButtonText: { ...FONTS.semibold, color: COLORS.black, fontSize: 13 },
  list: { padding: SPACING.lg, paddingBottom: 100, gap: SPACING.md },
  card: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardInactive: { opacity: 0.7 },
  image: { width: 70, height: 70, borderRadius: RADIUS.sm, backgroundColor: COLORS.surface },
  details: { flex: 1, marginLeft: SPACING.md, justifyContent: 'center' },
  name: { ...FONTS.medium, fontSize: 14, marginBottom: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'center' },
  price: { ...FONTS.bold, fontSize: 16, color: COLORS.brand },
  unit: { ...FONTS.caption, fontSize: 12 },
  actions: { justifyContent: 'space-between', alignItems: 'flex-end' },
  actionsTop: { alignItems: 'flex-end' },
  statusText: { ...FONTS.bold, fontSize: 10, marginBottom: 8 },
  statusActive: { color: COLORS.success },
  statusInactive: { color: COLORS.textMuted },
  removeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.danger,
    marginTop: 6,
  },
  removeBtnText: {
    ...FONTS.medium,
    color: COLORS.danger,
    fontSize: 11,
  },
  empty: { alignItems: 'center', justifyContent: 'center', padding: SPACING.xxxl, marginTop: 40 },
  emptyIcon: { marginBottom: 16 },
  emptyText: { ...FONTS.medium, color: COLORS.textPrimary, marginBottom: 8 },
  emptySubtext: { ...FONTS.caption, textAlign: 'center' },

  // Edit price modal styles (consistent with AddProductScreen)
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
    width: '100%',
    maxWidth: 360,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modalTitle: {
    ...FONTS.h3,
    fontSize: 18,
    marginBottom: 8,
  },
  modalSubtitle: {
    ...FONTS.regular,
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: SPACING.lg,
  },
  modalInput: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 14,
    color: COLORS.textPrimary,
    borderWidth: 1,
    borderColor: COLORS.border,
    fontSize: 18,
    ...FONTS.semibold,
    marginBottom: SPACING.lg,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.sm,
  },
  modalCancelBtn: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  modalCancelText: {
    ...FONTS.medium,
    color: COLORS.textMuted,
    fontSize: 14,
  },
  modalSaveBtn: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.xl,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  modalSaveText: {
    ...FONTS.semibold,
    color: COLORS.black,
    fontSize: 14,
  },
});
