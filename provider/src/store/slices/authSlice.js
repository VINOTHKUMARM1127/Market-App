import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import supabase from '../../lib/supabase';

// Fetch user profile from public.users
export const fetchProfile = createAsyncThunk(
  'auth/fetchProfile',
  async (userId) => {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', userId)
      .single();
    if (error) throw error;
    return data;
  }
);

// Fetch store for this owner (if any)
export const fetchStore = createAsyncThunk(
  'auth/fetchStore',
  async (userId) => {
    const { data } = await supabase
      .from('stores')
      .select('*')
      .eq('owner_id', userId)
      .limit(1)
      .maybeSingle();
    return data; // null if no store
  }
);

// Fetch delivery partner profile for this user (if any)
export const fetchDeliveryPartner = createAsyncThunk(
  'auth/fetchDeliveryPartner',
  async (userId) => {
    const { data } = await supabase
      .from('delivery_partners')
      .select('*')
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle();
    return data; // null if no partner profile
  }
);

// Fetch service provider profile for this user (if any)
export const fetchServiceProvider = createAsyncThunk(
  'auth/fetchServiceProvider',
  async (userId) => {
    const { data } = await supabase
      .from('service_providers')
      .select('*')
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle();
    return data; // null if no provider profile
  }
);

const authSlice = createSlice({
  name: 'auth',
  initialState: {
    session: null,
    user: null,            // auth.users object
    profile: null,         // public.users row
    store: null,           // stores row (for store_owner)
    deliveryPartner: null, // delivery_partners row
    serviceProvider: null, // service_providers row
    targetRole: null,      // explicit role selection during onboarding
    loading: true,
    error: null,
  },
  reducers: {
    setSession(state, action) {
      state.session = action.payload;
      state.user = action.payload?.user ?? null;
    },
    setProfile(state, action) {
      state.profile = action.payload;
    },
    setStore(state, action) {
      state.store = action.payload;
    },
    setDeliveryPartner(state, action) {
      state.deliveryPartner = action.payload;
    },
    setServiceProvider(state, action) {
      state.serviceProvider = action.payload;
    },
    setTargetRole(state, action) {
      state.targetRole = action.payload;
    },
    setLoading(state, action) {
      state.loading = action.payload;
    },
    clearAuth(state) {
      state.session = null;
      state.user = null;
      state.profile = null;
      state.store = null;
      state.deliveryPartner = null;
      state.serviceProvider = null;
      state.targetRole = null;
      state.loading = false;
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchProfile.fulfilled, (state, action) => {
        state.profile = action.payload;
      })
      .addCase(fetchProfile.rejected, (state, action) => {
        state.error = action.error.message;
      })
      .addCase(fetchStore.fulfilled, (state, action) => {
        state.store = action.payload;
      })
      .addCase(fetchDeliveryPartner.fulfilled, (state, action) => {
        state.deliveryPartner = action.payload;
      })
      .addCase(fetchServiceProvider.fulfilled, (state, action) => {
        state.serviceProvider = action.payload;
      });
  },
});

export const {
  setSession, setProfile, setStore, setDeliveryPartner,
  setServiceProvider, setTargetRole, setLoading, clearAuth,
} = authSlice.actions;
export default authSlice.reducer;
