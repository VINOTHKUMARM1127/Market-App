-- ============================================================
-- 040_admin_order_status.sql
-- Admin-scoped order status update, seed warehouse pickup,
-- and update nearby_available_orders to return pickup info
-- ============================================================

-- -------------------------------------------------------
-- 1. Admin order status update RPC (Task 1)
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_order_status(
    p_order_id UUID,
    p_new_status public.order_status
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_store_id UUID;
    v_fulfillment_mode public.fulfillment_mode;
BEGIN
    IF NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'Caller must be super admin';
    END IF;

    IF p_new_status NOT IN ('processing', 'ready', 'cancelled') THEN
        RAISE EXCEPTION 'Admins may only transition to processing, ready, or cancelled';
    END IF;

    -- Validate order ownership scope
    SELECT o.store_id, s.fulfillment_mode INTO v_store_id, v_fulfillment_mode
    FROM public.orders o
    LEFT JOIN public.stores s ON o.store_id = s.id
    WHERE o.id = p_order_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    IF v_store_id IS NOT NULL AND v_fulfillment_mode = 'self_fulfilled' THEN
        RAISE EXCEPTION 'Admin cannot modify self-fulfilled store orders';
    END IF;

    UPDATE public.orders SET status = p_new_status
    WHERE id = p_order_id;

    INSERT INTO public.order_status_history (order_id, status, changed_by, notes)
    VALUES (p_order_id, p_new_status, auth.uid(), 'Admin status update');
END;
$$;

-- Only super admin (inside the function) can execute effectively
REVOKE EXECUTE ON FUNCTION public.admin_update_order_status(UUID, public.order_status) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_order_status(UUID, public.order_status) TO authenticated;

-- -------------------------------------------------------
-- 2. Seed warehouse default address (Task 5)
-- -------------------------------------------------------
INSERT INTO public.app_settings (key, value, description) VALUES
  ('warehouse_address', '"Main Warehouse, Erode"'::jsonb, 'Default pickup address for owner-stock orders'),
  ('warehouse_lat', '11.3410'::jsonb, 'Warehouse latitude'),
  ('warehouse_lng', '77.7172'::jsonb, 'Warehouse longitude')
ON CONFLICT (key) DO NOTHING;

-- -------------------------------------------------------
-- 3. Update nearby_available_orders to include pickup info (Task 6)
-- -------------------------------------------------------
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

  -- Fetch default warehouse details
  SELECT (value#>>'{}')::TEXT INTO v_warehouse_address FROM public.app_settings WHERE key = 'warehouse_address';
  SELECT (value#>>'{}')::DOUBLE PRECISION INTO v_warehouse_lat FROM public.app_settings WHERE key = 'warehouse_lat';
  SELECT (value#>>'{}')::DOUBLE PRECISION INTO v_warehouse_lng FROM public.app_settings WHERE key = 'warehouse_lng';

  RETURN QUERY
  SELECT o.id, o.store_id, o.delivery_address, o.delivery_lat, o.delivery_lng, o.total,
    (6371 * acos(LEAST(1.0, GREATEST(-1.0,
      cos(radians(p_lat)) * cos(radians(o.delivery_lat)) *
      cos(radians(o.delivery_lng) - radians(p_lng)) +
      sin(radians(p_lat)) * sin(radians(o.delivery_lat))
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
  HAVING (6371 * acos(LEAST(1.0, GREATEST(-1.0,
      cos(radians(p_lat)) * cos(radians(o.delivery_lat)) *
      cos(radians(o.delivery_lng) - radians(p_lng)) +
      sin(radians(p_lat)) * sin(radians(o.delivery_lat))
    )))) <= p_radius_km
  ORDER BY distance_km;
END;
$$;
