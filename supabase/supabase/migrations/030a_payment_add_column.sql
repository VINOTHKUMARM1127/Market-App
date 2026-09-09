-- ============================================================
-- 030a_payment_add_column.sql
-- Add gateway_order_id column to payments (Razorpay order tracking).
-- Run this on its own, separate from the other 030x files, to avoid
-- lock contention with other sessions touching public.payments
-- (Table Editor tabs, Realtime subscriptions, etc.)
-- ============================================================

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS gateway_order_id TEXT;
