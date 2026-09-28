-- ============================================================
-- 090_delivery_partner_earnings.sql
-- Add delivery_partner_earning column to orders, defaulting to 0.
-- This allows Admin to specify the exact earning amount for each order.
-- Modifies confirm_delivery to use this column instead of delivery_charge.
-- ============================================================

ALTER TABLE public.orders
ADD COLUMN IF NOT EXISTS delivery_partner_earning NUMERIC(10,2) NOT NULL DEFAULT 0;

-- Optionally, populate it with existing delivery_charges so history is somewhat sane, 
-- though the requirement only applies moving forward. 
-- For now, let's just copy the delivery_charge into delivery_partner_earning for existing orders
-- so old delivered orders have some earning value (optional, but harmless).
UPDATE public.orders
SET delivery_partner_earning = COALESCE(delivery_charge, 0)
WHERE delivery_partner_earning = 0;

-- Update confirm_delivery to use delivery_partner_earning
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
  v_earning NUMERIC(10,2);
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
  SELECT payment_method, total, delivery_charge, platform_fee, delivery_partner_earning
  INTO v_payment_method, v_total, v_delivery_charge, v_platform_fee, v_earning
  FROM public.orders
  WHERE id = v_order_id;

  -- Grand total = item subtotal + delivery charge + platform fee
  v_grand_total := v_total + COALESCE(v_delivery_charge, 0) + COALESCE(v_platform_fee, 0);

  -- Update statuses
  UPDATE public.delivery_assignments SET status = 'delivered' WHERE id = p_assignment_id;
  UPDATE public.orders SET status = 'delivered' WHERE id = v_order_id;

  -- 1. Record the commission earned in the ledger
  IF COALESCE(v_earning, 0) > 0 THEN
    INSERT INTO public.delivery_partner_ledgers (
      partner_id, order_id, transaction_type, amount, description, created_by
    ) VALUES (
      v_partner_id, v_order_id, 'commission_earned', v_earning, 'Earned commission for delivery', auth.uid()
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

-- Provide a simple RPC for admins to set the earning
CREATE OR REPLACE FUNCTION public.admin_set_delivery_partner_earning(
  p_order_id UUID,
  p_earning NUMERIC(10,2)
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only admins can set delivery partner earning';
  END IF;

  UPDATE public.orders
  SET delivery_partner_earning = p_earning
  WHERE id = p_order_id;
END;
$$;

NOTIFY pgrst, 'reload schema';
