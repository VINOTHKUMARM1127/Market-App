-- ============================================================
-- 085_driver_visibility_gate.sql
--
-- Gate delivery-partner visibility behind an explicit admin
-- choice. Until an admin sets an order to 'open' or assigns a
-- specific partner, the order is invisible to all delivery
-- partners — even while status = 'ready'.
--
-- New column: orders.driver_visibility ('none' | 'open' | 'specific')
-- New RPC:    admin_set_order_driver_visibility(p_order_id, p_mode)
--
-- Modified functions (one-line additions to existing logic):
--   - nearby_available_orders:  AND o.driver_visibility = 'open'
--   - accept_delivery_order:    AND driver_visibility = 'open' in atomic claim
--   - assign_delivery_partner:  SET driver_visibility = 'specific' alongside status
--   - release_delivery_assignment: SET driver_visibility = 'none' alongside status
--   - log_delivery_pool_event:  fire on driver_visibility changes too
-- ============================================================

-- ------------------------------------------------------------
-- 1. New enum + column
-- ------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'order_driver_visibility') THEN
    CREATE TYPE public.order_driver_visibility AS ENUM ('none', 'open', 'specific');
  END IF;
END $$;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS driver_visibility public.order_driver_visibility NOT NULL DEFAULT 'none';

CREATE INDEX IF NOT EXISTS idx_orders_driver_visibility ON public.orders(driver_visibility);

-- ------------------------------------------------------------
-- 2. admin_set_order_driver_visibility RPC
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_order_driver_visibility(
  p_order_id UUID,
  p_mode public.order_driver_visibility
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_order RECORD;
  v_caller_id UUID := auth.uid();
  v_role TEXT;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_mode NOT IN ('open', 'none') THEN
    RAISE EXCEPTION 'p_mode must be open or none';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_order.status != 'ready' THEN
    RAISE EXCEPTION 'Order must be in ready state (current: %)', v_order.status;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.delivery_assignments
    WHERE order_id = p_order_id AND status != 'cancelled'
  ) THEN
    RAISE EXCEPTION 'Order already has an active delivery assignment';
  END IF;

  -- Same three-way permission gate as assign_delivery_partner (migration 084)
  SELECT u.role INTO v_role FROM public.users u WHERE u.id = v_caller_id;
  IF v_role NOT IN ('super_admin', 'telecalling') THEN
    IF v_order.store_id IS NULL THEN
      RAISE EXCEPTION 'Only admins can change visibility for owner stock orders';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.stores
      WHERE id = v_order.store_id AND owner_id = v_caller_id AND fulfillment_mode = 'self_fulfilled'
    ) THEN
      RAISE EXCEPTION 'Permission denied. You must be an admin, telecalling staff, or the owner of this self-fulfilled store.';
    END IF;
  END IF;

  UPDATE public.orders SET driver_visibility = p_mode WHERE id = p_order_id;

  RETURN json_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_set_order_driver_visibility(UUID, public.order_driver_visibility) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_order_driver_visibility(UUID, public.order_driver_visibility) TO authenticated;

-- ------------------------------------------------------------
-- 3. nearby_available_orders: add driver_visibility = 'open' gate
-- ------------------------------------------------------------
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
  SELECT o.id, o.store_id, o.delivery_address, o.delivery_lat, o.delivery_lng, o.total,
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
    AND o.driver_visibility = 'open'   -- NEW: admin must explicitly open
    AND NOT EXISTS (
      SELECT 1 FROM public.delivery_assignments da
      WHERE da.order_id = o.id AND da.status != 'cancelled'
    )
    -- General vs Own network gate
    AND public.is_partner_eligible_for_store(v_partner_id, o.store_id)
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

-- ------------------------------------------------------------
-- 4. accept_delivery_order: add driver_visibility = 'open' check
--    in the atomic UPDATE claim so a partner can't bypass the gate
-- ------------------------------------------------------------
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
  v_store_id       UUID;
