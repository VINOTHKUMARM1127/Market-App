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
      .select('*, order:orders(*, store:stores(name, address, lat, lng))')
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
      .select('*, order:orders(total, delivery_charge, created_at)')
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
    activeLoading: false,
    historyLoading: false,
    currentLocation: null,
  },
  reducers: {
    setCurrentLocation(state, action) {
      state.currentLocation = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchNearbyOrders.pending, (state) => { state.nearbyLoading = true; })
      .addCase(fetchNearbyOrders.fulfilled, (state, action) => {
        state.nearbyOrders = action.payload;
        state.nearbyLoading = false;
      })
      .addCase(fetchNearbyOrders.rejected, (state) => { state.nearbyLoading = false; })
      .addCase(fetchActiveAssignment.pending, (state) => { state.activeLoading = true; })
      .addCase(fetchActiveAssignment.fulfilled, (state, action) => {
        state.activeAssignment = action.payload;
        state.activeLoading = false;
      })
      .addCase(fetchActiveAssignment.rejected, (state) => { state.activeLoading = false; })
      .addCase(fetchDeliveryHistory.pending, (state) => { state.historyLoading = true; })
      .addCase(fetchDeliveryHistory.fulfilled, (state, action) => {
        state.history = action.payload;
        state.historyLoading = false;
      })
      .addCase(fetchDeliveryHistory.rejected, (state) => { state.historyLoading = false; });
  },
});

export const { setCurrentLocation } = deliverySlice.actions;
export default deliverySlice.reducer;
