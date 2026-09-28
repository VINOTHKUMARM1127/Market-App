-- ============================================================
-- 086_fix_nearby_orders_distance_type_mismatch.sql
--
-- Root cause of "structure of query does not match function
-- result type (42804)" on public.nearby_available_orders():
--
--   RETURNS TABLE (..., distance_km NUMERIC, ...)
--
-- but the RETURN QUERY computed distance_km as
--   6371 * acos(...)   -- radians/cos/sin/acos all return
--                       -- double precision, not numeric
--
-- RETURN QUERY (unlike a plain scalar RETURN) requires an
-- exact/castable column type match against the declared
-- RETURNS TABLE list -- it does not implicitly cast
-- double precision -> numeric. Every call has been failing
-- with 42804 since 085_driver_visibility_gate.sql shipped;
-- it only became visible once the app stopped swallowing the
-- RPC error.
--
-- Fix: cast the computed distance to NUMERIC, matching what
-- public.available_delivery_partners() (074) already does
-- correctly for the same expression. While here, the distance
-- is computed once in a subquery and reused for the radius
-- filter and ORDER BY, instead of being duplicated verbatim in
-- both the SELECT list and the WHERE clause -- the duplication
-- is exactly how the SELECT-list copy went uncast while nobody
-- noticed the WHERE-clause copy (which never needed a cast).
-- ============================================================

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
    eligible.distance_km, eligible.store_name, eligible.pickup_address,
    eligible.pickup_lat, eligible.pickup_lng
  FROM (
    SELECT
      o.id, o.store_id, o.delivery_address, o.delivery_lat, o.delivery_lng, o.total,
      (6371 * acos(LEAST(1.0, GREATEST(-1.0,
        cos(radians(p_lat)) * cos(radians(COALESCE(s.lat, v_warehouse_lat))) *
        cos(radians(COALESCE(s.lng, v_warehouse_lng)) - radians(p_lng)) +
        sin(radians(p_lat)) * sin(radians(COALESCE(s.lat, v_warehouse_lat)))
      ))))::NUMERIC AS distance_km,           -- <<< the fix: explicit cast
      COALESCE(s.name, 'Owner Warehouse') AS store_name,
      COALESCE(s.address, v_warehouse_address) AS pickup_address,
      COALESCE(s.lat, v_warehouse_lat) AS pickup_lat,
      COALESCE(s.lng, v_warehouse_lng) AS pickup_lng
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
  WHERE eligible.distance_km <= p_radius_km   -- computed once, reused (no duplicated expression to drift)
  ORDER BY eligible.distance_km;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.nearby_available_orders(DOUBLE PRECISION, DOUBLE PRECISION, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nearby_available_orders(DOUBLE PRECISION, DOUBLE PRECISION, NUMERIC) TO authenticated;

-- Required again: this is a function body/signature change PostgREST caches.
NOTIFY pgrst, 'reload schema';