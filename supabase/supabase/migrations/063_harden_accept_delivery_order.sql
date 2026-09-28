-- ============================================================
-- 063_harden_accept_delivery_order.sql
-- Harden accept_delivery_order to enforce:
--   1. order.status = 'ready'
--   2. order is unassigned (no active delivery_assignment)
--   3. partner's last known location is within their search_radius_km
--      of the pickup point (same haversine formula as nearby_available_orders)
-- Uses an atomic UPDATE ... WHERE status = 'ready' RETURNING * pattern
-- so two partners cannot both win the same order.
-- ============================================================

CREATE OR REPLACE FUNCTION public.accept_delivery_order(p_order_id UUID)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_partner        RECORD;
  v_order          RECORD;
  v_assignment_id  UUID;
  v_pickup_lat     DOUBLE PRECISION;
  v_pickup_lng     DOUBLE PRECISION;
  v_distance_km    NUMERIC;
BEGIN
  -- ----------------------------------------------------------------
  -- 1. Validate the caller is a verified, location-sharing partner
  -- ----------------------------------------------------------------
  SELECT id, current_lat, current_lng, search_radius_km
    INTO v_partner
    FROM public.delivery_partners
   WHERE user_id = auth.uid()
     AND verified = true
     AND location_sharing_active = true;

  IF v_partner IS NULL THEN
    RAISE EXCEPTION 'Caller is not a verified, active delivery partner';
  END IF;

  IF v_partner.current_lat IS NULL OR v_partner.current_lng IS NULL THEN
    RAISE EXCEPTION 'LOCATION_UNKNOWN: Share your location before accepting orders';
  END IF;

  -- ----------------------------------------------------------------
  -- 2. Atomically claim the order:
  --    UPDATE only if it is still 'ready' — this is the serialisation
  --    point that prevents two partners from both succeeding.
  -- ----------------------------------------------------------------
  UPDATE public.orders
     SET status = 'out_for_delivery'
   WHERE id = p_order_id
     AND status = 'ready'
  RETURNING * INTO v_order;

  IF v_order IS NULL THEN
    -- Either the order doesn't exist, or it has already moved past 'ready'
    RAISE EXCEPTION 'ORDER_NOT_READY: Order does not exist or is no longer in ready state';
  END IF;

  -- ----------------------------------------------------------------
  -- 3. Ensure no active assignment already exists
  --    (belt-and-suspenders with the partial unique index)
  -- ----------------------------------------------------------------
  IF EXISTS (
    SELECT 1 FROM public.delivery_assignments
     WHERE order_id = p_order_id AND status != 'cancelled'
  ) THEN
    -- Roll back the status change
    UPDATE public.orders SET status = 'ready' WHERE id = p_order_id;
    RAISE EXCEPTION 'ALREADY_ASSIGNED';
  END IF;

  -- ----------------------------------------------------------------
  -- 4. Resolve the pickup point and compute haversine distance
  -- ----------------------------------------------------------------
  SELECT lat, lng
    INTO v_pickup_lat, v_pickup_lng
    FROM public.resolve_order_pickup_point(p_order_id);

  IF v_pickup_lat IS NULL OR v_pickup_lng IS NULL THEN
    -- Cannot compute distance — roll back
    UPDATE public.orders SET status = 'ready' WHERE id = p_order_id;
    RAISE EXCEPTION 'PICKUP_UNKNOWN: Unable to resolve the pickup location for this order';
  END IF;

  v_distance_km := (
    6371 * acos(LEAST(1.0, GREATEST(-1.0,
      cos(radians(v_partner.current_lat)) * cos(radians(v_pickup_lat)) *
      cos(radians(v_pickup_lng) - radians(v_partner.current_lng)) +
      sin(radians(v_partner.current_lat)) * sin(radians(v_pickup_lat))
    )))
  );

  IF v_distance_km > v_partner.search_radius_km THEN
    -- Partner is too far — roll back
    UPDATE public.orders SET status = 'ready' WHERE id = p_order_id;
    RAISE EXCEPTION 'OUT_OF_RANGE: You are %.1f km away but your search radius is % km',
      v_distance_km, v_partner.search_radius_km;
  END IF;

  -- ----------------------------------------------------------------
  -- 5. Create the delivery assignment
  -- ----------------------------------------------------------------
  BEGIN
    INSERT INTO public.delivery_assignments (
      order_id, partner_id, status,
      pickup_lat, pickup_lng, drop_lat, drop_lng
    )
    VALUES (
      p_order_id, v_partner.id, 'assigned',
      v_pickup_lat, v_pickup_lng, v_order.delivery_lat, v_order.delivery_lng
    )
    RETURNING id INTO v_assignment_id;
  EXCEPTION WHEN unique_violation THEN
    -- The partial unique index fired — roll back the status change
    UPDATE public.orders SET status = 'ready' WHERE id = p_order_id;
    RAISE EXCEPTION 'ALREADY_ASSIGNED';
  END;

  RETURN v_assignment_id;
END;
$$;

-- Secure the RPC
REVOKE EXECUTE ON FUNCTION public.accept_delivery_order(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_delivery_order(UUID) TO authenticated;
