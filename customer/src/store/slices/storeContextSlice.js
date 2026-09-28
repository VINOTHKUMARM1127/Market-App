import { createSlice, createAsyncThunk, createSelector } from '@reduxjs/toolkit';
import { clearAuth } from './authSlice';
import supabase from '../../lib/supabase';

// Fetch the Admin Store ID to use as the default
export const fetchAdminStoreInfo = createAsyncThunk(
  'storeContext/fetchAdminStoreInfo',
  async (_, { rejectWithValue }) => {
    try {
      const { data, error } = await supabase.rpc('get_admin_store_id');
      if (error) throw error;
      return { id: data };
    } catch (error) {
      console.error('Error fetching admin store ID:', error);
      return rejectWithValue(error.message);
    }
  }
);

const initialState = {
  selectedStore: null, // null means Admin Store is selected
  adminStoreId: null,
  adminStoreName: 'Admin Store',
  loading: false,
};

const storeContextSlice = createSlice({
  name: 'storeContext',
  initialState,
  reducers: {
    selectStore(state, action) {
      // action.payload: { id, name, sectionId }
      state.selectedStore = action.payload;
    },
    resetToAdminStore(state) {
      state.selectedStore = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchAdminStoreInfo.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchAdminStoreInfo.fulfilled, (state, action) => {
        state.loading = false;
        state.adminStoreId = action.payload.id;
      })
      .addCase(fetchAdminStoreInfo.rejected, (state) => {
        state.loading = false;
      })
      // Clear store context on logout
      .addCase(clearAuth, (state) => {
        state.selectedStore = null;
      });
  },
});

export const { selectStore, resetToAdminStore } = storeContextSlice.actions;

const selectSelectedStore = (state) => state.storeContext.selectedStore;
const selectAdminStoreId = (state) => state.storeContext.adminStoreId;
const selectAdminStoreName = (state) => state.storeContext.adminStoreName;

export const selectActiveStore = createSelector(
  [selectSelectedStore, selectAdminStoreId, selectAdminStoreName],
  (selectedStore, adminStoreId, adminStoreName) => {
    if (selectedStore) {
      return {
        id: selectedStore.id,
        name: selectedStore.name,
        sectionId: selectedStore.sectionId,
        isAdminStore: false,
      };
    }
    return {
      id: adminStoreId,
      name: adminStoreName,
      sectionId: null,
      isAdminStore: true,
    };
  }
);

export default storeContextSlice.reducer;
