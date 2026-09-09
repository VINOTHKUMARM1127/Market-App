-- ============================================================
-- 022_delivery_payouts_and_cod.sql
-- Tracking COD cash collected by delivery partners and their commission payouts
-- ============================================================

CREATE TYPE public.ledger_transaction_type AS ENUM ('commission_earned', 'withdrawal_request', 'withdrawal_completed', 'cod_netting');
CREATE TYPE public.cod_status AS ENUM ('pending_remittance', 'remitted_to_platform', 'netted_from_wallet');

-- 1. Wallet Ledger: Tracks what the platform owes the delivery partner
CREATE TABLE public.delivery_partner_ledgers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID NOT NULL REFERENCES public.delivery_partners(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  transaction_type public.ledger_transaction_type NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  reference_id TEXT,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.users(id)
);

CREATE INDEX idx_delivery_partner_ledgers_partner ON public.delivery_partner_ledgers(partner_id);
CREATE INDEX idx_delivery_partner_ledgers_order ON public.delivery_partner_ledgers(order_id);

ALTER TABLE public.delivery_partner_ledgers ENABLE ROW LEVEL SECURITY;

CREATE POLICY super_admin_delivery_partner_ledgers_all
  ON public.delivery_partner_ledgers FOR ALL
  USING (is_super_admin()) WITH CHECK (is_super_admin());

CREATE POLICY delivery_partner_ledgers_own_select
  ON public.delivery_partner_ledgers FOR SELECT
  USING (partner_id IN (
    SELECT id FROM public.delivery_partners WHERE user_id = auth.uid()
  ));

-- 2. COD Collections: Tracks cash the delivery partner is holding on the platform's behalf
CREATE TABLE public.cod_collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID NOT NULL REFERENCES public.delivery_partners(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  amount_collected NUMERIC(12,2) NOT NULL DEFAULT 0,
  status public.cod_status NOT NULL DEFAULT 'pending_remittance',
  remitted_at TIMESTAMPTZ,
  netted_ledger_id UUID REFERENCES public.delivery_partner_ledgers(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_cod_collections_partner ON public.cod_collections(partner_id);
CREATE INDEX idx_cod_collections_order ON public.cod_collections(order_id);
CREATE INDEX idx_cod_collections_status ON public.cod_collections(status);

CREATE TRIGGER set_cod_collections_updated_at
  BEFORE UPDATE ON public.cod_collections
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.cod_collections ENABLE ROW LEVEL SECURITY;

CREATE POLICY super_admin_cod_collections_all
  ON public.cod_collections FOR ALL
  USING (is_super_admin()) WITH CHECK (is_super_admin());

CREATE POLICY cod_collections_own_select
  ON public.cod_collections FOR SELECT
  USING (partner_id IN (
    SELECT id FROM public.delivery_partners WHERE user_id = auth.uid()
  ));

-- 3. Consolidated Balance View (security_invoker so it respects the RLS above,
--    instead of running with the view owner's privileges and bypassing it)
CREATE OR REPLACE VIEW public.delivery_partner_balances
WITH (security_invoker = true) AS
SELECT
  dp.id AS partner_id,
  dp.name,
  dp.phone,
  COALESCE(SUM(l.amount), 0) AS total_commission_owed,
  (
    SELECT COALESCE(SUM(amount_collected), 0)
    FROM public.cod_collections
    WHERE partner_id = dp.id AND status = 'pending_remittance'
  ) AS pending_cod_cash
FROM public.delivery_partners dp
LEFT JOIN public.delivery_partner_ledgers l ON l.partner_id = dp.id
GROUP BY dp.id;

-- 4. Netting RPC — admin-only, enforced INSIDE the function, not just by SECURITY DEFINER.
--    p_admin_id is no longer a parameter: it's derived from auth.uid() after verifying
--    the caller is actually a super admin, so it can't be spoofed.
CREATE OR REPLACE FUNCTION public.net_delivery_partner_balances(
  p_partner_id UUID
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_pending_cod NUMERIC(12,2);
  v_ledger_id UUID;
BEGIN
  IF NOT is_super_admin() THEN
    RAISE EXCEPTION 'Only a super admin can net delivery partner balances';
  END IF;

  SELECT COALESCE(SUM(amount_collected), 0) INTO v_pending_cod
  FROM public.cod_collections
  WHERE partner_id = p_partner_id AND status = 'pending_remittance';

  IF v_pending_cod > 0 THEN
    INSERT INTO public.delivery_partner_ledgers (
      partner_id, transaction_type, amount, description, created_by
    ) VALUES (
      p_partner_id, 'cod_netting', -v_pending_cod,
      'Auto-netted pending COD cash against wallet balance', auth.uid()
    ) RETURNING id INTO v_ledger_id;

    UPDATE public.cod_collections
    SET status = 'netted_from_wallet', remitted_at = now(), netted_ledger_id = v_ledger_id
    WHERE partner_id = p_partner_id AND status = 'pending_remittance';
  END IF;
END;
$$;

-- -------------------------------------------------------
-- 5. UPDATE confirm_delivery RPC to record payouts and COD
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
  END IF;
END;
$$;