import { translate } from './language';
import supabase from './supabase';
import { available, itemTypeOf, sellableType, variantsFor } from './availability';

export async function validateCartItems(items, storeId) {
  const unavailableIds = [];
  const messages = [];
  const limits = {};
  if (!items.length) return { valid: true, unavailableIds, messages, limits };
  const ids = [...new Set(items.map(i => i.productId))];
  const query = storeId
    ? supabase.from('store_catalog')
      .select('product_id,is_available,price,stock_quantity,variants,variant_pricing,product:products!inner(is_active,category:categories(item_type))')
      .eq('store_id', storeId).in('product_id', ids)
    : supabase.from('products')
      .select('id,is_active,stock_quantity,category:categories(item_type),variants:product_variants(id,is_active,price,is_default)')
      .in('id', ids);
  const { data, error } = await query;
  if (error) throw error;
  const byId = new Map(data.map(row => [row.product_id ?? row.id, row]));
  for (const item of items) {
    const row = byId.get(item.productId);
    const product = storeId ? row?.product : row;
    const variants = variantsFor(row ?? {});
    const selected = storeId && !row?.variant_pricing
      ? (!item.variantId && row)
      : item.variantId ? variants.find(v => v.id === item.variantId) : !storeId && variants[0];
    const units = storeId ? item.quantity : items.filter(i => i.productId === item.productId)
      .reduce((n, i) => n + i.quantity, 0);
    limits[item.id] = storeId ? selected?.stock_quantity : row?.stock_quantity;
    if (!product || product.is_active === false || !sellableType(itemTypeOf(product)) ||
        !available(row, units) || !available(selected, item.quantity) || !(Number(selected?.price) > 0)) {
      unavailableIds.push(item.id);
      messages.push(translate('Insufficient stock or unavailable product.') + ' · ' + item.productName);
    }
  }
  return { valid: !unavailableIds.length, unavailableIds, messages, limits };
}
