import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity,
  Image, ActivityIndicator, Modal, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useSelector, useDispatch } from 'react-redux';
import supabase from '../../lib/supabase';
import { Alert } from '../../lib/alert';
import { withTimeout } from '../../lib/fetchWithTimeout';
import ScreenStatus from '../../components/ScreenStatus';
import { fetchInventory } from '../../store/slices/sellerSlice';
import { ArrowLeft, Package } from '../../constants/icons';
import AnimatedPressable from '../../components/AnimatedPressable';
import { COLORS, SPACING, RADIUS, FONTS } from '../../constants/theme';

export default function AddProductScreen({ navigation }) {
  const dispatch = useDispatch();
  const { store } = useSelector((state) => state.auth);
  const { inventory, inventorySupportsStock, inventoryLoading, errors } = useSelector((state) => state.seller);
  
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [search, setSearch] = useState('');
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [addingId, setAddingId] = useState(null);
  const [catalogError, setCatalogError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Price modal state
  const [priceModalVisible, setPriceModalVisible] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [priceInput, setPriceInput] = useState('');
  const [stockInput, setStockInput] = useState('');

  // Array of product_ids already in the store's inventory
  const existingProductIds = inventory.map(item => item.product_id);

  useEffect(() => {
    if (store?.id) dispatch(fetchInventory(store.id));
  }, [dispatch, store?.id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setCatalogError(false);
    const timer = setTimeout(async () => {
      try {
        let query = supabase.from('products').select('id, name, description, images, unit')
          .eq('is_active', true).order('name').order('id').range(page * 50, page * 50 + 50);
        if (store?.section_id) query = query.eq('section_id', store.section_id);
        if (search.trim()) query = query.ilike('name', `%${search.trim()}%`);
        const { data, error } = await withTimeout(query);
        if (error) throw error;
        if (active) {
          setMore(data.length > 50);
          setProducts(prev => page ? [...prev, ...data.slice(0, 50)] : data.slice(0, 50));
        }
      } catch {
        if (active) setCatalogError(true);
      } finally {
        if (active) setLoading(false);
      }
    }, search.trim() ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [search, store?.section_id, attempt, page]);

  function promptPriceAndAdd(product) {
    if (inventoryLoading || errors.inventory || !inventorySupportsStock) {
      Alert.alert('Inventory unavailable', 'Wait for inventory to load or refresh it before adding products.');
      return;
    }
    if (existingProductIds.includes(product.id)) {
      Alert.alert('Already Added', 'This product is already in your inventory.');
      return;
    }

    // Open the cross-platform price modal instead of Alert.prompt (iOS-only)
    setSelectedProduct(product);
    setPriceInput('');
    setStockInput('');
    setPriceModalVisible(true);
  }

  function handlePriceSubmit() {
    if (addingId || !selectedProduct) return;
    const parsedPrice = Number(priceInput);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      Alert.alert('Invalid Price', 'Please enter a valid number greater than 0.');
      return;
    }
    const stock = stockInput.trim() === '' ? null : Number(stockInput);
    if (stock !== null && (!Number.isSafeInteger(stock) || stock < 0)) {
      Alert.alert('Invalid Stock', 'Enter a whole number of available units.');
      return;
    }
    addToInventory(selectedProduct.id, parsedPrice, stock);
  }

  function handlePriceCancel() {
    setPriceModalVisible(false);
    setSelectedProduct(null);
    setPriceInput('');
  }

  async function addToInventory(productId, price, stock) {
    setAddingId(productId);
    try {
      const record = { store_id: store.id, product_id: productId, price, is_available: true };
      if (inventorySupportsStock) record.stock_quantity = stock;
      const { error } = await withTimeout(supabase.from('store_products').insert(record));
      if (error && error.code !== '23505') throw error;
      await dispatch(fetchInventory(store.id));
      setPriceModalVisible(false);
      navigation.getState().index > 0 ? navigation.goBack() : navigation.navigate('Inventory');
    } catch (err) {
      Alert.alert('Error', err.message);
    } finally {
      setAddingId(null);
    }
  }

  const renderItem = ({ item }) => {
    const isAdded = existingProductIds.includes(item.id);
    const imageUrl = item.images?.[0];
    const isAdding = addingId === item.id;
    
    return (
      <View style={styles.card}>
        {imageUrl ? <Image source={{ uri: imageUrl }} style={styles.image} /> : <Package size={28} color={COLORS.textMuted} />}
        
        <View style={styles.details}>
          <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
          <Text style={styles.unit}>{item.unit}</Text>
        </View>
        
        <AnimatedPressable
          style={[styles.addButton, isAdded && styles.addButtonDisabled]}
          accessibilityRole="button"
          accessibilityLabel={`Add ${item.name}`}
          onPress={() => promptPriceAndAdd(item)}
          disabled={isAdded || isAdding}
        >
          {isAdding ? (
            <ActivityIndicator color={COLORS.black} size="small" />
          ) : (
            <Text style={[styles.addButtonText, isAdded && styles.addButtonTextDisabled]}>
              {isAdded ? 'Added' : 'Add'}
            </Text>
          )}
        </AnimatedPressable>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.getState().index > 0 ? navigation.goBack() : navigation.navigate('Inventory')} style={styles.backButton}>
          <ArrowLeft color={COLORS.textPrimary} size={24} />
        </TouchableOpacity>
        <Text style={styles.title}>Add Product</Text>
      </View>

      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search master catalog..."
          placeholderTextColor={COLORS.textMuted}
          value={search}
          onChangeText={text => { setPage(0); setSearch(text); }}
        />
      </View>

      {catalogError ? (
        <ScreenStatus message="Unable to load catalog products." onRetry={() => setAttempt((value) => value + 1)} />
      ) : loading && !page ? (
        <ScreenStatus loading message="Loading catalog products…" />
      ) : (
        <FlatList
          ListFooterComponent={more ? <TouchableOpacity disabled={loading} onPress={() => setPage(n => n + 1)}>
            <Text style={{ color: COLORS.brand, padding: 16, textAlign: 'center' }}>{loading ? 'Loading…' : 'Load more products'}</Text>
          </TouchableOpacity> : null}
          data={products}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyText}>No products found matching "{search}"</Text>
              <AnimatedPressable 
                style={{ marginTop: SPACING.xl, paddingVertical: 10, paddingHorizontal: 20, backgroundColor: COLORS.surfaceLight, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.brand }}
                onPress={() => navigation.navigate('RequestProduct')}
              >
                <Text style={{ ...FONTS.medium, color: COLORS.brand }}>Request New Product</Text>
              </AnimatedPressable>
            </View>
          }
        />
      )}

      {/* Cross-platform price input modal (replaces iOS-only Alert.prompt) */}
      <Modal
        visible={priceModalVisible}
        transparent
        animationType="fade"
        onRequestClose={handlePriceCancel}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{inventorySupportsStock ? 'Set Price and Stock' : 'Set Price'}</Text>
            <Text style={styles.modalSubtitle}>
              Enter your price for {selectedProduct?.name} (per {selectedProduct?.unit || 'unit'}):
            </Text>

            <TextInput
              style={styles.modalInput}
              placeholder="e.g. 120"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="numeric"
              accessibilityLabel="Price"
              value={priceInput}
              onChangeText={setPriceInput}
              autoFocus
              selectTextOnFocus
            />

            {inventorySupportsStock && <TextInput
              style={styles.modalInput}
              accessibilityLabel="Stock quantity"
              placeholder="Stock quantity (optional)"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="number-pad"
              value={stockInput}
              onChangeText={setStockInput}
            />}

            <View style={styles.modalActions}>
              <AnimatedPressable
                style={styles.modalCancelBtn}
                onPress={handlePriceCancel}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </AnimatedPressable>

              <AnimatedPressable
                style={[styles.modalAddBtn, !priceInput.trim() && { opacity: 0.5 }]}
                onPress={handlePriceSubmit}
                disabled={!priceInput.trim()}
              >
                <Text style={styles.modalAddText}>{addingId ? 'Adding…' : 'Add to Inventory'}</Text>
              </AnimatedPressable>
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
    flexDirection: 'row', 
    alignItems: 'center',
    padding: SPACING.lg, 
  },
  backButton: { marginRight: SPACING.md, padding: SPACING.xs },
  backButtonText: { fontSize: 24, color: COLORS.textPrimary },
  title: { ...FONTS.h1, fontSize: 20 },
  searchContainer: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.md },
  searchInput: {
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 12,
    color: COLORS.textPrimary,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  list: { padding: SPACING.lg, paddingBottom: 100, gap: SPACING.sm },
  card: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceLight,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  image: { width: 50, height: 50, borderRadius: RADIUS.sm, backgroundColor: COLORS.surface },
  details: { flex: 1, marginLeft: SPACING.md, justifyContent: 'center' },
  name: { ...FONTS.medium, fontSize: 14, marginBottom: 2 },
  unit: { ...FONTS.caption, fontSize: 12 },
  addButton: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    marginLeft: SPACING.md,
    minWidth: 70,
    alignItems: 'center',
  },
  addButtonDisabled: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  addButtonText: { ...FONTS.semibold, color: COLORS.black, fontSize: 13 },
  addButtonTextDisabled: { color: COLORS.textMuted },
  empty: { alignItems: 'center', padding: SPACING.xxl },
  emptyText: { ...FONTS.regular, color: COLORS.textSecondary },

  // Price modal styles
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
  modalAddBtn: {
    backgroundColor: COLORS.brand,
    paddingHorizontal: SPACING.xl,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  modalAddText: {
    ...FONTS.semibold,
    color: COLORS.black,
    fontSize: 14,
  },
});
