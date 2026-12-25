// One delivery charge and one independently rounded platform fee per order.
// The checkout RPC re-reads pricing and inventory before writing any order.
export function quote(groups, zone) {
  const cents = groups.map(group => group.items.reduce((n, item) =>
    n + Math.round(Number(item.unitPrice) * 100) * item.quantity, 0));
  const sum = cents.reduce((n, subtotal) => n + subtotal, 0);
  const subtotal = sum / 100;
  const valid = v => v != null && String(v).trim() && Number.isFinite(+v) && +v >= 0;
  if (!zone?.in_range || !valid(zone.delivery_charge) || !valid(zone.platform_fee_percent)) {
    return { subtotal, priced: false };
  }
  const platformFeePercent = Number(zone.platform_fee_percent);
  const delivery = Math.round(Number(zone.delivery_charge) * 100) * groups.length;
  const fees = cents.reduce((n, amount) =>
    n + Math.round((amount * platformFeePercent + Number.EPSILON * amount * platformFeePercent) / 100), 0);
  return { subtotal, priced: true, platformFeePercent, deliveryCharge: delivery / 100,
    platformFee: fees / 100, grandTotal: (sum + delivery + fees) / 100 };
}
