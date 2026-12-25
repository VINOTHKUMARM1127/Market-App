export const sellableType = type => ['physical', 'weighted', 'menu'].includes(type);
export const itemTypeOf = row => row.category?.item_type ?? row.item_type ?? row.itemType;
export function available(row, quantity = 1) {
  return !!row && row.is_active !== false && row.is_available !== false &&
    (row.stock_quantity == null || Number(row.stock_quantity) >= quantity);
}
export function variantsFor(product) {
  return (product.variants ?? []).filter(v => available(v) && Number(v.price) > 0);
}
export function cartAllowed(item, items) {
  if (!item.productId || !sellableType(itemTypeOf(item)) || !Number.isSafeInteger(item.quantity ?? 1) ||
    (item.quantity ?? 1) <= 0 || !(Number(item.unitPrice) > 0)) return false;
  const units = items.filter(i => i.productId === item.productId && (i.storeId || null) === (item.storeId || null)
    && (!item.storeId || i.variantId === item.variantId)).reduce((n, i) => n + i.quantity, item.quantity ?? 1);
  return available(item, units);
}
