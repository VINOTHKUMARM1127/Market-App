-- ============================================================
-- 030b_payment_index.sql
-- Index on gateway_order_id so verify-razorpay-payment can look up
-- the pending row quickly. Run after 030a has committed.
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_payments_gateway_order
  ON public.payments (gateway_order_id);
