-- ============================================================
-- 057_pickup_distance_and_assignment_coords.sql
-- Fix delivery assignment coordinate population and pickup matching
-- ============================================================

-- 1. Helper function to resolve the pickup point (store or warehouse)
CREATE OR REPLACE FUNCTION public.resolve_order_pickup_point(p_order_id UUID)
RETURNS TABLE (lat DOUBLE PRECISION, lng DOUBLE PRECISION, address TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_store_lat DOUBLE PRECISION;
    v_store_lng DOUBLE PRECISION;
    v_store_address TEXT;
    v_warehouse_address TEXT;
    v_warehouse_lat DOUBLE PRECISION;
    v_warehouse_lng DOUBLE PRECISION;
BEGIN
    -- Pull the order's store location (if any). Falling through per-field
    -- below (not per-row) means a store that exists but hasn't set its
    -- pin yet still resolves to the warehouse, instead of NULL/NULL.
    SELECT s.lat, s.lng, s.address
    INTO v_store_lat, v_store_lng, v_store_address
    FROM public.orders o
    LEFT JOIN public.stores s ON s.id = o.store_id
    WHERE o.id = p_order_id;

    SELECT (value#>>'{}')::TEXT INTO v_warehouse_address FROM public.app_settings WHERE key = 'warehouse_address';
    SELECT (value#>>'{}')::DOUBLE PRECISION INTO v_warehouse_lat FROM public.app_settings WHERE key = 'warehouse_lat';
    SELECT (value#>>'{}')::DOUBLE PRECISION INTO v_warehouse_lng FROM public.app_settings WHERE key = 'warehouse_lng';

    RETURN QUERY SELECT
        COALESCE(v_store_lat, v_warehouse_lat),
        COALESCE(v_store_lng, v_warehouse_lng),
        COALESCE(v_store_address, v_warehouse_address);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.resolve_order_pickup_point(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_order_pickup_point(UUID) TO authenticated;

-- 2. Update nearby_available_orders to compute distance against pickup, not drop-off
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
  SELECT (value#>>'{}')::TEXT INTO v_warehouse_address FROM public.app_settings WHERE key = 'warehouse_address';
  SELECT (value#>>'{}')::DOUBLE PRECISION INTO v_warehouse_lat FROM public.app_settings WHERE key = 'warehouse_lat';
  SELECT (value#>>'{}')::DOUBLE PRECISION INTO v_warehouse_lng FROM public.app_settings WHERE key = 'warehouse_lng';

  RETURN QUERY
  SELECT o.id, o.store_id, o.delivery_address, o.delivery_lat, o.delivery_lng, o.total,
    -- Distance to the PICKUP point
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
  HAVING (6371 * acos(LEAST(1.0, GREATEST(-1.0,
      cos(radians(p_lat)) * cos(radians(COALESCE(s.lat, v_warehouse_lat))) *
      cos(radians(COALESCE(s.lng, v_warehouse_lng)) - radians(p_lng)) +
      sin(radians(p_lat)) * sin(radians(COALESCE(s.lat, v_warehouse_lat)))
    )))) <= p_radius_km
  ORDER BY distance_km;
END;
$$;

-- 3. Update accept_delivery_order to write pickup/drop coordinates
CREATE OR REPLACE FUNCTION public.accept_delivery_order(p_order_id UUID)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_partner_id UUID;
  v_assignment_id UUID;
  v_pickup_lat DOUBLE PRECISION;
  v_pickup_lng DOUBLE PRECISION;
  v_drop_lat DOUBLE PRECISION;
  v_drop_lng DOUBLE PRECISION;
BEGIN
  SELECT id INTO v_partner_id FROM public.delivery_partners
  WHERE user_id = auth.uid() AND verified = true AND location_sharing_active = true;

  IF v_partner_id IS NULL THEN
    RAISE EXCEPTION 'Caller is not a verified, active delivery partner';
  END IF;

  -- Resolve coordinates
  SELECT lat, lng INTO v_pickup_lat, v_pickup_lng FROM public.resolve_order_pickup_point(p_order_id);
  SELECT delivery_lat, delivery_lng INTO v_drop_lat, v_drop_lng FROM public.orders WHERE id = p_order_id;

  BEGIN
    INSERT INTO public.delivery_assignments (
      order_id, partner_id, status, pickup_lat, pickup_lng, drop_lat, drop_lng
    )
    VALUES (
      p_order_id, v_partner_id, 'assigned', v_pickup_lat, v_pickup_lng, v_drop_lat, v_drop_lng
    )
    RETURNING id INTO v_assignment_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'ALREADY_ASSIGNED';
  END;

  UPDATE public.orders SET status = 'out_for_delivery' WHERE id = p_order_id;

  RETURN v_assignment_id;
END;
$$;

-- 4. Update assign_delivery_partner to write pickup/drop coordinates
CREATE OR REPLACE FUNCTION public.assign_delivery_partner(
  p_order_id UUID,
  p_partner_id UUID
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_order RECORD;
  v_partner RECORD;
  v_caller_id UUID := auth.uid();
  v_is_admin BOOLEAN := public.is_super_admin();
  v_pickup_lat DOUBLE PRECISION;
  v_pickup_lng DOUBLE PRECISION;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_order.status != 'ready' THEN
    RAISE EXCEPTION 'Order must be in ready state (current: %)', v_order.status;
  END IF;

  IF NOT v_is_admin THEN
    IF v_order.store_id IS NULL THEN
      RAISE EXCEPTION 'Only admins can assign delivery for owner stock orders';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.stores
      WHERE id = v_order.store_id
        AND owner_id = v_caller_id
        AND fulfillment_mode = 'self_fulfilled'
    ) THEN
      RAISE EXCEPTION 'Permission denied. You must be the owner of this self-fulfilled store.';
    END IF;
  END IF;

  SELECT * INTO v_partner FROM public.delivery_partners WHERE id = p_partner_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery partner not found';
  END IF;

  IF NOT v_partner.verified THEN
    RAISE EXCEPTION 'Delivery partner is not verified';
  END IF;

  -- Resolve pickup coordinates
  SELECT lat, lng INTO v_pickup_lat, v_pickup_lng FROM public.resolve_order_pickup_point(p_order_id);

  BEGIN
    INSERT INTO public.delivery_assignments (
      order_id, partner_id, status, pickup_lat, pickup_lng, drop_lat, drop_lng
    ) VALUES (
      p_order_id, p_partner_id, 'assigned', v_pickup_lat, v_pickup_lng, v_order.delivery_lat, v_order.delivery_lng
    );
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Order already has an active delivery assignment';
  END;

  UPDATE public.orders SET status = 'out_for_delivery' WHERE id = p_order_id;

  INSERT INTO public.order_status_history (
    order_id, status, notes, changed_by
  ) VALUES (
    p_order_id, 'out_for_delivery', 'Manually assigned to delivery partner: ' || v_partner.name, v_caller_id
  );

  PERFORM public.notify_user(
    v_partner.user_id,
    'New Delivery Assigned',
    'You have been manually assigned a new order. Please check your delivery dashboard.',
    'delivery_assigned',
    jsonb_build_object('order_id', p_order_id)
  );

  RETURN json_build_object('success', true);
END;
$$;
