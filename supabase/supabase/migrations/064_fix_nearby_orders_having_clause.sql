-- ============================================================
-- 064_fix_nearby_orders_having_clause.sql
-- Fix: nearby_available_orders used HAVING without GROUP BY,
-- which can error or silently return zero rows on some PG
-- versions. Change it to a WHERE clause (the haversine is a
-- plain per-row expression, not an aggregate).
-- ============================================================

DROP FUNCTION IF EXISTS public.nearby_available_orders(DOUBLE PRECISION, DOUBLE PRECISION, NUMERIC);

CREATE OR REPLACE FUNCTION public.nearby_available_orders(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_radius_km NUMERIC DEFAULT 10
) RETURNS TABLE (
  order_id UUID, store_id UUID, delivery_address TEXT,
  delivery_lat DOUBLE PRECISION, delivery_lng DOUBLE PRECISION,
  total NUMERIC, distance_km NUMERIC,
  store_name TEXT, pickup_address TEXT, pickup_lat DOUBLE PRECISION, pickup_lng DOUBLE PRECISION
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_warehouse_address TEXT;
    v_warehouse_lat DOUBLE PRECISION;
    v_warehouse_lng DOUBLE PRECISION;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.delivery_partners
    WHERE user_id = auth.uid() AND verified = true AND location_sharing_active = true
  ) THEN
    RAISE EXCEPTION 'Caller is not a verified, active delivery partner';
  END IF;

  -- Fetch default warehouse details for the select list
  SELECT (value#>>'{}'::TEXT[])::TEXT INTO v_warehouse_address FROM public.app_settings WHERE key = 'warehouse_address';
  SELECT (value#>>'{}'::TEXT[])::DOUBLE PRECISION INTO v_warehouse_lat FROM public.app_settings WHERE key = 'warehouse_lat';
  SELECT (value#>>'{}'::TEXT[])::DOUBLE PRECISION INTO v_warehouse_lng FROM public.app_settings WHERE key = 'warehouse_lng';

  RETURN QUERY
  SELECT o.id, o.store_id, o.delivery_address, o.delivery_lat, o.delivery_lng, o.total,
    -- Distance to the PICKUP point (haversine, per-row)
    (6371 * acos(LEAST(1.0, GREATEST(-1.0,
      cos(radians(p_lat)) * cos(radians(COALESCE(s.lat, v_warehouse_lat))) *
      cos(radians(COALESCE(s.lng, v_warehouse_lng)) - radians(p_lng)) +
      sin(radians(p_lat)) * sin(radians(COALESCE(s.lat, v_warehouse_lat)))
    )))) AS distance_km,
    COALESCE(s.name, 'Owner Warehouse') AS store_name,
    COALESCE(s.address, v_warehouse_address) AS pickup_address,
    COALESCE(s.lat, v_warehouse_lat) AS pickup_lat,
    COALESCE(s.lng, v_warehouse_lng) AS pickup_lng
  FROM public.orders o
  LEFT JOIN public.stores s ON o.store_id = s.id
  WHERE o.status = 'ready'
    AND NOT EXISTS (
      SELECT 1 FROM public.delivery_assignments da
      WHERE da.order_id = o.id AND da.status != 'cancelled'
    )
    -- Distance filter: moved from HAVING to WHERE (no aggregation here)
    AND (6371 * acos(LEAST(1.0, GREATEST(-1.0,
      cos(radians(p_lat)) * cos(radians(COALESCE(s.lat, v_warehouse_lat))) *
      cos(radians(COALESCE(s.lng, v_warehouse_lng)) - radians(p_lng)) +
      sin(radians(p_lat)) * sin(radians(COALESCE(s.lat, v_warehouse_lat)))
    )))) <= p_radius_km
  ORDER BY distance_km;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.nearby_available_orders(DOUBLE PRECISION, DOUBLE PRECISION, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nearby_available_orders(DOUBLE PRECISION, DOUBLE PRECISION, NUMERIC) TO authenticated;
