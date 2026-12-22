import { readPages } from './pages';
import supabase from './supabase';
import { withTimeout } from './fetchWithTimeout';

const orderColumns = 'id, store_id, status, total, delivery_charge, platform_fee, payment_method, delivery_address, notes, created_at, order_items(*)';

export async function readOrders(storeId, orderId) {
  if (!orderId) return readPages(() => supabase.from('orders').select(orderColumns, { count: 'exact' })
    .eq('store_id', storeId).order('created_at', { ascending: false }).order('id'), 50);
  const { data, error } = await withTimeout(supabase.from('orders').select(orderColumns)
    .eq('store_id', storeId).eq('id', orderId).maybeSingle());
  if (error) throw error;
  return data;
}

export const isAwaitingPayment = (order) => order.status === 'pending' && order.payment_method === 'razorpay';
export const orderTotal = (order) => Number(order.total || 0) + Number(order.delivery_charge || 0) + Number(order.platform_fee || 0);
export const money = (amount) => Number(amount || 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
