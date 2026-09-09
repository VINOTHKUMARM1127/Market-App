-- ============================================================
-- 030_payment_and_upload_hardening.sql
-- 1. Add gateway_order_id column to payments (for Razorpay order tracking)
-- 2. Lock down customer_payments_insert RLS (close pay-whatever-you-want hole)
-- 3. capture_razorpay_payment() — server-only atomic capture + confirm
-- ============================================================

-- -------------------------------------------------------
-- 1. New column: Razorpay's order id, distinct from gateway_ref (which
--    holds the payment id once captured). Needed so verify-razorpay-payment
--    can find the right pending row to flip.
-- -------------------------------------------------------
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS gateway_order_id TEXT;
CREATE INDEX IF NOT EXISTS idx_payments_gateway_order ON public.payments(gateway_order_id);

-- -------------------------------------------------------
-- 2. Lock down customer_payments_insert (from 028_fix_location_payments_orders.sql).
--    It currently allows a customer to insert ANY status/amount for their own
--    order — including a fabricated 'captured' row, which is a pay-whatever-
--    you-want hole (see audit Section 0.4). Razorpay payment rows are now
--    written exclusively by the edge functions using the service role key,
--    which bypasses RLS entirely — no client policy is needed for those.
--    Only COD's legitimate client-side "pending" record stays allowed.
-- -------------------------------------------------------
DROP POLICY IF EXISTS "customer_payments_insert" ON public.payments;
CREATE POLICY "customer_payments_insert" ON public.payments
  FOR INSERT WITH CHECK (
    order_id IN (SELECT id FROM public.orders WHERE customer_id = auth.uid())
    AND method = 'cod'
    AND status = 'pending'
  );

-- -------------------------------------------------------
-- 3. capture_razorpay_payment() — atomically flips a payment to captured and
--    its order to confirmed. Deliberately NOT reachable by anon/authenticated —
--    only verify-razorpay-payment (using the service role key) may call it,
--    after independently verifying the Razorpay signature.
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.capture_razorpay_payment(
    p_order_id UUID,
    p_gateway_order_id TEXT,
    p_gateway_payment_id TEXT
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    UPDATE public.payments
    SET status = 'captured', gateway_ref = p_gateway_payment_id
    WHERE order_id = p_order_id
      AND gateway_order_id = p_gateway_order_id
      AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No matching pending Razorpay payment found for this order';
    END IF;

    UPDATE public.orders SET status = 'confirmed'
    WHERE id = p_order_id AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found or not in pending status';
    END IF;
END;
$$;

-- No GRANT to anon/authenticated, intentionally. Only the service role
-- (used internally by verify-razorpay-payment) can call this.
REVOKE EXECUTE ON FUNCTION public.capture_razorpay_payment FROM PUBLIC;
