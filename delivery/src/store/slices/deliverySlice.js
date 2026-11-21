import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import supabase from '../../lib/supabase';
import { setSession } from './authSlice';

// Fetch nearby available orders
export const fetchNearbyOrders = createAsyncThunk(
  'delivery/fetchNearbyOrders',
  async ({ lat, lng, radiusKm = 10 }) => {
    const { data, error } = await supabase.rpc('nearby_available_orders', {
      p_lat: lat,
      p_lng: lng,
      p_radius_km: radiusKm,
    });
    if (error) throw error;
    return data;
  }
);

// Fetch active delivery assignment
export const fetchActiveAssignment = createAsyncThunk(
  'delivery/fetchActiveAssignment',
  async (partnerId) => {
    const { data, error } = await supabase
      .from('delivery_assignments')
      .select('*, order:orders(*, store:stores(name, address, lat, lng), customer:users!customer_id(phone, name))')
      .eq('partner_id', partnerId)
      .in('status', ['assigned', 'picked_up', 'in_transit'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data;
  }
);

// Fetch delivery history (completed)
export const fetchDeliveryHistory = createAsyncThunk(
  'delivery/fetchDeliveryHistory',
  async (partnerId) => {
    const [history, totals] = await Promise.all([
      supabase.from('delivery_assignments')
        .select('*, order:orders(total, delivery_charge, delivery_partner_earning, created_at)')
        .eq('partner_id', partnerId).eq('status', 'delivered')
        .order('updated_at', { ascending: false }).limit(50),
      supabase.rpc('get_delivery_earnings', { p_partner_id: partnerId }).single(),
    ]);

    return {
      history: history.error ? null : history.data || [],
      totals: totals.data,
      historyError: history.error ? 'Could not load delivery history.' : null,
      totalsError: totals.error ? 'Could not load earnings totals.' : null,
    };
  }
);

const initialState = {
  userId: null,
  nearbyOrders: [],
  activeAssignment: null,
  history: [],
  earningsTotals: null,
  historyError: null,
  totalsError: null,
  nearbyLoading: false,
  nearbyError: null,
  activeLoading: false,
  activeError: null,
  historyLoading: false,
  currentLocation: null,
  requests: {},
};

const deliverySlice = createSlice({
  name: 'delivery',
  initialState,
  reducers: {
    setCurrentLocation(state, action) {
      state.currentLocation = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(setSession, (state, action) => {
        const userId = action.payload?.user?.id ?? null;
        if (userId !== state.userId) return { ...initialState, userId };
      })
      .addCase(fetchNearbyOrders.pending, (state, action) => {
        state.requests.nearby = action.meta.requestId;
        state.nearbyLoading = true;
        state.nearbyError = null;
      })
      .addCase(fetchNearbyOrders.fulfilled, (state, action) => {
        if (state.requests.nearby !== action.meta.requestId) return;
        state.nearbyOrders = action.payload;
        state.nearbyLoading = false;
        state.nearbyError = null;
      })
      .addCase(fetchNearbyOrders.rejected, (state, action) => {
        if (state.requests.nearby !== action.meta.requestId) return;
        state.nearbyLoading = false;
        state.nearbyError = {
          message: action.error?.message || 'Failed to load nearby orders',
          code: action.error?.code,
        };
      })
      .addCase(fetchActiveAssignment.pending, (state, action) => {
        state.requests.active = action.meta.requestId;
        state.activeLoading = true;
        state.activeError = null;
      })
      .addCase(fetchActiveAssignment.fulfilled, (state, action) => {
        if (state.requests.active !== action.meta.requestId) return;
        state.activeAssignment = action.payload;
        state.activeLoading = false;
        state.activeError = null;
      })
      .addCase(fetchActiveAssignment.rejected, (state, action) => {
        if (state.requests.active !== action.meta.requestId) return;
        state.activeLoading = false;
        state.activeError = action.error?.message || 'Failed to load active assignment';
      })
      .addCase(fetchDeliveryHistory.pending, (state, action) => {
        state.requests.history = action.meta.requestId;
        state.historyLoading = true;
        state.historyError = null;
        state.totalsError = null;
      })
      .addCase(fetchDeliveryHistory.fulfilled, (state, action) => {
        if (state.requests.history !== action.meta.requestId) return;
        if (!action.payload.historyError) state.history = action.payload.history;
        if (!action.payload.totalsError) state.earningsTotals = action.payload.totals;
        state.historyError = action.payload.historyError;
        state.totalsError = action.payload.totalsError;
        state.historyLoading = false;
      })
      .addCase(fetchDeliveryHistory.rejected, (state, action) => {
        if (state.requests.history !== action.meta.requestId) return;
        state.historyError = 'Could not load delivery history.';
        state.totalsError = 'Could not load earnings totals.';
        state.historyLoading = false;
      });
  },
});

export const { setCurrentLocation } = deliverySlice.actions;
export default deliverySlice.reducer;
