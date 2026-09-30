import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { clearAuth } from './authSlice';
import supabase from '../../lib/supabase';
import { fetchCatalogProducts } from '../../lib/productHelpers';

// Helper function to calculate item ID
const getItemId = (item) => `${item.productId}_${item.variantId || 'default'}_${item.storeId || 'owner'}`;

// Module-level write queue to serialize DB writes per cart item
const cartSyncQueue = new Map(); // itemId -> Promise

function enqueueCartSync(itemId, syncFn) {
  const prev = cartSyncQueue.get(itemId) || Promise.resolve();
  const next = prev.then(syncFn, syncFn); // always chain, even on error
  cartSyncQueue.set(itemId, next);
  return next;
}

export const fetchCart = createAsyncThunk(
  'cart/fetchCart',
  async (userId, { rejectWithValue }) => {
    try {
      const { data, error } = await supabase
        .from('cart_items')
        .select('*, product:products(name, images)')
        .eq('customer_id', userId);

      if (error) throw error;

      if (!data || data.length === 0) {
        return { items: [], storeId: null, storeName: null, sectionId: null };
      }

      // Map DB data to Redux state format
      const items = data.map((row) => ({
        id: getItemId({
          productId: row.product_id,
          variantId: row.variant_id,
          storeId: row.store_id
        }),
        productId: row.product_id,
        productName: row.product?.name || 'Unknown Product',
        quantity: Number(row.quantity),
        unitPrice: Number(row.unit_price),
        images: row.product?.images || [],
        unit: row.unit || '',
        storeId: row.store_id,
        storeName: row.store_name,
        sectionId: row.section_id,
        variantId: row.variant_id,
      }));

      // Assume all items in a valid cart have the same storeId/sectionId
      return {
        items,
        storeId: items[0].storeId,
        storeName: items[0].storeName,
        sectionId: items[0].sectionId,
      };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const addToCartWithSync = createAsyncThunk(
  'cart/addToCartWithSync',
  async ({ userId, item }, { dispatch, getState, rejectWithValue }) => {
    // If store switched, clear old store's items from DB
    const prevStoreId = getState().cart.storeId;
    const newStoreId = item.storeId || null;
    if (prevStoreId !== newStoreId && getState().cart.items.length > 0) {
      if (userId) {
        await supabase.from('cart_items').delete().eq('customer_id', userId);
      }
    }

    // 1. Optimistic UI update
    dispatch(addToCart(item));

    if (!userId) return; // Allow anonymous cart if no user, though persistence won't happen

    const state = getState();
    // Get the exact item state after it was added to redux
    const currentItem = state.cart.items.find(i => i.id === getItemId(item));
    
    // Check if we need to clear other store items in DB because of Path A/B switch
    // If the cart was cleared by addToCart (because storeId changed), we should clear the DB too.
    // For simplicity, we just UPSERT the new item. A more robust implementation would clear old DB cart.
    
    try {
      await enqueueCartSync(currentItem.id, async () => {
        const { error } = await supabase
          .from('cart_items')
          .upsert({
            customer_id: userId,
            product_id: item.productId,
            variant_id: item.variantId || null,
            store_id: item.storeId || null,
            store_name: item.storeName || null,
            section_id: item.sectionId || null,
            quantity: currentItem.quantity,
            unit_price: item.unitPrice,
            unit: item.unit || '',
          }, { onConflict: 'customer_id,product_id,variant_id,store_id' });

        if (error) throw error;
      });
    } catch (err) {
      // Revert optimistic update
      dispatch(removeFromCart(currentItem.id));
      return rejectWithValue(err.message);
    }
  }
);

export const updateQuantityWithSync = createAsyncThunk(
  'cart/updateQuantityWithSync',
  async ({ userId, id, quantity }, { dispatch, getState, rejectWithValue }) => {
    const state = getState();
    const item = state.cart.items.find(i => i.id === id);
    if (!item) return;

    // Optimistic UI update
    dispatch(updateQuantity({ id, quantity }));

    if (!userId) return;

    try {
      await enqueueCartSync(id, async () => {
        if (quantity <= 0) {
          // Delete from DB
          let query = supabase.from('cart_items').delete().eq('customer_id', userId).eq('product_id', item.productId);
          if (item.variantId) query = query.eq('variant_id', item.variantId);
          else query = query.is('variant_id', null);
          if (item.storeId) query = query.eq('store_id', item.storeId);
          else query = query.is('store_id', null);

          const { error } = await query;
          if (error) throw error;
        } else {
          // Update in DB
          let query = supabase.from('cart_items').update({ quantity }).eq('customer_id', userId).eq('product_id', item.productId);
          if (item.variantId) query = query.eq('variant_id', item.variantId);
          else query = query.is('variant_id', null);
          if (item.storeId) query = query.eq('store_id', item.storeId);
          else query = query.is('store_id', null);
          
          const { error } = await query;
          if (error) throw error;
        }
      });
    } catch (err) {
      // Revert optimistic update
      dispatch(updateQuantity({ id, quantity: item.quantity }));
      return rejectWithValue(err.message);
    }
  }
);

export const adjustQuantityWithSync = createAsyncThunk(
  'cart/adjustQuantityWithSync',
  async ({ userId, id, delta }, { dispatch, getState, rejectWithValue }) => {
    const state = getState();
    const item = state.cart.items.find(i => i.id === id);
    if (!item) return;
    const newQuantity = item.quantity + delta;
    return dispatch(updateQuantityWithSync({ userId, id, quantity: newQuantity }));
  }
);

export const removeFromCartWithSync = createAsyncThunk(
  'cart/removeFromCartWithSync',
  async ({ userId, itemId }, { dispatch, getState, rejectWithValue }) => {
    const state = getState();
    const item = state.cart.items.find(i => i.id === itemId);
    if (!item) return;

    dispatch(removeFromCart(itemId));

    if (!userId) return;

    try {
      await enqueueCartSync(itemId, async () => {
        let query = supabase.from('cart_items').delete().eq('customer_id', userId).eq('product_id', item.productId);
        if (item.variantId) query = query.eq('variant_id', item.variantId);
        else query = query.is('variant_id', null);
        if (item.storeId) query = query.eq('store_id', item.storeId);
        else query = query.is('store_id', null);

        const { error } = await query;
        if (error) throw error;
      });
    } catch (err) {
      // Revert optimistic update
      dispatch(addToCart(item));
      return rejectWithValue(err.message);
    }
  }
);

export const clearCartWithSync = createAsyncThunk(
  'cart/clearCartWithSync',
  async (userId, { dispatch, getState, rejectWithValue }) => {
    const state = getState();
    const prevItems = state.cart.items;
    const prevStoreId = state.cart.storeId;
    const prevStoreName = state.cart.storeName;
    const prevSectionId = state.cart.sectionId;

    dispatch(clearCart());
    if (!userId) return;
    try {
      await enqueueCartSync('global_clear', async () => {
        const { error } = await supabase.from('cart_items').delete().eq('customer_id', userId);
        if (error) throw error;
      });
    } catch (err) {
      dispatch(setCart({ items: prevItems, storeId: prevStoreId, storeName: prevStoreName, sectionId: prevSectionId }));
      return rejectWithValue(err.message);
    }
  }
);


export const syncCartPrices = createAsyncThunk(
  'cart/syncCartPrices',
  async (userId, { dispatch, getState, rejectWithValue }) => {
    const state = getState();
    const items = state.cart.items;
    if (items.length === 0) return { changes: false };

    try {
      const storeContext = { 
        id: state.cart.storeId, 
        isAdminStore: !state.cart.storeId 
      };
      
      const productIds = [...new Set(items.map(i => i.productId))];
      
      const prods = await fetchCatalogProducts({
        storeContext,
        productIds
      });

      let changes = false;
      const updates = [];
      
      items.forEach(item => {
        const prod = prods.find(p => p.id === item.productId);
        if (!prod) return;
         
        let newPrice = item.unitPrice;
        if (storeContext.isAdminStore) {
          const variant = prod.variants?.find(v => v.id === item.variantId);
          if (variant) {
            newPrice = variant.price;
          }
        } else {
          newPrice = prod.price;
        }

        if (newPrice !== null && newPrice !== item.unitPrice) {
          updates.push({ id: item.id, newPrice });
          changes = true;
        }
      });

      if (changes) {
        dispatch(cartSlice.actions.updatePrices(updates));
        
        if (userId) {
          for (const update of updates) {
            const item = items.find(i => i.id === update.id);
            await enqueueCartSync(`price_${update.id}`, async () => {
              let query = supabase.from('cart_items').update({ unit_price: update.newPrice }).eq('customer_id', userId).eq('product_id', item.productId);
              if (item.variantId) query = query.eq('variant_id', item.variantId);
              else query = query.is('variant_id', null);
              if (item.storeId) query = query.eq('store_id', item.storeId);
              else query = query.is('store_id', null);
              await query;
            });
          }
        }
      }

      return { changes };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);


const cartSlice = createSlice({
  name: 'cart',
  initialState: {
    items: [],        // { id, productId, productName, quantity, unitPrice, images, unit, storeId, storeName, sectionId, variantId }
    storeId: null,    // null = Path A, UUID = Path B
    storeName: null,
    sectionId: null,
  },
  reducers: {
    setCart(state, action) {
      const { items, storeId, storeName, sectionId } = action.payload;
      state.items = items || [];
      state.storeId = storeId || null;
      state.storeName = storeName || null;
      state.sectionId = sectionId || null;
    },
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

      const id = getItemId(item);
      const existing = state.items.find((i) => i.id === id);
      
      if (existing) {
        existing.quantity += item.quantity || 1;
      } else {
        state.items.push({
          id,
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
    updatePrices(state, action) {
      const updates = action.payload; // [{ id, newPrice }]
      updates.forEach(u => {
        const item = state.items.find(i => i.id === u.id);
        if (item) {
          item.unitPrice = u.newPrice;
        }
      });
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
    removeUnavailableItems(state, action) {
      const unavailableIds = action.payload; // array of item IDs to remove
      state.items = state.items.filter((i) => !unavailableIds.includes(i.id));
      if (state.items.length === 0) {
        state.storeId = null;
        state.storeName = null;
        state.sectionId = null;
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCart.fulfilled, (state, action) => {
        state.items = action.payload.items;
        state.storeId = action.payload.storeId;
        state.storeName = action.payload.storeName;
        state.sectionId = action.payload.sectionId;
      })
      .addCase(clearAuth, (state) => {
        state.items = [];
        state.storeId = null;
        state.storeName = null;
        state.sectionId = null;
      });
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

export const { setCart, addToCart, updateQuantity, removeFromCart, clearCart, removeUnavailableItems, updatePrices } = cartSlice.actions;
export default cartSlice.reducer;
