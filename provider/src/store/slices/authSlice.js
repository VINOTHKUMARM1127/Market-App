import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import supabase from '../../lib/supabase';
import { withTimeout } from '../../lib/fetchWithTimeout';

async function readRow(query) {
  const { data, error } = await withTimeout(query);
  if (error) throw error;
  return data;
}

const loadProfile = (userId) => readRow(supabase.from('users').select('*').eq('id', userId).maybeSingle());
const loadStore = (userId) => readRow(supabase.from('stores').select('*').eq('owner_id', userId).limit(1).maybeSingle());
const loadServiceProvider = (userId) => readRow(supabase.from('service_providers')
  .select('*, service_provider_categories(category_id)').eq('user_id', userId).limit(1).maybeSingle());

export const fetchStore = createAsyncThunk('auth/fetchStore', loadStore);
export const fetchServiceProvider = createAsyncThunk('auth/fetchServiceProvider', loadServiceProvider);
export const fetchAccount = createAsyncThunk('auth/fetchAccount', async (userId) => {
  const [profile, store, serviceProvider] = await Promise.all([
    loadProfile(userId), loadStore(userId), loadServiceProvider(userId),
  ]);
  if (!profile) throw new Error('Your provider profile is unavailable. Try again after confirming your email.');
  return { profile, store, serviceProvider };
});

const initialState = {
  session: null,
  user: null,
  profile: null,
  store: null,
  serviceProvider: null,
  loading: true,
  error: null,
  requestId: null,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setSession(state, action) {
      const user = action.payload?.user ?? null;
      if (state.user?.id !== user?.id) {
        state.profile = null;
        state.store = null;
        state.serviceProvider = null;
        state.error = null;
        state.requestId = null;
        state.loading = Boolean(user);
      }
      if (!user) state.loading = false;
      state.session = action.payload;
      state.user = user;
    },
  },
  extraReducers: (builder) => builder
    .addCase(fetchAccount.pending, (state, action) => {
      if (state.user?.id !== action.meta.arg) return;
      state.loading = true;
      state.error = null;
      state.requestId = action.meta.requestId;
    })
    .addCase(fetchAccount.fulfilled, (state, action) => {
      if (state.requestId !== action.meta.requestId) return;
      Object.assign(state, action.payload, { loading: false, requestId: null });
    })
    .addCase(fetchAccount.rejected, (state, action) => {
      if (state.requestId !== action.meta.requestId) return;
      state.loading = false;
      state.requestId = null;
      state.error = action.error.message || 'Unable to load your account.';
    })
    .addCase(fetchStore.fulfilled, (state, action) => {
      if (state.user?.id === action.meta.arg) state.store = action.payload;
    })
    .addCase(fetchServiceProvider.fulfilled, (state, action) => {
      if (state.user?.id === action.meta.arg) state.serviceProvider = action.payload;
    }),
});

export const { setSession } = authSlice.actions;
export default authSlice.reducer;
