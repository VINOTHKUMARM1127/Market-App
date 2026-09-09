-- ============================================================
-- 045_payment_hardening.sql
-- 1. Idempotent capture_razorpay_payment + order_status_history
-- 2. fail_razorpay_payment for webhook failed events
-- 3. Payment gate & transition guards in update_order_status
-- 4. Payment gate & transition guards in admin_update_order_status
-- 5. cancel_stale_razorpay_orders function + pg_cron schedule
-- ============================================================

-- -------------------------------------------------------
-- 1. Idempotent capture_razorpay_payment + order_status_history
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.capture_razorpay_payment(
    p_order_id UUID,
    p_gateway_order_id TEXT,
    p_gateway_payment_id TEXT
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_payment_status public.payment_status;
BEGIN
    -- Check if it's already captured with this payment ID (idempotency check for webhook retries)
    SELECT status INTO v_payment_status
    FROM public.payments
    WHERE order_id = p_order_id AND gateway_order_id = p_gateway_order_id AND gateway_ref = p_gateway_payment_id;

    IF v_payment_status = 'captured' THEN
        -- Already processed, return silently
        RETURN;
    END IF;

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

    IF FOUND THEN
        -- Insert history
        INSERT INTO public.order_status_history (order_id, status, notes)
        VALUES (p_order_id, 'confirmed', 'Payment verified and captured');
    END IF;
END;
$$;

-- -------------------------------------------------------
-- 2. fail_razorpay_payment
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fail_razorpay_payment(
    p_order_id UUID,
    p_gateway_order_id TEXT
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    UPDATE public.payments
    SET status = 'failed'
    WHERE order_id = p_order_id
      AND gateway_order_id = p_gateway_order_id
      AND status = 'pending';
END;
$$;
-- Revoke execution from public, same as capture
REVOKE EXECUTE ON FUNCTION public.fail_razorpay_payment FROM PUBLIC;

-- -------------------------------------------------------
-- 3. update_order_status (Provider RPC) payment gate + transitions
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_order_status(p_order_id UUID, p_new_status public.order_status)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_order RECORD;
    v_payment_status public.payment_status;
BEGIN
    IF p_new_status NOT IN ('confirmed', 'processing', 'ready', 'cancelled') THEN
        RAISE EXCEPTION 'Sellers may only set confirmed, processing, ready, or cancelled';
    END IF;

    -- Fetch order and store ownership info in one go
    SELECT o.id, o.status, o.payment_method, s.id as store_id
    INTO v_order
    FROM public.orders o
    JOIN public.stores s ON o.store_id = s.id
    WHERE o.id = p_order_id
      AND s.owner_id = auth.uid()
      AND s.status = 'approved'
      AND s.fulfillment_mode = 'self_fulfilled';

    IF v_order.id IS NULL THEN
        RAISE EXCEPTION 'Order not found, not yours, or store is not self-fulfilled';
    END IF;

    -- Transition validations
    IF p_new_status != 'cancelled' THEN
        IF v_order.status = 'pending' AND p_new_status != 'confirmed' THEN
            RAISE EXCEPTION 'Pending orders can only move to confirmed';
        END IF;
        IF v_order.status = 'confirmed' AND p_new_status != 'processing' THEN
            RAISE EXCEPTION 'Confirmed orders can only move to processing';
        END IF;
        IF v_order.status = 'processing' AND p_new_status != 'ready' THEN
            RAISE EXCEPTION 'Processing orders can only move to ready';
        END IF;
        IF v_order.status IN ('ready', 'out_for_delivery', 'delivered', 'cancelled') THEN
            RAISE EXCEPTION 'Cannot advance order from % status', v_order.status;
        END IF;
    END IF;

    -- Payment gate for Razorpay orders
    IF v_order.payment_method = 'razorpay' AND p_new_status IN ('confirmed', 'processing', 'ready') THEN
        SELECT status INTO v_payment_status
        FROM public.payments
        WHERE order_id = p_order_id AND method = 'razorpay'
        ORDER BY created_at DESC LIMIT 1;

        IF v_payment_status IS DISTINCT FROM 'captured' THEN
            RAISE EXCEPTION 'Online payment has not been captured yet';
        END IF;
    END IF;

    UPDATE public.orders SET status = p_new_status WHERE id = p_order_id;

    INSERT INTO public.order_status_history (order_id, status, changed_by, notes)
    VALUES (p_order_id, p_new_status, auth.uid(), 'Seller status update');
END;
$$;

-- -------------------------------------------------------
-- 4. admin_update_order_status payment gate + transitions
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_order_status(
    p_order_id UUID,
    p_new_status public.order_status
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_order RECORD;
    v_store_id UUID;
    v_fulfillment_mode public.fulfillment_mode;
    v_payment_status public.payment_status;
BEGIN
    IF NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'Caller must be super admin';
    END IF;

    IF p_new_status NOT IN ('confirmed', 'processing', 'ready', 'cancelled') THEN
        RAISE EXCEPTION 'Admins may only transition to confirmed, processing, ready, or cancelled';
    END IF;

    -- Validate order ownership scope & get details
    SELECT o.id, o.status, o.payment_method, o.store_id, s.fulfillment_mode 
    INTO v_order
    FROM public.orders o
    LEFT JOIN public.stores s ON o.store_id = s.id
    WHERE o.id = p_order_id;

    IF v_order.id IS NULL THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    IF v_order.store_id IS NOT NULL AND v_order.fulfillment_mode = 'self_fulfilled' THEN
        RAISE EXCEPTION 'Admin cannot modify self-fulfilled store orders';
    END IF;

    -- Transition validations
    IF p_new_status != 'cancelled' THEN
        IF v_order.status = 'pending' AND p_new_status != 'confirmed' THEN
            RAISE EXCEPTION 'Pending orders can only move to confirmed';
        END IF;
        IF v_order.status = 'confirmed' AND p_new_status != 'processing' THEN
            RAISE EXCEPTION 'Confirmed orders can only move to processing';
        END IF;
        IF v_order.status = 'processing' AND p_new_status != 'ready' THEN
            RAISE EXCEPTION 'Processing orders can only move to ready';
        END IF;
        IF v_order.status IN ('ready', 'out_for_delivery', 'delivered', 'cancelled') THEN
            RAISE EXCEPTION 'Cannot advance order from % status', v_order.status;
        END IF;
    END IF;

    -- Payment gate for Razorpay orders
    IF v_order.payment_method = 'razorpay' AND p_new_status IN ('confirmed', 'processing', 'ready') THEN
        SELECT status INTO v_payment_status
        FROM public.payments
        WHERE order_id = p_order_id AND method = 'razorpay'
        ORDER BY created_at DESC LIMIT 1;

        IF v_payment_status IS DISTINCT FROM 'captured' THEN
            RAISE EXCEPTION 'Online payment has not been captured yet';
        END IF;
    END IF;

    UPDATE public.orders SET status = p_new_status WHERE id = p_order_id;

    INSERT INTO public.order_status_history (order_id, status, changed_by, notes)
    VALUES (p_order_id, p_new_status, auth.uid(), 'Admin status update');
END;
$$;

-- -------------------------------------------------------
-- 5. cancel_stale_razorpay_orders function + pg_cron schedule
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_stale_razorpay_orders()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_order RECORD;
BEGIN
    FOR v_order IN
        SELECT o.id as order_id, p.id as payment_id
        FROM public.orders o
        JOIN public.payments p ON p.order_id = o.id
        WHERE o.payment_method = 'razorpay'
          AND o.status = 'pending'
          AND o.created_at < now() - interval '5 minutes'
          AND p.status = 'pending'
    LOOP
        -- Re-verify payment isn't captured right at this instant
        IF EXISTS (SELECT 1 FROM public.payments WHERE id = v_order.payment_id AND status = 'pending') THEN
            -- Cancel order
            UPDATE public.orders SET status = 'cancelled' WHERE id = v_order.order_id;
            
            -- Fail payment
            UPDATE public.payments SET status = 'failed' WHERE id = v_order.payment_id;

            -- Log history
            INSERT INTO public.order_status_history (order_id, status, notes)
            VALUES (v_order.order_id, 'cancelled', 'Auto-cancelled: payment timeout');
        END IF;
    END LOOP;
END;
$$;

-- Note: We assume pg_cron is enabled in the database.
-- If running on Supabase Pro, this requires enabling the pg_cron extension first.
-- To prevent migration failure on local/free tier environments without pg_cron, 
-- we use a DO block to catch the error if the extension is missing.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        -- Remove existing job if it exists to avoid duplicates
        PERFORM cron.unschedule('cancel-stale-razorpay');
        -- Schedule it every 2 minutes
        PERFORM cron.schedule('cancel-stale-razorpay', '*/2 * * * *', 'SELECT public.cancel_stale_razorpay_orders()');
    ELSE
        RAISE NOTICE 'pg_cron extension not found. The auto-cancel job was not scheduled via pg_cron.';
    END IF;
END $$;
