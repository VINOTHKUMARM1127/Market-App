-- ============================================================
-- 052_delivery_race_fix.sql (corrected)
-- Fix TOCTOU race conditions in delivery assignments
--
-- CHANGED: CREATE INDEX CONCURRENTLY -> plain CREATE INDEX.
-- CONCURRENTLY cannot run inside a transaction block, and most migration
-- runners (Supabase CLI pre-2.109, the Dashboard SQL editor) wrap each
-- file in one — this would abort with:
--   "CREATE INDEX CONCURRENTLY cannot run inside a transaction block"
-- delivery_assignments is small at this stage, so the brief table lock
-- from a plain CREATE INDEX is a non-issue. This also matches the style
-- already used for the equivalent index in 039_product_variants.sql.
-- ============================================================

-- 1. Create a partial unique index to enforce only ONE active assignment per order
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_assignment_per_order
  ON public.delivery_assignments (order_id)
  WHERE status != 'cancelled';

-- 2. Update accept_delivery_order to catch the unique violation
CREATE OR REPLACE FUNCTION public.accept_delivery_order(p_order_id UUID)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_partner_id UUID;
  v_assignment_id UUID;
BEGIN
  SELECT id INTO v_partner_id FROM public.delivery_partners
  WHERE user_id = auth.uid() AND verified = true AND location_sharing_active = true;

  IF v_partner_id IS NULL THEN
    RAISE EXCEPTION 'Caller is not a verified, active delivery partner';
  END IF;

  -- The index idx_one_active_assignment_per_order handles the race condition natively.
  BEGIN
    INSERT INTO public.delivery_assignments (order_id, partner_id, status)
    VALUES (p_order_id, v_partner_id, 'assigned')
    RETURNING id INTO v_assignment_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'ALREADY_ASSIGNED';
  END;

  UPDATE public.orders SET status = 'out_for_delivery' WHERE id = p_order_id;

  RETURN v_assignment_id;
END;
$$;

-- 3. Update assign_delivery_partner to catch the unique violation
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

  BEGIN
    INSERT INTO public.delivery_assignments (
      order_id, partner_id, status
    ) VALUES (
      p_order_id, p_partner_id, 'assigned'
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