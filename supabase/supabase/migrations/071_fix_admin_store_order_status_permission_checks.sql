-- ============================================================
-- 071_fix_admin_store_order_status_permission_checks.sql
-- Replace stale store_id/fulfillment_mode guard with
-- is_admin_store lookup in admin_update_order_status.
--
-- Same class of fix as 070_fix_admin_store_delivery_permission_checks.sql
-- which fixed assign_delivery_partner. After migration 069 introduced
-- the Admin Store, every order has a non-null store_id and the Admin
-- Store itself is self_fulfilled — so the old guard now incorrectly
-- blocks admin from advancing their own direct orders.
-- ============================================================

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
    v_is_admin_store BOOLEAN;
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

    -- Check whether the order's store is the Admin Store
    IF v_order.store_id IS NOT NULL THEN
        SELECT is_admin_store INTO v_is_admin_store
        FROM public.stores
        WHERE id = v_order.store_id;
    END IF;

    -- Block admin from modifying a real partner's self-fulfilled store order,
    -- but allow it when the order belongs to the Admin Store.
    IF v_order.store_id IS NOT NULL
       AND v_order.fulfillment_mode = 'self_fulfilled'
       AND (v_is_admin_store IS NOT TRUE)
    THEN
        RAISE EXCEPTION 'Admin cannot modify self-fulfilled store orders';
    END IF;

    -- Cannot touch a terminal order at all, cancel included.
    IF v_order.status IN ('out_for_delivery', 'delivered', 'cancelled') THEN
        RAISE EXCEPTION 'Cannot change status of an order that is %', v_order.status;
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
        IF v_order.status IN ('ready') THEN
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
