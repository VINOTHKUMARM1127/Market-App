-- ============================================================
-- 072_add_staleness_to_available_partners.sql
-- Add location_updated_at to available_delivery_partners()
-- ============================================================

DROP FUNCTION IF EXISTS public.available_delivery_partners();

CREATE FUNCTION public.available_delivery_partners()
RETURNS TABLE (
  id UUID,
  name TEXT,
  phone TEXT,
  current_lat DOUBLE PRECISION,
  current_lng DOUBLE PRECISION,
  location_sharing_active BOOLEAN,
  location_updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_role TEXT;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Look up caller's role
  SELECT u.role INTO v_role FROM public.users u WHERE u.id = v_caller_id;

  -- Allow: super_admin, telecalling
  IF v_role IN ('super_admin', 'telecalling') THEN
    RETURN QUERY
    SELECT
      dp.id,
      dp.name,
      dp.phone,
      dp.current_lat,
      dp.current_lng,
      dp.location_sharing_active,
      dp.location_updated_at
    FROM public.delivery_partners dp
    WHERE dp.verified = true
    ORDER BY dp.name;
    RETURN;
  END IF;

  -- Allow: store owner with at least one self-fulfilled store
  -- (they need to see partners to assign delivery for their own orders)
  IF EXISTS (
    SELECT 1 FROM public.stores
    WHERE owner_id = v_caller_id
      AND status = 'approved'
      AND fulfillment_mode = 'self_fulfilled'
  ) THEN
    RETURN QUERY
    SELECT
      dp.id,
      dp.name,
      dp.phone,
      dp.current_lat,
      dp.current_lng,
      dp.location_sharing_active,
      dp.location_updated_at
    FROM public.delivery_partners dp
    WHERE dp.verified = true
    ORDER BY dp.name;
    RETURN;
  END IF;

  -- Everyone else (customers, unapproved providers, etc.): reject
  RAISE EXCEPTION 'Permission denied: only admins, telecalling staff, or store owners may list delivery partners';
END;
$$;

-- Tighten EXECUTE privileges: only authenticated users can even attempt the call
-- (the function body rejects unauthorized roles with an exception)
REVOKE EXECUTE ON FUNCTION public.available_delivery_partners FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.available_delivery_partners TO authenticated;
