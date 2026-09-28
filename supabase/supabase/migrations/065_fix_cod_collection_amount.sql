-- ============================================================
-- 065_fix_cod_collection_amount.sql
-- Bug: cod_collections.amount_collected was set to orders.total
-- (item subtotal only), but the customer actually pays
-- total + delivery_charge + platform_fee for COD orders.
-- Fix: compute the grand total and use it for amount_collected,
-- and also for the guard condition so zero-total orders with
-- non-zero fees still get recorded.
-- ============================================================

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
  v_platform_fee NUMERIC(10,2);
  v_grand_total NUMERIC(12,2);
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
  SELECT payment_method, total, delivery_charge, platform_fee
  INTO v_payment_method, v_total, v_delivery_charge, v_platform_fee
  FROM public.orders
  WHERE id = v_order_id;

  -- Grand total = item subtotal + delivery charge + platform fee
  v_grand_total := v_total + COALESCE(v_delivery_charge, 0) + COALESCE(v_platform_fee, 0);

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

  -- 2. Record COD cash collected (full amount the customer paid)
  IF v_payment_method = 'cod' AND v_grand_total > 0 THEN
    INSERT INTO public.cod_collections (
      partner_id, order_id, amount_collected, status
    ) VALUES (
      v_partner_id, v_order_id, v_grand_total, 'pending_remittance'
    );
    -- 3. Mark payment as captured since cash was collected
    UPDATE public.payments SET status = 'captured' WHERE order_id = v_order_id;
  END IF;
END;
$$;

-- Also fix any existing cod_collections rows that were recorded with only
-- the item subtotal.  This back-fills the correct grand total for all
-- pending rows so reconciliation starts clean.
UPDATE public.cod_collections cc
SET amount_collected = o.total + COALESCE(o.delivery_charge, 0) + COALESCE(o.platform_fee, 0)
FROM public.orders o
WHERE cc.order_id = o.id
  AND cc.amount_collected = o.total                              -- only rows with the old (wrong) value
  AND o.total + COALESCE(o.delivery_charge, 0) + COALESCE(o.platform_fee, 0) <> o.total;  -- skip if fees are 0
