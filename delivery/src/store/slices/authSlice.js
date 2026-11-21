import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import supabase from '../../lib/supabase';

async function readProfile(userId) {
  const { data, error } = await supabase.from('users').select('*').eq('id', userId).single();
  if (error) throw error;
  return data;
}

async function readDeliveryPartner(userId) {
  const { data, error } = await supabase.from('delivery_partners').select('*')
    .eq('user_id', userId).limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

export const fetchDeliveryPartner = createAsyncThunk('auth/fetchDeliveryPartner', readDeliveryPartner);
export const fetchDeliveryAccount = createAsyncThunk('auth/fetchDeliveryAccount', async (userId) => {
  const [profile, deliveryPartner] = await Promise.all([readProfile(userId), readDeliveryPartner(userId)]);
  if (!profile) throw new Error('The account profile is unavailable.');
  return { profile, deliveryPartner };
});

const initialState = {
  session: null,
  user: null,
  profile: null,
  deliveryPartner: null,
  loading: true,
  error: null,
  requestId: null,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setSession(state, action) {
      const session = action.payload;
      const user = session?.user ?? null;
      if (state.user?.id !== user?.id) {
        return { ...initialState, session, user, loading: Boolean(user) };
      }
      state.session = session;
      state.user = user;
      if (!user) state.loading = false;
    },
  },
  extraReducers: (builder) => builder
    .addCase(fetchDeliveryAccount.pending, (state, action) => {
      state.loading = true;
      state.error = null;
      state.requestId = action.meta.requestId;
    })
    .addCase(fetchDeliveryAccount.fulfilled, (state, action) => {
      if (state.requestId !== action.meta.requestId) return;
      Object.assign(state, action.payload, { loading: false, requestId: null });
    })
    .addCase(fetchDeliveryAccount.rejected, (state, action) => {
      if (state.requestId !== action.meta.requestId) return;
      state.loading = false;
      state.error = 'Could not load your delivery account.';
      state.requestId = null;
    })
    .addCase(fetchDeliveryPartner.fulfilled, (state, action) => {
      if (state.user?.id === action.meta.arg) state.deliveryPartner = action.payload;
    }),
});

export const { setSession } = authSlice.actions;
export default authSlice.reducer;
