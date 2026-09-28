import { createSlice, createAsyncThunk, createSelector } from '@reduxjs/toolkit';
import supabase from '../../lib/supabase';
import { clearAuth } from './authSlice';

export const fetchWishlist = createAsyncThunk(
  'wishlist/fetchWishlist',
  async (userId, { rejectWithValue }) => {
    try {
      const { data, error } = await supabase
        .from('wishlists')
        .select('product_id')
        .eq('customer_id', userId);
      
      if (error) throw error;
      return data.map((row) => row.product_id);
    } catch (err) {
      console.error('[Wishlist] fetchWishlist error:', err.message);
      return rejectWithValue(err.message);
    }
  }
);

export const toggleWishlist = createAsyncThunk(
  'wishlist/toggleWishlist',
  async ({ userId, productId }, { getState, rejectWithValue }) => {
    const state = getState();
    const isWishlisted = state.wishlist.ids.includes(productId);

    if (isWishlisted) {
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
      try {
        // Use upsert to handle edge cases where the row already exists in DB
        // but wasn't in the local state (e.g. race conditions)
        const { error } = await supabase
          .from('wishlists')
          .upsert(
            { customer_id: userId, product_id: productId },
            { onConflict: 'customer_id, product_id' }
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
    loading: false,
    hasFetched: false,   // Tracks whether we've loaded from DB at least once
    syncing: {},
    error: null,
    currentRequestId: null,
  },
  reducers: {},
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
        
        const syncingIds = Object.keys(state.syncing);
        const serverSet = new Set(action.payload);
        
        let nextIds;
        
        // Merge strategy: avoid trusting a plain "0 rows returned" as absolute truth if we have local items
        if (action.payload.length === 0 && state.ids.length > 0) {
          nextIds = new Set(state.ids);
        } else {
          // Use server truth as base
          nextIds = new Set(action.payload);
          
          // Preserve optimistic additions (in syncing and in current state)
          for (const sid of syncingIds) {
            if (state.ids.includes(sid) && !serverSet.has(sid)) {
              nextIds.add(sid);
            }
          }
        }
        
        // Apply optimistic removals (in syncing but NOT in current state)
        for (const sid of syncingIds) {
          if (!state.ids.includes(sid)) {
            nextIds.delete(sid);
          }
        }
        
        state.ids = Array.from(nextIds);
      })
      .addCase(fetchWishlist.rejected, (state, action) => {
        if (state.currentRequestId && state.currentRequestId !== action.meta.requestId) {
          return;
        }
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(toggleWishlist.pending, (state, action) => {
        const { productId } = action.meta.arg;
        state.syncing[productId] = true;
        
        // Optimistic UI update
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
        state.loading = false;
        state.hasFetched = false;
        state.syncing = {};
        state.error = null;
        state.currentRequestId = null;
      });
  },
});

export const selectWishlistIds = (state) => state.wishlist.ids;

export const selectWishlistIdSet = createSelector(
  [selectWishlistIds],
  (ids) => new Set(ids)
);

export const selectIsWishlisted = (productId) => (state) => state.wishlist.ids.includes(productId);
export const selectWishlistSyncing = (state) => state.wishlist.syncing;
export const selectWishlistLoading = (state) => state.wishlist.loading;
export const selectWishlistHasFetched = (state) => state.wishlist.hasFetched;

export default wishlistSlice.reducer;