BEGIN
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

  SELECT store_id INTO v_store_id FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_READY: Order does not exist or is no longer in ready state';
  END IF;

  IF NOT public.is_partner_eligible_for_store(v_partner.id, v_store_id) THEN
    RAISE EXCEPTION 'NOT_ELIGIBLE: This order belongs to a store''s own delivery network';
  END IF;

  UPDATE public.orders
     SET status = 'out_for_delivery'
   WHERE id = p_order_id
     AND status = 'ready'
     AND driver_visibility = 'open'   -- NEW: must be explicitly opened by admin
  RETURNING * INTO v_order;

  IF v_order IS NULL THEN
    RAISE EXCEPTION 'ORDER_NOT_READY: Order does not exist or is no longer in ready state';
  END IF;

  IF NOT public.is_partner_eligible_for_store(v_partner.id, v_order.store_id) THEN
    UPDATE public.orders SET status = 'ready', driver_visibility = 'open' WHERE id = p_order_id;
    RAISE EXCEPTION 'NOT_ELIGIBLE: This order belongs to a store''s own delivery network';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.delivery_assignments
     WHERE order_id = p_order_id AND status != 'cancelled'
  ) THEN
    UPDATE public.orders SET status = 'ready', driver_visibility = 'open' WHERE id = p_order_id;
    RAISE EXCEPTION 'ALREADY_ASSIGNED';
  END IF;

  SELECT lat, lng
    INTO v_pickup_lat, v_pickup_lng
    FROM public.resolve_order_pickup_point(p_order_id);

  IF v_pickup_lat IS NULL OR v_pickup_lng IS NULL THEN
    UPDATE public.orders SET status = 'ready', driver_visibility = 'open' WHERE id = p_order_id;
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
    UPDATE public.orders SET status = 'ready', driver_visibility = 'open' WHERE id = p_order_id;
    RAISE EXCEPTION 'OUT_OF_RANGE: You are %.1f km away but your search radius is % km',
      v_distance_km, v_partner.search_radius_km;
  END IF;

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
    UPDATE public.orders SET status = 'ready', driver_visibility = 'open' WHERE id = p_order_id;
    RAISE EXCEPTION 'ALREADY_ASSIGNED';
  END;

  RETURN v_assignment_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.accept_delivery_order(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_delivery_order(UUID) TO authenticated;

-- ------------------------------------------------------------
-- 5. assign_delivery_partner: set driver_visibility = 'specific'
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assign_delivery_partner(
  p_order_id UUID,
  p_partner_id UUID
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_order RECORD;
  v_partner RECORD;
  v_store_delivery_mode public.delivery_mode;
  v_caller_id UUID := auth.uid();
  v_role TEXT;
  v_pickup_lat DOUBLE PRECISION;
  v_pickup_lng DOUBLE PRECISION;
BEGIN
  -- 1. Must be authenticated
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- 2. Fetch and validate order
  SELECT o.*, s.delivery_mode INTO v_order
  FROM public.orders o
  LEFT JOIN public.stores s ON s.id = o.store_id
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_order.status != 'ready' THEN
    RAISE EXCEPTION 'Order must be in ready state (current: %)', v_order.status;
  END IF;

  -- 3. Look up caller's role
  SELECT u.role INTO v_role FROM public.users u WHERE u.id = v_caller_id;

  -- 4. Permission gate
  IF v_role NOT IN ('super_admin', 'telecalling') THEN
    IF v_order.store_id IS NULL THEN
      RAISE EXCEPTION 'Only admins can assign delivery for owner stock orders';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.stores
      WHERE id = v_order.store_id
        AND owner_id = v_caller_id
        AND fulfillment_mode = 'self_fulfilled'
    ) THEN
      RAISE EXCEPTION 'Permission denied. You must be an admin, telecalling staff, or the owner of this self-fulfilled store.';
    END IF;
  END IF;

  -- 5. Validate partner
  SELECT * INTO v_partner FROM public.delivery_partners WHERE id = p_partner_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery partner not found';
  END IF;

  IF NOT v_partner.verified THEN
    RAISE EXCEPTION 'Delivery partner is not verified';
  END IF;

  -- 5b. Validate 'own' mode roster
  IF v_order.delivery_mode = 'own' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.store_delivery_partners
      WHERE store_id = v_order.store_id AND partner_id = p_partner_id
    ) THEN
      RAISE EXCEPTION 'Cannot assign: this partner is not on your own delivery roster.';
    END IF;
  END IF;

  -- 6. Resolve pickup coordinates
  SELECT lat, lng INTO v_pickup_lat, v_pickup_lng
  FROM public.resolve_order_pickup_point(p_order_id);

  -- 7. Create assignment
  BEGIN
    INSERT INTO public.delivery_assignments (
      order_id, partner_id, status, pickup_lat, pickup_lng, drop_lat, drop_lng
    ) VALUES (
      p_order_id, p_partner_id, 'assigned',
      v_pickup_lat, v_pickup_lng,
      v_order.delivery_lat, v_order.delivery_lng
    );
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Order already has an active delivery assignment';
  END;

  -- 8. Update order status + driver_visibility
  UPDATE public.orders SET status = 'out_for_delivery', driver_visibility = 'specific' WHERE id = p_order_id;

  -- 9. Log the status change
  INSERT INTO public.order_status_history (
    order_id, status, notes, changed_by
  ) VALUES (
    p_order_id, 'out_for_delivery',
    'Manually assigned to delivery partner: ' || v_partner.name,
    v_caller_id
  );

  -- 10. Notify the delivery partner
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

