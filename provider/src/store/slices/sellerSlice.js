import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import supabase from '../../lib/supabase';

// Fetch orders for seller's store
export const fetchOrders = createAsyncThunk(
  'seller/fetchOrders',
  async ({ storeId, statusFilter }) => {
    let query = supabase
      .from('orders')
      .select('*, order_items(*), payments(status, method)')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false });

    if (statusFilter) {
      query = query.eq('status', statusFilter);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data;
  }
);

// Fetch store products (inventory)
export const fetchInventory = createAsyncThunk(
  'seller/fetchInventory',
  async (storeId) => {
    const { data, error } = await supabase
      .from('store_products')
      .select('*, product:products(name, description, images, unit)')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data;
  }
);

// Fetch commission data
export const fetchCommission = createAsyncThunk(
  'seller/fetchCommission',
  async (storeId) => {
    const [agreement, commissions] = await Promise.all([
      supabase
        .from('commission_agreements')
        .select('*')
        .eq('store_id', storeId)
        .eq('status', 'active')
        .order('effective_from', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('commissions')
        .select('amount')
        .eq('store_id', storeId),
    ]);
    const totalCommission = (commissions.data || []).reduce(
      (sum, c) => sum + parseFloat(c.amount || 0), 0
    );
    return {
      agreement: agreement.data,
      totalCommission,
    };
  }
);

// Fetch store's product requests
export const fetchProductRequests = createAsyncThunk(
  'seller/fetchProductRequests',
  async (storeId) => {
    const { data, error } = await supabase
      .from('product_requests')
      .select('*')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data;
  }
);

// Submit a new product request
export const submitProductRequest = createAsyncThunk(
  'seller/submitProductRequest',
  async (requestData) => {
    const { data, error } = await supabase
      .from('product_requests')
      .insert([requestData])
      .select()
      .single();
    if (error) throw error;
    return data;
  }
);

const sellerSlice = createSlice({
  name: 'seller',
  initialState: {
    orders: [],
    inventory: [],
    commission: { agreement: null, totalCommission: 0 },
    productRequests: [],
    ordersLoading: false,
    inventoryLoading: false,
    commissionLoading: false,
    productRequestsLoading: false,
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchOrders.pending, (state) => { state.ordersLoading = true; })
      .addCase(fetchOrders.fulfilled, (state, action) => {
        state.orders = action.payload;
        state.ordersLoading = false;
      })
      .addCase(fetchOrders.rejected, (state) => { state.ordersLoading = false; })
      .addCase(fetchInventory.pending, (state) => { state.inventoryLoading = true; })
      .addCase(fetchInventory.fulfilled, (state, action) => {
        state.inventory = action.payload;
        state.inventoryLoading = false;
      })
      .addCase(fetchInventory.rejected, (state) => { state.inventoryLoading = false; })
      .addCase(fetchCommission.pending, (state) => { state.commissionLoading = true; })
      .addCase(fetchCommission.fulfilled, (state, action) => {
        state.commission = action.payload;
        state.commissionLoading = false;
      })
      .addCase(fetchCommission.rejected, (state) => { state.commissionLoading = false; })
      .addCase(fetchProductRequests.pending, (state) => { state.productRequestsLoading = true; })
      .addCase(fetchProductRequests.fulfilled, (state, action) => {
        state.productRequests = action.payload;
        state.productRequestsLoading = false;
      })
      .addCase(fetchProductRequests.rejected, (state) => { state.productRequestsLoading = false; })
      .addCase(submitProductRequest.fulfilled, (state, action) => {
        state.productRequests.unshift(action.payload);
      });
  },
});

export default sellerSlice.reducer;
