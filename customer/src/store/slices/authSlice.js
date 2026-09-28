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

const authSlice = createSlice({
  name: 'auth',
  initialState: {
    session: null,
    user: null,       // auth.users object
    profile: null,    // public.users row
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
    setLoading(state, action) {
      state.loading = action.payload;
    },
    clearAuth(state) {
      state.session = null;
      state.user = null;
      state.profile = null;
      state.loading = false;
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchProfile.fulfilled, (state, action) => {
        state.profile = action.payload;
        state.loading = false;
      })
      .addCase(fetchProfile.rejected, (state, action) => {
        state.error = action.error.message;
        state.loading = false;
      });
  },
});

export const { setSession, setProfile, setLoading, clearAuth } = authSlice.actions;
export default authSlice.reducer;