REVOKE EXECUTE ON FUNCTION public.assign_delivery_partner(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assign_delivery_partner(UUID, UUID) TO authenticated;

-- ------------------------------------------------------------
-- 6. release_delivery_assignment: reset driver_visibility = 'none'
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.release_delivery_assignment(
  p_assignment_id UUID,
  p_reason TEXT DEFAULT NULL
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_assignment RECORD;
  v_order_id UUID;
  v_caller_id UUID := auth.uid();
  v_role TEXT;
  v_is_super_admin BOOLEAN := false;
BEGIN
  -- 1. Must be authenticated
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Look up caller's role
  SELECT u.role INTO v_role FROM public.users u WHERE u.id = v_caller_id;
  v_is_super_admin := (v_role = 'super_admin' OR v_role = 'telecalling');

  -- 2. Fetch and validate assignment
  SELECT * INTO v_assignment FROM public.delivery_assignments WHERE id = p_assignment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assignment not found';
  END IF;

  v_order_id := v_assignment.order_id;

  -- 3. Permission gate: Admin or the assigned partner
  IF NOT v_is_super_admin THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.delivery_partners
      WHERE id = v_assignment.partner_id AND user_id = v_caller_id
    ) THEN
      RAISE EXCEPTION 'Permission denied. You can only release your own assignments.';
    END IF;
  END IF;

  -- 4. Check status
  IF v_assignment.status IN ('delivered', 'cancelled') THEN
    RAISE EXCEPTION 'Cannot release a % assignment', v_assignment.status;
  END IF;

  -- 5. Delete the assignment
  DELETE FROM public.delivery_assignments WHERE id = p_assignment_id;

  -- 6. Update the order status back to ready AND reset visibility to none
  UPDATE public.orders SET status = 'ready', driver_visibility = 'none' WHERE id = v_order_id AND status = 'out_for_delivery';

  -- 7. Log the status change
  INSERT INTO public.order_status_history (
    order_id, status, notes, changed_by
  ) VALUES (
    v_order_id, 'ready',
    COALESCE(p_reason, 'Delivery assignment was released back to the general pool'),
    v_caller_id
  );

  RETURN json_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.release_delivery_assignment(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.release_delivery_assignment(UUID, TEXT) TO authenticated;

-- ------------------------------------------------------------
-- 7. log_delivery_pool_event: also fire on driver_visibility changes
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_delivery_pool_event() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.status = 'ready')
     OR (TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND (NEW.status = 'ready' OR OLD.status = 'ready'))
     OR (TG_OP = 'UPDATE' AND NEW.driver_visibility IS DISTINCT FROM OLD.driver_visibility) -- NEW: visibility changes
  THEN
    INSERT INTO public.delivery_pool_events (order_id, store_id, status)
    VALUES (NEW.id, NEW.store_id, NEW.status);
  END IF;
  RETURN NEW;
END;
$$;

-- Trigger is already AFTER INSERT OR UPDATE ON public.orders; replacing
-- the function body is sufficient, no need to recreate the trigger.

-- ------------------------------------------------------------
-- 8. Force PostgREST to pick up the new/changed function signatures
-- ------------------------------------------------------------
NOTIFY pgrst, 'reload schema';
