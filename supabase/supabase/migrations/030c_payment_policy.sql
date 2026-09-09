-- ============================================================
-- 030c_payment_policy.sql
-- Lock down customer_payments_insert (from 028_fix_location_payments_orders.sql).
-- It previously allowed a customer to insert ANY status/amount for their own
-- order — including a fabricated 'captured' row, which is a pay-whatever-
-- you-want hole (see audit Section 0.4). Razorpay payment rows are now
-- written exclusively by the edge functions using the service role key,
-- which bypasses RLS entirely — no client policy is needed for those.
-- Only COD's legitimate client-side "pending" record stays allowed.
-- ============================================================

DROP POLICY IF EXISTS "customer_payments_insert" ON public.payments;

CREATE POLICY "customer_payments_insert" ON public.payments
  FOR INSERT
  WITH CHECK (
    order_id IN (SELECT id FROM public.orders WHERE customer_id = auth.uid())
    AND method = 'cod'
    AND status = 'pending'
  );
