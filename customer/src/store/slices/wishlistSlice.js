import { createSlice, createAsyncThunk, createSelector } from '@reduxjs/toolkit';
import supabase from '../../lib/supabase';
import { clearAuth } from './authSlice';
import { withTimeout } from '../../lib/fetchWithTimeout';

export const fetchWishlist = createAsyncThunk(
  'wishlist/fetchWishlist',
  async (userId, { rejectWithValue }) => {
    try {
      const { data, error } = await withTimeout(supabase
        .from('wishlists')
        .select('product_id, product:products(id, is_active)')
        .eq('customer_id', userId));
      
      if (error) throw error;
      
      const aliveIds = [];
      const deadIds = [];

      data.forEach(row => {
        if (row.product && row.product.is_active === true) {
          aliveIds.push(row.product_id);
        } else if (row.product && row.product.is_active === false) {
          deadIds.push(row.product_id);
        } else {
          // product is null or undefined (e.g. query issue or deleted product)
          aliveIds.push(row.product_id);
        }
      });

      if (deadIds.length > 0) {
        const { error: deleteError } = await supabase
          .from('wishlists')
          .delete()
          .eq('customer_id', userId)
          .in('product_id', deadIds);
        
        if (deleteError) {
          console.error('[Wishlist] fetchWishlist delete dead products error:', deleteError.message);
          // Keep going, don't throw
        }
      }

      return { ids: aliveIds, unlistedIds: deadIds };
    } catch (err) {
      console.error('[Wishlist] fetchWishlist error:', err.message);
      return rejectWithValue(err.message);
    }
  }
);

export const toggleWishlist = createAsyncThunk(
  'wishlist/toggleWishlist',
  async ({ userId, productId, wasWishlisted }, { rejectWithValue }) => {
    // wasWishlisted is captured BEFORE the optimistic update in the pending reducer.
    // This ensures the DB operation matches the user's intent, not the post-update state.

    if (wasWishlisted) {
      // User intends to REMOVE
      try {
        const { error } = await supabase
          .from('wishlists')
          .delete()
          .eq('customer_id', userId)
          .eq('product_id', productId);
        if (error) throw error;
        return { productId, action: 'removed' };
      } catch (err) {
        console.error('[Wishlist] remove error:', err.message);
        return rejectWithValue({ productId, error: err.message, revert: 'add' });
      }
    } else {
      // User intends to ADD
      try {
        // Use upsert to handle edge cases where the row already exists in DB
        // but wasn't in the local state (e.g. race conditions)
        const { error } = await supabase
          .from('wishlists')
          .upsert(
            { customer_id: userId, product_id: productId },
            { onConflict: 'customer_id,product_id' }
          );
        if (error) throw error;
        return { productId, action: 'added' };
      } catch (err) {
        console.error('[Wishlist] insert error:', err.message);
        return rejectWithValue({ productId, error: err.message, revert: 'remove' });
      }
    }
  }
);

const wishlistSlice = createSlice({
  name: 'wishlist',
  initialState: {
    ids: [],
    removedIds: [],       // Only for truly inactive (is_active=false) products
    loading: false,
    hasFetched: false,    // Tracks whether we've loaded from DB at least once
    syncing: {},          // { [productId]: true } — products with in-flight DB ops
    error: null,
    currentRequestId: null,
  },
  reducers: {
    clearRemovedIds(state) {
      state.removedIds = [];
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchWishlist.pending, (state, action) => {
        state.loading = true;
        state.error = null;
        state.currentRequestId = action.meta.requestId;
      })
      .addCase(fetchWishlist.fulfilled, (state, action) => {
        // Ignore outdated responses (race condition protection)
        if (state.currentRequestId && state.currentRequestId !== action.meta.requestId) {
          return;
        }
        
        state.loading = false;
        state.hasFetched = true;
        
        const serverIds = new Set(action.payload.ids);
        const unlistedIds = action.payload.unlistedIds;
        
        // Start from server truth
        let nextIds = new Set(serverIds);
        
        // Preserve optimistic changes for products that are still syncing
        const syncingIds = Object.keys(state.syncing);
        for (const sid of syncingIds) {
          const isInLocalState = state.ids.includes(sid);
          if (isInLocalState) {
            // Syncing + in local state = optimistic add in progress → keep it
            nextIds.add(sid);
          } else {
            // Syncing + NOT in local state = optimistic remove in progress → keep it removed
            nextIds.delete(sid);
          }
        }
        
        state.ids = Array.from(nextIds);
        
        // Only populate removedIds for genuinely inactive products (is_active = false)
        if (unlistedIds && unlistedIds.length > 0) {
          state.removedIds = Array.from(new Set([...state.removedIds, ...unlistedIds]));
        }
      })
      .addCase(fetchWishlist.rejected, (state, action) => {
        if (state.currentRequestId && state.currentRequestId !== action.meta.requestId) {
          return;
        }
        // Always clear loading so the page doesn't spin forever
        state.loading = false;
        state.hasFetched = true;
        state.error = action.payload;
      })
      .addCase(toggleWishlist.pending, (state, action) => {
        const { productId } = action.meta.arg;

        // Guard: if already syncing this product, don't do another optimistic flip
        if (state.syncing[productId]) {
          return;
        }

        state.syncing[productId] = true;
        
        // Optimistic UI update — the DB decision uses wasWishlisted from args,
        // which was captured BEFORE this reducer runs.
        const isCurrentlyWishlisted = state.ids.includes(productId);
        if (isCurrentlyWishlisted) {
          state.ids = state.ids.filter((id) => id !== productId);
        } else {
          state.ids.push(productId);
        }
      })
      .addCase(toggleWishlist.fulfilled, (state, action) => {
        const { productId } = action.meta.arg;
        delete state.syncing[productId];
      })
      .addCase(toggleWishlist.rejected, (state, action) => {
        const { productId, revert } = action.payload || {};
        const pid = productId || action.meta.arg.productId;
        delete state.syncing[pid];
        
        // Revert optimistic update
        if (revert === 'add' && !state.ids.includes(pid)) {
          state.ids.push(pid);
        } else if (revert === 'remove') {
          state.ids = state.ids.filter((id) => id !== pid);
        }
      })
      .addCase(clearAuth, (state) => {
        state.ids = [];
        state.removedIds = [];
        state.loading = false;
        state.hasFetched = false;
        state.syncing = {};
        state.error = null;
        state.currentRequestId = null;
      });
  },
});

export const { clearRemovedIds } = wishlistSlice.actions;

export const selectWishlistIds = (state) => state.wishlist.ids;
export const selectWishlistRemovedIds = (state) => state.wishlist.removedIds;

export const selectWishlistIdSet = createSelector(
  [selectWishlistIds],
  (ids) => new Set(ids)
);

export const selectIsWishlisted = (productId) => (state) => state.wishlist.ids.includes(productId);
export const selectWishlistSyncing = (state) => state.wishlist.syncing;
export const selectWishlistLoading = (state) => state.wishlist.loading;
export const selectWishlistHasFetched = (state) => state.wishlist.hasFetched;

export default wishlistSlice.reducer;
