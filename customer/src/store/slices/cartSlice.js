import { createSlice } from '@reduxjs/toolkit';

/**
 * Cart slice — enforces Path A/B separation:
 *  - Path A items have storeId = null (master catalog / owner stock)
 *  - Path B items have a specific storeId
 *  - You cannot mix Path A and Path B items in the same cart
 */
const cartSlice = createSlice({
  name: 'cart',
  initialState: {
    items: [],        // { id, productId, productName, quantity, unitPrice, images, unit, storeId, storeName, sectionId }
    storeId: null,    // null = Path A, UUID = Path B
    storeName: null,
    sectionId: null,
  },
  reducers: {
    addToCart(state, action) {
      const item = action.payload;
      // Enforce Path A/B: can't mix store_id types
      if (state.items.length > 0 && state.storeId !== item.storeId) {
        // Clear cart if switching paths
        state.items = [];
      }
      state.storeId = item.storeId;
      state.storeName = item.storeName || null;
      state.sectionId = item.sectionId;

      const existing = state.items.find(
        (i) => i.productId === item.productId && i.variantId === item.variantId && i.storeId === item.storeId
      );
      if (existing) {
        existing.quantity += item.quantity || 1;
      } else {
        state.items.push({
          id: `${item.productId}_${item.variantId || 'default'}_${item.storeId || 'owner'}`,
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity || 1,
          unitPrice: item.unitPrice || 0,
          images: item.images || [],
          unit: item.unit || '',
          storeId: item.storeId,
          storeName: item.storeName || null,
          sectionId: item.sectionId,
          variantId: item.variantId || null,
        });
      }
    },
    updateQuantity(state, action) {
      const { id, quantity } = action.payload;
      const item = state.items.find((i) => i.id === id);
      if (item) {
        if (quantity <= 0) {
          state.items = state.items.filter((i) => i.id !== id);
        } else {
          item.quantity = quantity;
        }
      }
      if (state.items.length === 0) {
        state.storeId = null;
        state.storeName = null;
        state.sectionId = null;
      }
    },
    removeFromCart(state, action) {
      state.items = state.items.filter((i) => i.id !== action.payload);
      if (state.items.length === 0) {
        state.storeId = null;
        state.storeName = null;
        state.sectionId = null;
      }
    },
    clearCart(state) {
      state.items = [];
      state.storeId = null;
      state.storeName = null;
      state.sectionId = null;
    },
  },
});

// Selectors
export const selectCartItems = (state) => state.cart.items;
export const selectCartTotal = (state) =>
  state.cart.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
export const selectCartCount = (state) =>
  state.cart.items.reduce((sum, item) => sum + item.quantity, 0);
export const selectCartStoreId = (state) => state.cart.storeId;
export const selectCartSectionId = (state) => state.cart.sectionId;

export const { addToCart, updateQuantity, removeFromCart, clearCart } = cartSlice.actions;
export default cartSlice.reducer;
