-- ============================================================
-- 060_generate_settlement.sql
-- 1. Add settlement_id FK to commissions so settled rows link back
-- 2. RPC to generate a settlement for a store + date range
-- ============================================================

-- 1. Add settlement_id column to commissions
ALTER TABLE public.commissions
  ADD COLUMN IF NOT EXISTS settlement_id UUID REFERENCES public.settlements(id);

CREATE INDEX IF NOT EXISTS idx_commissions_settlement ON public.commissions(settlement_id);

-- 2. RPC: generate_settlement
--    Groups all accrued commissions for a given store within the period,
--    creates a settlements row, marks those commissions as settled,
--    and links them back via settlement_id.
CREATE OR REPLACE FUNCTION public.generate_settlement(
  p_store_id UUID,
  p_period_start DATE,
  p_period_end DATE
)
RETURNS public.settlements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_platform_total NUMERIC(12,2) := 0;
  v_store_total    NUMERIC(12,2) := 0;
  v_order_count    INTEGER := 0;
  v_net            NUMERIC(12,2);
  v_settlement     public.settlements;
BEGIN
  -- 1. Only super admins
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can generate settlements';
  END IF;

  -- 2. Aggregate accrued commissions for this store within the period
  SELECT
    COALESCE(SUM(CASE WHEN payable_to = 'platform' THEN amount ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN payable_to = 'store'    THEN amount ELSE 0 END), 0),
    COUNT(DISTINCT order_id)
  INTO v_platform_total, v_store_total, v_order_count
  FROM public.commissions
  WHERE store_id = p_store_id
    AND status = 'accrued'
    AND created_at >= p_period_start
    AND created_at <  (p_period_end + INTERVAL '1 day');

  IF v_order_count = 0 THEN
    RAISE EXCEPTION 'No accrued commissions found for this store in the given period';
  END IF;

  -- net_amount = platform_owed − store_owed  (positive = store owes platform)
  v_net := v_platform_total - v_store_total;

  -- 3. Create the settlement row
  INSERT INTO public.settlements (
    store_id, period_start, period_end,
    total_commission_platform, total_commission_store,
    net_amount, total_orders, status
  )
  VALUES (
    p_store_id, p_period_start, p_period_end,
    v_platform_total, v_store_total,
    v_net, v_order_count, 'pending'
  )
  RETURNING * INTO v_settlement;

  -- 4. Mark those commission rows as settled and link to the settlement
  UPDATE public.commissions
  SET status = 'settled', settlement_id = v_settlement.id
  WHERE store_id = p_store_id
    AND status = 'accrued'
    AND created_at >= p_period_start
    AND created_at <  (p_period_end + INTERVAL '1 day');

  RETURN v_settlement;
END;
$$;
