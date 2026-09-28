-- ============================================================
-- 059_create_commission_agreement.sql
-- RPC to safely create a new commission agreement and terminate old ones
-- ============================================================

CREATE OR REPLACE FUNCTION public.create_commission_agreement(
  p_store_id UUID,
  p_rate NUMERIC(10,2),
  p_structure public.commission_structure,
  p_effective_from DATE
)
RETURNS public.commission_agreements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_agreement public.commission_agreements;
BEGIN
  -- 1. Ensure caller is super admin
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can create commission agreements';
  END IF;

  -- 2. Terminate any existing active or paused agreements for this store
  -- This relies on the `handle_commission_agreement_change` trigger to log history
  UPDATE public.commission_agreements
  SET status = 'terminated'
  WHERE store_id = p_store_id
    AND status IN ('active', 'paused');

  -- 3. Insert the new agreement
  INSERT INTO public.commission_agreements (
    store_id, rate, structure, status, effective_from
  )
  VALUES (
    p_store_id, p_rate, p_structure, 'active', p_effective_from
  )
  RETURNING * INTO v_new_agreement;

  RETURN v_new_agreement;
END;
$$;
