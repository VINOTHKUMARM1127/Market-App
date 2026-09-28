-- ============================================================
-- 076_fix_delivery_assignment_permissions.sql
-- Restore multi-role permission checks for available_delivery_partners
-- and assign_delivery_partner.
--
-- Migrations 074 and 075 tightened these two RPCs to super_admin-only,
-- breaking manual assignment for telecalling staff and self-fulfilled
-- store owners.  This migration restores the original three-way check
-- (super_admin / telecalling / self-fulfilled store owner) while
-- keeping every other improvement 074 and 075 introduced:
--   • pickup-point-based distance via resolve_order_pickup_point
--   • location_updated_at / staleness column
--   • pickup_lat/pickup_lng/drop_lat/drop_lng on assignment insert
-- ============================================================


-- ────────────────────────────────────────────────────────────
-- 0. Drop the obsolete parameterless overload that older
--    migrations (043, 062, 072) defined.  074 replaced it
--    with a (UUID) version; the no-arg one should no longer
--    exist, but clean it up defensively.
-- ────────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.available_delivery_partners();
DROP FUNCTION IF EXISTS public.available_delivery_partners(UUID);

-- ────────────────────────────────────────────────────────────
-- 1. available_delivery_partners(p_order_id UUID)
-- ────────────────────────────────────────────────────────────
CREATE FUNCTION public.available_delivery_partners(p_order_id UUID)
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
  v_role TEXT;
  v_order_store_id UUID;
  v_pickup_lat DOUBLE PRECISION;
  v_pickup_lng DOUBLE PRECISION;
BEGIN
  -- Must be authenticated
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Look up caller's role
  SELECT u.role INTO v_role FROM public.users u WHERE u.id = v_caller_id;

  -- Look up the order's store_id for the store-owner check
  SELECT o.store_id INTO v_order_store_id
  FROM public.orders o
  WHERE o.id = p_order_id;

  -- Permission gate: super_admin, telecalling, or owner of
  -- the order's self-fulfilled store
  IF v_role NOT IN ('super_admin', 'telecalling') THEN
    -- Not an admin / telecalling — check store ownership
    IF v_order_store_id IS NULL THEN
      RAISE EXCEPTION 'Permission denied: only admins may list delivery partners for owner-stock orders';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.stores
      WHERE id = v_order_store_id
        AND owner_id = v_caller_id
        AND fulfillment_mode = 'self_fulfilled'
    ) THEN
      RAISE EXCEPTION 'Permission denied: only admins, telecalling staff, or the store owner (self-fulfilled) may list delivery partners';
    END IF;
  END IF;

  -- Resolve the pickup point for this order (from 074)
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


-- ────────────────────────────────────────────────────────────
-- 2. assign_delivery_partner(p_order_id UUID, p_partner_id UUID)
-- ────────────────────────────────────────────────────────────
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
  v_role TEXT;
  v_pickup_lat DOUBLE PRECISION;
  v_pickup_lng DOUBLE PRECISION;
BEGIN
  -- 1. Must be authenticated
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- 2. Fetch and validate order
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_order.status != 'ready' THEN
    RAISE EXCEPTION 'Order must be in ready state (current: %)', v_order.status;
  END IF;

  -- 3. Look up caller's role
  SELECT u.role INTO v_role FROM public.users u WHERE u.id = v_caller_id;

  -- 4. Permission gate: super_admin, telecalling, or owner of
  --    the order's self-fulfilled store.
  --    Owner-stock orders (store_id IS NULL) remain super_admin-only.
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

  -- 6. Resolve pickup coordinates (from 074/075)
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

  -- 8. Update order status
  UPDATE public.orders SET status = 'out_for_delivery' WHERE id = p_order_id;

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
