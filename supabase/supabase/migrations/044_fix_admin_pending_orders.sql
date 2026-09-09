-- ============================================================
-- 044_fix_admin_pending_orders.sql
-- Fixes:
-- 1. Admin order status update RPC to allow 'confirmed' (Bug #2)
-- 2. confirm_delivery RPC to update COD payments to 'captured' (Bug #4)
-- ============================================================

-- -------------------------------------------------------
-- 1. Admin order status update RPC (Bug #2)
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_order_status(
    p_order_id UUID,
    p_new_status public.order_status
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_store_id UUID;
    v_fulfillment_mode public.fulfillment_mode;
BEGIN
    IF NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'Caller must be super admin';
    END IF;

    IF p_new_status NOT IN ('confirmed', 'processing', 'ready', 'cancelled') THEN
        RAISE EXCEPTION 'Admins may only transition to confirmed, processing, ready, or cancelled';
    END IF;

    -- Validate order ownership scope
    SELECT o.store_id, s.fulfillment_mode INTO v_store_id, v_fulfillment_mode
    FROM public.orders o
    LEFT JOIN public.stores s ON o.store_id = s.id
    WHERE o.id = p_order_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    IF v_store_id IS NOT NULL AND v_fulfillment_mode = 'self_fulfilled' THEN
        RAISE EXCEPTION 'Admin cannot modify self-fulfilled store orders';
    END IF;

    UPDATE public.orders SET status = p_new_status
    WHERE id = p_order_id;

    INSERT INTO public.order_status_history (order_id, status, changed_by, notes)
    VALUES (p_order_id, p_new_status, auth.uid(), 'Admin status update');
END;
$$;

-- -------------------------------------------------------
-- 2. UPDATE confirm_delivery RPC to record COD payment as captured (Bug #4)
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_delivery(p_assignment_id UUID, p_otp TEXT)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_order_id UUID;
  v_partner_id UUID;
  v_payment_method public.payment_method;
  v_total NUMERIC(12,2);
  v_delivery_charge NUMERIC(10,2);
BEGIN
  -- Validate OTP and ownership
  SELECT da.order_id, da.partner_id INTO v_order_id, v_partner_id
  FROM public.delivery_assignments da
  JOIN public.delivery_partners dp ON dp.id = da.partner_id
  WHERE da.id = p_assignment_id AND dp.user_id = auth.uid() AND da.otp = p_otp;

  IF v_order_id IS NULL THEN
    RAISE EXCEPTION 'Invalid OTP or assignment not owned by caller';
  END IF;

  -- Get order details to determine commission and COD amount
  SELECT payment_method, total, delivery_charge
  INTO v_payment_method, v_total, v_delivery_charge
  FROM public.orders
  WHERE id = v_order_id;

  -- Update statuses
  UPDATE public.delivery_assignments SET status = 'delivered' WHERE id = p_assignment_id;
  UPDATE public.orders SET status = 'delivered' WHERE id = v_order_id;

  -- 1. Record the commission earned in the ledger
  IF v_delivery_charge > 0 THEN
    INSERT INTO public.delivery_partner_ledgers (
      partner_id, order_id, transaction_type, amount, description, created_by
    ) VALUES (
      v_partner_id, v_order_id, 'commission_earned', v_delivery_charge, 'Earned commission for delivery', auth.uid()
    );
  END IF;

  -- 2. Record COD cash collected
  IF v_payment_method = 'cod' AND v_total > 0 THEN
    INSERT INTO public.cod_collections (
      partner_id, order_id, amount_collected, status
    ) VALUES (
      v_partner_id, v_order_id, v_total, 'pending_remittance'
    );
    -- 3. Mark payment as captured since cash was collected
    UPDATE public.payments SET status = 'captured' WHERE order_id = v_order_id;
  END IF;
END;
$$;
