import { cartAllowed, itemTypeOf, sellableType } from '../../lib/availability';
import { validateCartItems } from '../../lib/cartValidation';
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { clearAuth } from './authSlice';
import supabase from '../../lib/supabase';
import { fetchCatalogProducts } from '../../lib/productHelpers';
import { withTimeout } from '../../lib/fetchWithTimeout';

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
      const { data, error } = await withTimeout(supabase
        .from('cart_items')
        .select('*, product:products(name, images, section_id, stock_quantity, category:categories(item_type))')
        .eq('customer_id', userId)
        .order('updated_at', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false }));

      if (error) throw error;

      if (!data || data.length === 0) {
        return { items: [], storeId: null, storeName: null, sectionId: null, groupId: null, groupName: null };
      }

      // Fetch sections with group info to map accurately
      const { data: sectionRows } = await withTimeout(supabase
        .from('sections')
        .select('id, name, group_id, group:section_groups(id, name)'));

      const secMap = new Map();
      (sectionRows || []).forEach((s) => secMap.set(s.id, s));

      // Legacy duplicate rows contain cart snapshots. Keep the newest quantity.
      const uniqueItems = new Map();
      for (const row of data) {
        const itemType = row.product && itemTypeOf(row.product);
        if (!sellableType(itemType)) continue;
        const effSecId = row.section_id || row.product?.section_id;
        const secInfo = secMap.get(effSecId);
        const id = getItemId({ productId: row.product_id, variantId: row.variant_id, storeId: row.store_id });
        if (uniqueItems.has(id)) continue;
        uniqueItems.set(id, {
          id,
          productId: row.product_id,
          itemType,
          stock_quantity: row.store_id ? null : row.product.stock_quantity,
          productName: row.product?.name || 'Unknown Product',
          quantity: Number(row.quantity),
          unitPrice: Number(row.unit_price),
          images: row.product?.images || [],
          unit: row.unit || '',
          storeId: row.store_id,
          storeName: row.store_name,
          sectionId: effSecId,
          groupId: secInfo?.group_id || null,
          groupName: secInfo?.group?.name || null,
          variantId: row.variant_id,
        });
      }
      const items = [...uniqueItems.values()];

      const firstSecInfo = items[0]?.sectionId ? secMap.get(items[0].sectionId) : null;

      return {
        items,
        storeId: items[0]?.storeId || null,
        storeName: items[0]?.storeName || null,
        sectionId: items[0]?.sectionId || null,
        groupId: firstSecInfo?.group_id || null,
        groupName: firstSecInfo?.group?.name || null,
      };
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const addToCartWithSync = createAsyncThunk(
  'cart/addToCartWithSync',
  async ({ userId, item }, { dispatch, getState, rejectWithValue }) => {
    const id = getItemId(item);
    if (!cartAllowed(item, getState().cart.items)) return rejectWithValue('Cannot add this item or quantity.');
    const basket = () => getState().cart.items.filter(i => i.id !== id && i.productId === item.productId &&
      (i.storeId || null) === (item.storeId || null));
    const currentQuantity = () => getState().cart.items.find(i => i.id === id)?.quantity ?? 0;
    const check = await validateCartItems([...basket(), { ...item, id, quantity: currentQuantity() + (item.quantity ?? 1) }], item.storeId);
    item = { ...item, stock_quantity: check.limits[id] };
    if (!check.valid || !cartAllowed(item, getState().cart.items)) return rejectWithValue('Insufficient stock or unavailable product.');

    // If store switched, clear old store's items from DB
    const prevStoreId = getState().cart.storeId;
    const newStoreId = item.storeId || null;
    if (prevStoreId !== newStoreId && getState().cart.items.length > 0) {
      if (userId) {
        await supabase.from('cart_items').delete().eq('customer_id', userId);
      }
    }

    // If catalog group switched, clear old group items from DB
    const prevGroupId = getState().cart.groupId;
    const newGroupId = item.groupId || null;
    if (prevGroupId && newGroupId && prevGroupId !== newGroupId && getState().cart.items.length > 0) {
      if (userId) {
        await supabase.from('cart_items').delete().eq('customer_id', userId);
      }
    }

    // 1. Optimistic UI update
    dispatch(addToCart(item));

    if (!userId) return; // Allow anonymous cart if no user, though persistence won't happen

    const state = getState();
    const currentItem = state.cart.items.find((i) => i.id === getItemId(item));
    if (!currentItem) return;

    try {
      await enqueueCartSync(currentItem.id, async () => {
        const { error } = await supabase
          .from('cart_items')
          .upsert(
            {
              customer_id: userId,
              product_id: item.productId,
              variant_id: item.variantId || null,
              store_id: item.storeId || null,
              store_name: item.storeName || null,
              section_id: item.sectionId || null,
              quantity: currentItem.quantity,
              unit_price: item.unitPrice,
              unit: item.unit || '',
            },
            { onConflict: 'customer_id,product_id,variant_id,store_id' }
          );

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
    const item = state.cart.items.find((i) => i.id === id);
    if (!item) return;

    if (quantity > item.quantity) {
      const check = await validateCartItems(state.cart.items.map(row => row.id === id ? { ...row, quantity } : row), item.storeId);
      if (check.unavailableIds.includes(id) || getState().cart.items.find(row => row.id === id)?.quantity !== item.quantity)
        return rejectWithValue('Insufficient stock or quantity changed.');
    }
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
  async ({ userId, id, delta }, { dispatch, getState }) => {
    const state = getState();
    const item = state.cart.items.find((i) => i.id === id);
    if (!item) return;
    const newQuantity = item.quantity + delta;
    return dispatch(updateQuantityWithSync({ userId, id, quantity: newQuantity })).unwrap();
  }
);

export const removeFromCartWithSync = createAsyncThunk(
  'cart/removeFromCartWithSync',
  async ({ userId, itemId }, { dispatch, getState, rejectWithValue }) => {
    const state = getState();
    const item = state.cart.items.find((i) => i.id === itemId);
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
    const prevGroupId = state.cart.groupId;
    const prevGroupName = state.cart.groupName;

    dispatch(clearCart());
    if (!userId) return;
    try {
      await enqueueCartSync('global_clear', async () => {
        const { error } = await supabase.from('cart_items').delete().eq('customer_id', userId);
        if (error) throw error;
      });
    } catch (err) {
      dispatch(
        setCart({
          items: prevItems,
          storeId: prevStoreId,
          storeName: prevStoreName,
          sectionId: prevSectionId,
          groupId: prevGroupId,
          groupName: prevGroupName,
        })
      );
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
        isAdminStore: !state.cart.storeId,
      };

      const productIds = [...new Set(items.map((i) => i.productId))];

      const catalogProducts = await fetchCatalogProducts({
        storeContext,
        productIds,
      });

      const priceMap = new Map();
      catalogProducts.forEach((p) => {
        if (p.variants && p.variants.length > 0) {
          p.variants.forEach((v) => {
            priceMap.set(`${p.id}_${v.id}`, parseFloat(v.price));
          });
        }
        priceMap.set(`${p.id}_default`, parseFloat(p.price));
      });

      const updates = [];
      let changes = false;

      items.forEach((item) => {
        const key = `${item.productId}_${item.variantId || 'default'}`;
        const latestPrice = priceMap.get(key);

        if (Number.isFinite(latestPrice) && latestPrice !== item.unitPrice) {
          changes = true;
          updates.push({ id: item.id, newPrice: latestPrice });
        }
      });

      for (const update of updates) {
        const item = items.find((entry) => entry.id === update.id);
        if (!item) continue;
        if (userId) {
          await enqueueCartSync(item.id, async () => {
            let query = supabase.from('cart_items')
              .update({ unit_price: update.newPrice })
              .eq('customer_id', userId).eq('product_id', item.productId);
            query = item.variantId ? query.eq('variant_id', item.variantId) : query.is('variant_id', null);
            query = item.storeId ? query.eq('store_id', item.storeId) : query.is('store_id', null);
            const { error } = await query;
            if (error) throw error;
          });
        }
        dispatch(updatePrices([update]));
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
    fetchRequestId: null,
    loading: false,
    error: null,
    items: [], // { id, productId, productName, quantity, unitPrice, images, unit, storeId, storeName, sectionId, groupId, groupName, variantId, itemType }
    storeId: null, // null = Path A, UUID = Path B
    storeName: null,
    groupId: null, // Catalog group UUID
    groupName: null, // Catalog group name
    sectionId: null, // Initial section ID
  },
  reducers: {
    setCart(state, action) {
      const { items, storeId, storeName, sectionId, groupId, groupName } = action.payload;
      state.items = (items || []).filter(i => sellableType(itemTypeOf(i)));
      state.storeId = storeId || null;
      state.storeName = storeName || null;
      state.sectionId = sectionId || null;
      state.groupId = groupId || null;
      state.groupName = groupName || null;
    },
    addToCart(state, action) {
      const item = action.payload;
      if (!cartAllowed(item, state.items)) {
        return; // Services cannot enter the cart
      }

      // Enforce Path A/B: can't mix store_id types
      if (state.items.length > 0 && state.storeId !== (item.storeId || null)) {
        state.items = [];
      }

      // Enforce Group consistency: can't mix catalog groups
      if (state.items.length > 0 && state.groupId && item.groupId && state.groupId !== item.groupId) {
        state.items = [];
      }

      state.storeId = item.storeId || null;
      state.storeName = item.storeName || null;
      state.groupId = item.groupId || state.groupId || null;
      state.groupName = item.groupName || state.groupName || null;

      // Do NOT overwrite cart.sectionId on every item!
      if (!state.sectionId) {
        state.sectionId = item.sectionId || null;
      }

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
          storeId: item.storeId || null,
          storeName: item.storeName || null,
          sectionId: item.sectionId,
          groupId: item.groupId || null,
          groupName: item.groupName || null,
          variantId: item.variantId || null,
          itemType: itemTypeOf(item),
          stock_quantity: item.stock_quantity,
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
        state.groupId = null;
        state.groupName = null;
        state.sectionId = null;
      }
    },
    updatePrices(state, action) {
      const updates = action.payload; // [{ id, newPrice }]
      updates.forEach((u) => {
        const item = state.items.find((i) => i.id === u.id);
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
        state.groupId = null;
        state.groupName = null;
        state.sectionId = null;
      }
    },
    clearCart(state) {
      state.items = [];
      state.storeId = null;
      state.storeName = null;
      state.groupId = null;
      state.groupName = null;
      state.sectionId = null;
    },
    removeUnavailableItems(state, action) {
      const unavailableIds = action.payload; // array of item IDs to remove
      state.items = state.items.filter((i) => !unavailableIds.includes(i.id));
      if (state.items.length === 0) {
        state.storeId = null;
        state.storeName = null;
        state.groupId = null;
        state.groupName = null;
        state.sectionId = null;
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCart.pending, (state, action) => {
        state.fetchRequestId = action.meta.requestId;
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchCart.fulfilled, (state, action) => {
        if (state.fetchRequestId !== action.meta.requestId) return;
        state.fetchRequestId = null;
        state.loading = false;
        state.items = action.payload.items;
        state.storeId = action.payload.storeId;
        state.storeName = action.payload.storeName;
        state.sectionId = action.payload.sectionId;
        state.groupId = action.payload.groupId;
        state.groupName = action.payload.groupName;
      })
      .addCase(fetchCart.rejected, (state, action) => {
        if (state.fetchRequestId !== action.meta.requestId) return;
        state.fetchRequestId = null;
        state.loading = false;
        state.error = 'Could not refresh your cart. Try again.';
      })
      .addCase(clearAuth, (state) => {
        state.fetchRequestId = null;
        state.loading = false;
        state.error = null;
        state.items = [];
        state.storeId = null;
        state.storeName = null;
        state.groupId = null;
        state.groupName = null;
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
export const selectCartStoreName = (state) => state.cart.storeName;
export const selectCartSectionId = (state) => state.cart.sectionId;
export const selectCartGroupId = (state) => state.cart.groupId;
export const selectCartGroupName = (state) => state.cart.groupName;

export const {
  setCart,
  addToCart,
  updateQuantity,
  removeFromCart,
  clearCart,
  removeUnavailableItems,
  updatePrices,
} = cartSlice.actions;

export default cartSlice.reducer;
