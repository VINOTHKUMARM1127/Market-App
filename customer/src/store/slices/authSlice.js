import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import supabase from '../../lib/supabase';
import { withTimeout } from '../../lib/fetchWithTimeout';

// Fetch user profile from public.users
export const fetchProfile = createAsyncThunk(
  'auth/fetchProfile',
  async (userId, { signal }) => {
    const { data, error } = await withTimeout(supabase
      .from('users')
      .select('*')
      .eq('id', userId)
      .abortSignal(signal)
      .single(), 10000);
    if (error) throw error;
    return data;
  }
);

const authSlice = createSlice({
  name: 'auth',
  initialState: {
    session: null,
    user: null,       // auth.users object
    profile: null,    // public.users row
    loading: true,
    error: null,
    profileRequestId: null,
    loginPrompt: { visible: false, message: '', pending: null },
  },
  reducers: {
    setSession(state, action) {
      const nextUser = action.payload?.user ?? null;
      if (state.user?.id !== nextUser?.id) {
        state.profile = null;
        state.profileRequestId = null;
        state.error = null;
        state.loading = Boolean(nextUser);
      }
      state.session = action.payload;
      state.user = nextUser;
    },
    setProfile(state, action) {
      state.profile = action.payload;
    },
    setLoading(state, action) {
      state.loading = action.payload;
    },
    accountCheckFailed(state, action) {
      state.profile = null;
      state.profileRequestId = null;
      state.loading = false;
      state.error = action.payload;
    },
    showLoginPrompt(state, action) {
      state.loginPrompt = {
        visible: true,
        message: action.payload?.message || '',
        pending: action.payload?.pending ?? null,
      };
    },
    hideLoginPrompt(state) {
      state.loginPrompt = { visible: false, message: '', pending: null };
    },
    clearAuth(state) {
      state.session = null;
      state.user = null;
      state.profile = null;
      state.loading = false;
      state.error = null;
      state.profileRequestId = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchProfile.pending, (state, action) => {
        if (state.user?.id !== action.meta.arg) return;
        state.profileRequestId = action.meta.requestId;
        state.error = null;
        state.loading = !state.profile;
      })
      .addCase(fetchProfile.fulfilled, (state, action) => {
        if (state.profileRequestId !== action.meta.requestId) return;
        state.profileRequestId = null;
        state.profile = action.payload;
        state.loading = false;
        state.error = null;
      })
      .addCase(fetchProfile.rejected, (state, action) => {
        if (state.profileRequestId !== action.meta.requestId) return;
        state.profileRequestId = null;
        state.error = 'We could not load your account. Check your connection and try again.';
        state.loading = false;
      });
  },
});

export const { setSession, setProfile, setLoading, clearAuth, showLoginPrompt, hideLoginPrompt, accountCheckFailed } = authSlice.actions;
export default authSlice.reducer;
