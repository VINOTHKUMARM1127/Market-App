-- ============================================================
-- 023_fix_confirm_delivery_ledger.sql
-- Completes 022: updates confirm_delivery() to record commission
-- earned and COD cash collected. This is the piece that was
-- missing when 022 was run partially (types/tables/view/
-- net_delivery_partner_balances already exist — do not re-run those).
-- Safe to run: CREATE OR REPLACE only touches the function body.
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
  END IF;
END;
$$;
