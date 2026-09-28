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

const authSlice = createSlice({
  name: 'auth',
  initialState: {
    session: null,
    user: null,            // auth.users object
    profile: null,         // public.users row
    deliveryPartner: null, // delivery_partners row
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
    setDeliveryPartner(state, action) {
      state.deliveryPartner = action.payload;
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
      state.deliveryPartner = null;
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
      .addCase(fetchDeliveryPartner.fulfilled, (state, action) => {
        state.deliveryPartner = action.payload;
      })

  },
});

export const {
  setSession, setProfile, setDeliveryPartner,
  setTargetRole, setLoading, clearAuth,
} = authSlice.actions;
export default authSlice.reducer;
