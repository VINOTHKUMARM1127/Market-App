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
  async (partnerId) => {
    const { data, error } = await supabase
      .from('delivery_assignments')
      .select('*, order:orders(total, delivery_charge, delivery_partner_earning, created_at)')
      .eq('partner_id', partnerId)
      .eq('status', 'delivered')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return data;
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
    currentLocation: null,
  },
  reducers: {
    setCurrentLocation(state, action) {
      state.currentLocation = action.payload;
    },
    clearDeliveryState(state) {
      state.nearbyOrders = [];
      state.activeAssignment = null;
      state.history = [];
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
      .addCase(fetchNearbyOrders.pending, (state) => {
        state.nearbyLoading = true;
        state.nearbyError = null;
      })
      .addCase(fetchNearbyOrders.fulfilled, (state, action) => {
        state.nearbyOrders = action.payload;
        state.nearbyLoading = false;
        state.nearbyError = null;
      })
      .addCase(fetchNearbyOrders.rejected, (state, action) => {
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
      .addCase(fetchDeliveryHistory.pending, (state) => { state.historyLoading = true; })
      .addCase(fetchDeliveryHistory.fulfilled, (state, action) => {
        state.history = action.payload;
        state.historyLoading = false;
      })
      .addCase(fetchDeliveryHistory.rejected, (state) => { state.historyLoading = false; });
  },
});

export const { setCurrentLocation, clearDeliveryState } = deliverySlice.actions;
export default deliverySlice.reducer;
