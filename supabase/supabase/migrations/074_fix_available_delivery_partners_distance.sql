-- ============================================================
-- 074_fix_available_delivery_partners_distance.sql
-- Fix available_delivery_partners RPC to compute distance from pickup
-- ============================================================

-- Drop the old parameterless version first
DROP FUNCTION IF EXISTS public.available_delivery_partners();

-- Create the new version taking p_order_id
CREATE OR REPLACE FUNCTION public.available_delivery_partners(p_order_id UUID)
RETURNS TABLE (
  id UUID,
  name TEXT,
  phone TEXT,
  current_lat DOUBLE PRECISION,
  current_lng DOUBLE PRECISION,
  location_sharing_active BOOLEAN,
  location_updated_at TIMESTAMPTZ,
  distance_km NUMERIC
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_pickup_lat DOUBLE PRECISION;
  v_pickup_lng DOUBLE PRECISION;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Permission denied: only admins may list delivery partners for assignment';
  END IF;

  -- Resolve the pickup point for this order
  SELECT lat, lng INTO v_pickup_lat, v_pickup_lng 
  FROM public.resolve_order_pickup_point(p_order_id);

  RETURN QUERY
  SELECT
    dp.id,
    dp.name,
    dp.phone,
    dp.current_lat,
    dp.current_lng,
    dp.location_sharing_active,
    dp.location_updated_at,
    (6371 * acos(LEAST(1.0, GREATEST(-1.0,
      cos(radians(v_pickup_lat)) * cos(radians(dp.current_lat)) *
      cos(radians(dp.current_lng) - radians(v_pickup_lng)) +
      sin(radians(v_pickup_lat)) * sin(radians(dp.current_lat))
    ))))::NUMERIC AS distance_km
  FROM public.delivery_partners dp
  WHERE dp.verified = true
  ORDER BY distance_km ASC NULLS LAST, dp.name ASC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.available_delivery_partners(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.available_delivery_partners(UUID) TO authenticated;
