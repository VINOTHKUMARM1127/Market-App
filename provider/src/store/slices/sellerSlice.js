import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import supabase from '../../lib/supabase';
import { withTimeout } from '../../lib/fetchWithTimeout';
import { readOrders } from '../../lib/orders';
import { setSession } from './authSlice';

async function read(query) {
  const { data, error } = await withTimeout(query);
  if (error) throw error;
  return data;
}

export const fetchOrders = createAsyncThunk('seller/fetchOrders', async ({ storeId }) => (
  (await readOrders(storeId)) || []
));

const inventoryColumns = 'id, store_id, product_id, price, is_available, product:products(name, description, images, unit)';
export const fetchInventory = createAsyncThunk('seller/fetchInventory', async (storeId) => {
  const inventoryQuery = (columns) => supabase.from('store_products').select(columns)
    .eq('store_id', storeId).order('created_at', { ascending: false });
  try {
    const items = await read(inventoryQuery(inventoryColumns + ', stock_quantity'));
    return { items: items || [], supportsStock: true };
  } catch (error) {
    if (!['42703', 'PGRST204'].includes(error.code) || !error.message?.includes('stock_quantity')) throw error;
    const items = await read(inventoryQuery(inventoryColumns));
    return { items: items || [], supportsStock: false };
  }
});

export const fetchCommission = createAsyncThunk('seller/fetchCommission', async (storeId) => {
  const [agreement, commissions] = await Promise.all([
    read(supabase.from('commission_agreements').select('*').eq('store_id', storeId)
      .eq('status', 'active').order('effective_from', { ascending: false }).limit(1).maybeSingle()),
    read(supabase.from('commissions').select('amount').eq('store_id', storeId)),
  ]);
  return {
    agreement,
    totalCommission: (commissions || []).reduce((sum, commission) => sum + Number(commission.amount || 0), 0),
  };
});

export const fetchProductRequests = createAsyncThunk('seller/fetchProductRequests', async (storeId) => (
  (await read(supabase.from('product_requests').select('*').eq('store_id', storeId)
    .order('created_at', { ascending: false }))) || []
));

export const submitProductRequest = createAsyncThunk('seller/submitProductRequest', async (requestData) => (
  read(supabase.from('product_requests').insert(requestData).select().single())
));

const initialState = {
  userId: null,
  orders: [],
  inventory: [],
  inventorySupportsStock: false,
  commission: { agreement: null, totalCommission: 0 },
  productRequests: [],
  ordersLoading: false,
  inventoryLoading: false,
  commissionLoading: false,
  productRequestsLoading: false,
  errors: {},
  requests: {},
};

const sellerSlice = createSlice({
  name: 'seller',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder.addCase(setSession, (state, action) => {
      const userId = action.payload?.user?.id ?? null;
      if (state.userId !== userId) return { ...initialState, userId };
    });
    for (const [name, thunk] of [
      ['orders', fetchOrders], ['inventory', fetchInventory], ['commission', fetchCommission],
      ['productRequests', fetchProductRequests],
    ]) {
      builder.addCase(thunk.pending, (state, action) => {
        state.requests[name] = action.meta.requestId;
        state[name + 'Loading'] = true;
        delete state.errors[name];
      });
      builder.addCase(thunk.fulfilled, (state, action) => {
        if (state.requests[name] !== action.meta.requestId) return;
        state[name + 'Loading'] = false;
        if (name === 'inventory') {
          state.inventory = action.payload.items;
          state.inventorySupportsStock = action.payload.supportsStock;
        } else {
          state[name] = action.payload;
        }
      });
      builder.addCase(thunk.rejected, (state, action) => {
        if (state.requests[name] !== action.meta.requestId) return;
        state[name + 'Loading'] = false;
        state.errors[name] = action.error.message || 'Unable to load this data.';
      });
    }
    builder.addCase(submitProductRequest.fulfilled, (state, action) => {
      if (action.payload.submitted_by === state.userId) state.productRequests.unshift(action.payload);
    });
  },
});

export default sellerSlice.reducer;
