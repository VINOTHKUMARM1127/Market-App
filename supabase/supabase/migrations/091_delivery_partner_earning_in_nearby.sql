-- ============================================================
-- 091_delivery_partner_earning_in_nearby.sql
-- Add delivery_partner_earning to nearby_available_orders output
-- ============================================================

DROP FUNCTION IF EXISTS public.nearby_available_orders(DOUBLE PRECISION, DOUBLE PRECISION, NUMERIC);

CREATE OR REPLACE FUNCTION public.nearby_available_orders(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_radius_km NUMERIC DEFAULT 10
) RETURNS TABLE (
  order_id UUID, store_id UUID, delivery_address TEXT,
  delivery_lat DOUBLE PRECISION, delivery_lng DOUBLE PRECISION,
  total NUMERIC, distance_km NUMERIC, delivery_distance_km NUMERIC,
  store_name TEXT, pickup_address TEXT, pickup_lat DOUBLE PRECISION, pickup_lng DOUBLE PRECISION,
  delivery_partner_earning NUMERIC
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_warehouse_address TEXT;
    v_warehouse_lat DOUBLE PRECISION;
    v_warehouse_lng DOUBLE PRECISION;
    v_partner_id UUID;
BEGIN
  SELECT id INTO v_partner_id
    FROM public.delivery_partners
   WHERE user_id = auth.uid() AND verified = true AND location_sharing_active = true;

  IF v_partner_id IS NULL THEN
    RAISE EXCEPTION 'Caller is not a verified, active delivery partner';
  END IF;

  SELECT (value#>>'{}'::TEXT[])::TEXT INTO v_warehouse_address FROM public.app_settings WHERE key = 'warehouse_address';
  SELECT (value#>>'{}'::TEXT[])::DOUBLE PRECISION INTO v_warehouse_lat FROM public.app_settings WHERE key = 'warehouse_lat';
  SELECT (value#>>'{}'::TEXT[])::DOUBLE PRECISION INTO v_warehouse_lng FROM public.app_settings WHERE key = 'warehouse_lng';

  RETURN QUERY
  SELECT
    eligible.id, eligible.store_id, eligible.delivery_address,
    eligible.delivery_lat, eligible.delivery_lng, eligible.total,
    eligible.distance_km, eligible.delivery_distance_km, eligible.store_name, eligible.pickup_address,
    eligible.pickup_lat, eligible.pickup_lng,
    eligible.delivery_partner_earning
  FROM (
    SELECT
      o.id, o.store_id, o.delivery_address, o.delivery_lat, o.delivery_lng, o.total,
      (6371 * acos(LEAST(1.0, GREATEST(-1.0,
        cos(radians(p_lat)) * cos(radians(COALESCE(s.lat, v_warehouse_lat))) *
        cos(radians(COALESCE(s.lng, v_warehouse_lng)) - radians(p_lng)) +
        sin(radians(p_lat)) * sin(radians(COALESCE(s.lat, v_warehouse_lat)))
      ))))::NUMERIC AS distance_km,
      (6371 * acos(LEAST(1.0, GREATEST(-1.0,
        cos(radians(COALESCE(s.lat, v_warehouse_lat))) * cos(radians(o.delivery_lat)) *
        cos(radians(o.delivery_lng) - radians(COALESCE(s.lng, v_warehouse_lng))) +
        sin(radians(COALESCE(s.lat, v_warehouse_lat))) * sin(radians(o.delivery_lat))
      ))))::NUMERIC AS delivery_distance_km,
      COALESCE(s.name, 'Owner Warehouse') AS store_name,
      COALESCE(s.address, v_warehouse_address) AS pickup_address,
      COALESCE(s.lat, v_warehouse_lat) AS pickup_lat,
      COALESCE(s.lng, v_warehouse_lng) AS pickup_lng,
      o.delivery_partner_earning
    FROM public.orders o
    LEFT JOIN public.stores s ON o.store_id = s.id
    WHERE o.status = 'ready'
      AND o.driver_visibility = 'open'   -- admin must explicitly open
      AND NOT EXISTS (
        SELECT 1 FROM public.delivery_assignments da
        WHERE da.order_id = o.id AND da.status != 'cancelled'
      )
      -- General vs Own network gate
      AND public.is_partner_eligible_for_store(v_partner_id, o.store_id)
  ) eligible
  WHERE eligible.distance_km <= p_radius_km
  ORDER BY eligible.distance_km;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.nearby_available_orders(DOUBLE PRECISION, DOUBLE PRECISION, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nearby_available_orders(DOUBLE PRECISION, DOUBLE PRECISION, NUMERIC) TO authenticated;

NOTIFY pgrst, 'reload schema';
