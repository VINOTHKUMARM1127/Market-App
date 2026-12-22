export function earningLabel(order) {
  const value = order?.delivery_partner_earning;
  return value != null && Number.isFinite(Number(value)) ? '₹' + Number(value).toLocaleString('en-IN') : '—';
}

export function deliveryTime(item) {
  if (!item.delivered_at || !item.picked_up_at) return '—';
  const minutes = Math.round((Date.parse(item.delivered_at) - Date.parse(item.picked_up_at)) / 60000);
  return minutes >= 0 ? minutes + ' mins' : '—';
}
