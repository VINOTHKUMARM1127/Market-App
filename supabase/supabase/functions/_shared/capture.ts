export function matchesCapture(payment: { id?: string; status?: string; order_id?: string; currency?: string; amount?: number } | null,
  gatewayOrderId: string, rupees: number) {
  const paise = Math.round(rupees * 100);
  return Number.isSafeInteger(paise) && paise > 0 && payment?.status === "captured"
    && typeof payment.id === "string" && /^pay_[a-zA-Z0-9]+$/.test(payment.id)
    && payment.order_id === gatewayOrderId && payment.currency === "INR" && payment.amount === paise;
}
