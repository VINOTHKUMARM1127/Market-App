import supabase from './supabase';

/**
 * Validates the current cart items against the database.
 * Returns { valid: boolean, unavailableIds: string[], messages: string[] }
 * 
 * For Path A (Admin Store / storeId = null):
 *  - Checks if the item has an active variant with a price.
 * For Path B (Store-scoped / storeId != null):
 *  - Checks if the item is still available in the store (is_available = true and price IS NOT NULL).
 */
export async function validateCartItems(items, storeId) {
  const unavailableIds = [];
  const messages = [];

  if (items.length === 0) return { valid: true, unavailableIds, messages };

  if (storeId) {
    // Batch: single query for all items in this store
    const productIds = items.map(i => i.productId);
    const { data, error } = await supabase
      .from('store_catalog')
      .select('product_id, is_available, price, stock_quantity, variants, variant_pricing, products!inner(is_active)')
      .eq('store_id', storeId)
      .in('product_id', productIds)
      .eq('products.is_active', true);
    if (error) throw error;

    const availableMap = new Map((data || []).map(d => [d.product_id, d]));
    for (const item of items) {
      const sp = availableMap.get(item.productId);
      const pack = sp?.variants?.find(v => v.id === item.variantId);
      const selected = sp?.variant_pricing ? pack : item.variantId ? null : sp;
      if (!sp?.is_available || !selected || selected.price == null ||
          (selected.stock_quantity != null && selected.stock_quantity < item.quantity)) {
        unavailableIds.push(item.id);
        messages.push(`"${item.productName}" is no longer available.`);
      }
    }
  } else {
    // Batch: fetch all variants for all product IDs in one query
    const productIds = items.map(i => i.productId);
    const { data: allVariants, error } = await supabase
      .from('product_variants')
      .select('id, product_id, is_active, price, is_default, products!inner(is_active)')
      .in('product_id', productIds)
      .eq('is_active', true)
      .eq('products.is_active', true)
      .not('price', 'is', null);
    if (error) throw error;

    const variantsByProduct = new Map();
    for (const v of (allVariants || [])) {
      if (!variantsByProduct.has(v.product_id)) variantsByProduct.set(v.product_id, []);
      variantsByProduct.get(v.product_id).push(v);
    }

    for (const item of items) {
      const variants = variantsByProduct.get(item.productId) || [];
      const hasValid = item.variantId
        ? variants.some(v => v.id === item.variantId)
        : variants.length > 0;

      if (!hasValid) {
        unavailableIds.push(item.id);
        messages.push(`"${item.productName}" is no longer available.`);
      }
    }
  }

  return { valid: unavailableIds.length === 0, unavailableIds, messages };
}
