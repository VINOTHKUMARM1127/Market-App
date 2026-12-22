import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import supabase from '../../lib/supabase';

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
  async (arg, { getState }) => {
    const { partnerId, more } = typeof arg === 'string' ? { partnerId: arg } : arg;
    const current = getState().delivery;
    const offset = more && current.historyOwner === partnerId ? current.history.length : 0;
    const [rows, summary] = await Promise.all([
      supabase.from('delivery_assignments')
        .select('id,order_id,picked_up_at,delivered_at,order:orders(delivery_partner_earning)')
        .eq('partner_id', partnerId).eq('status', 'delivered')
        .order('delivered_at', { ascending: false, nullsFirst: false })
        .order('id').range(offset, offset + 49),
      supabase.rpc('get_delivery_earnings', { p_partner_id: partnerId }).single(),
    ]);
    if (rows.error || summary.error) throw rows.error || summary.error;
    return { rows: rows.data, summary: summary.data, offset };
  }
);

const deliverySlice = createSlice({
  name: 'delivery',
  initialState: {
    nearbyOrders: [],
    activeAssignment: null,
    history: [],
    nearbyLoading: false,
    nearbyError: null,
    activeLoading: false,
    activeError: null,
    historyLoading: false,
    historyOwner: null,
    historyRequest: null,
    historyError: null,
    earnings: null,
    currentLocation: null,
  },
  reducers: {
    setCurrentLocation(state, action) {
      state.currentLocation = action.payload;
    },
    clearDeliveryState(state) {
      state.nearbyRequest = null;
      state.nearbyOrders = [];
      state.activeAssignment = null;
      state.history = [];
      state.historyOwner = state.historyRequest = state.historyError = state.earnings = null;
      state.nearbyLoading = false;
      state.nearbyError = null;
      state.activeLoading = false;
      state.activeError = null;
      state.historyLoading = false;
      state.currentLocation = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchNearbyOrders.pending, (state, action) => {
        state.nearbyRequest = action.meta.requestId;
        if (state.lastRadius !== action.meta.arg.radiusKm) state.nearbyOrders = [];
        state.lastRadius = action.meta.arg.radiusKm;
        state.nearbyLoading = true;
        state.nearbyError = null;
      })
      .addCase(fetchNearbyOrders.fulfilled, (state, action) => {
        if (state.nearbyRequest !== action.meta.requestId) return;
        state.nearbyOrders = action.payload;
        state.nearbyLoading = false;
        state.nearbyError = null;
      })
      .addCase(fetchNearbyOrders.rejected, (state, action) => {
        if (state.nearbyRequest !== action.meta.requestId) return;
        state.nearbyLoading = false;
        state.nearbyError = {
          message: action.error?.message || 'Failed to load nearby orders',
          code: action.error?.code,
        };
      })
      .addCase(fetchActiveAssignment.pending, (state) => { state.activeLoading = true; state.activeError = null; })
      .addCase(fetchActiveAssignment.fulfilled, (state, action) => {
        state.activeAssignment = action.payload;
        state.activeLoading = false;
        state.activeError = null;
      })
      .addCase(fetchActiveAssignment.rejected, (state, action) => {
        state.activeLoading = false;
        state.activeError = action.error?.message || 'Failed to load active assignment';
      })
      .addCase(fetchDeliveryHistory.pending, (state, { meta }) => {
        const partnerId = meta.arg.partnerId ?? meta.arg;
        if (state.historyOwner !== partnerId) {
          state.historyOwner = partnerId;
          state.history = [];
          state.earnings = null;
        }
        state.historyRequest = meta.requestId;
        state.historyLoading = true;
        state.historyError = null;
      })
      .addCase(fetchDeliveryHistory.fulfilled, (state, action) => {
        if (state.historyRequest !== action.meta.requestId) return;
        const { offset, rows, summary } = action.payload;
        const all = offset ? [...state.history, ...rows] : rows;
        state.history = [...new Map(all.map(row => [row.id, row])).values()];
        state.earnings = summary;
        state.historyLoading = false;
      })
      .addCase(fetchDeliveryHistory.rejected, (state, action) => {
        if (state.historyRequest !== action.meta.requestId) return;
        state.historyLoading = false;
        state.historyError = 'Could not load earnings. Tap to retry.';
      });
  },
});

export const { setCurrentLocation, clearDeliveryState } = deliverySlice.actions;
export default deliverySlice.reducer;
