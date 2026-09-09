-- ============================================================
-- 030d_payment_capture_function.sql
-- capture_razorpay_payment() — atomically flips a payment to captured and
-- its order to confirmed. Deliberately NOT reachable by anon/authenticated —
-- only verify-razorpay-payment (using the service role key) may call it,
-- after independently verifying the Razorpay signature.
-- ============================================================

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
