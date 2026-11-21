-- Release after hosted and installed apps support the prepared API contracts.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS market_private;
REVOKE ALL ON SCHEMA market_private FROM PUBLIC, anon, authenticated;

-- These functions write on behalf of the payment gateway or an internal worker.
REVOKE EXECUTE ON FUNCTION public.confirm_razorpay_payment(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fail_razorpay_payment(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cancel_stale_order(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cancel_stale_razorpay_orders() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.invoke_reconcile_edge_function() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_catalog_images(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'capture_razorpay_payment') THEN
    REVOKE EXECUTE ON FUNCTION public.capture_razorpay_payment FROM PUBLIC, anon, authenticated;
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.confirm_razorpay_payment(uuid, text, text),
  public.fail_razorpay_payment(uuid, text), public.cancel_stale_order(uuid),
  public.sync_catalog_images(jsonb, jsonb) TO service_role;

DROP TRIGGER IF EXISTS on_delivery_assignment_created ON public.delivery_assignments;
DROP TRIGGER IF EXISTS trigger_generate_order_delivery_otp ON public.orders;
ALTER TABLE public.delivery_assignments ALTER COLUMN otp DROP NOT NULL;
UPDATE public.delivery_assignments SET otp = NULL WHERE otp IS NOT NULL;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
      AND table_name = 'orders' AND column_name = 'delivery_otp'
  ) THEN
    ALTER TABLE public.orders ALTER COLUMN delivery_otp DROP NOT NULL;
    UPDATE public.orders SET delivery_otp = NULL WHERE delivery_otp IS NOT NULL;
  END IF;
  IF to_regprocedure('public.confirm_delivery_with_otp(uuid,text)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.confirm_delivery_with_otp(uuid, text) FROM PUBLIC, anon, authenticated;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.confirm_delivery(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION market_private.store_delivery_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO market_private.delivery_codes (assignment_id, code)
  VALUES (NEW.id, market_private.new_delivery_code());
  RETURN NEW;
END;
$$;

-- Claiming or assigning a job reserves the driver slot without starting transit.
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

  IF EXISTS (
    SELECT 1 FROM public.delivery_assignments WHERE order_id = p_order_id AND status NOT IN ('cancelled', 'delivered')
  ) THEN RAISE EXCEPTION 'Release the existing assignment before changing driver visibility'; END IF;

  UPDATE public.orders SET driver_visibility = p_mode WHERE id = p_order_id;

  RETURN json_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_set_order_driver_visibility(UUID, public.order_driver_visibility) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_order_driver_visibility(UUID, public.order_driver_visibility) TO authenticated;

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
     SET driver_visibility = 'specific'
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

REVOKE EXECUTE ON FUNCTION public.accept_delivery_order(UUID) FROM PUBLIC, anon;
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
  WHERE o.id = p_order_id FOR UPDATE OF o;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF EXISTS (SELECT 1 FROM public.delivery_assignments WHERE order_id = p_order_id AND status <> 'cancelled') THEN
    RAISE EXCEPTION 'Order already has an active delivery assignment';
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
  IF v_pickup_lat IS NULL OR v_pickup_lng IS NULL THEN
    RAISE EXCEPTION 'Configure the pickup coordinates before assigning this order';
  END IF;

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
  UPDATE public.orders SET driver_visibility = 'specific' WHERE id = p_order_id;

  -- 9. Log the status change
  INSERT INTO public.order_status_history (
    order_id, status, notes, changed_by
  ) VALUES (
    p_order_id, 'ready',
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

REVOKE EXECUTE ON FUNCTION public.assign_delivery_partner(UUID, UUID) FROM PUBLIC, anon;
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
  SELECT * INTO v_assignment FROM public.delivery_assignments WHERE id = p_assignment_id FOR UPDATE;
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
  UPDATE public.orders SET status = 'ready', driver_visibility = 'none' WHERE id = v_order_id AND status IN ('ready', 'out_for_delivery');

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

REVOKE EXECUTE ON FUNCTION public.release_delivery_assignment(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_delivery_assignment(UUID, TEXT) TO authenticated;

-- Keep legacy clients able to move their own assigned job forward while
-- protecting assignment identifiers, coordinates and codes.
REVOKE UPDATE ON public.delivery_assignments FROM anon, authenticated;
GRANT UPDATE (status) ON public.delivery_assignments TO authenticated;

CREATE FUNCTION market_private.check_delivery_step()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF current_user = 'authenticated' AND NOT public.is_super_admin()
    AND NOT ((OLD.status = 'assigned' AND NEW.status = 'picked_up')
      OR (OLD.status = 'picked_up' AND NEW.status = 'in_transit')) THEN
    RAISE EXCEPTION 'Invalid delivery status transition';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER check_delivery_step BEFORE UPDATE OF status ON public.delivery_assignments
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION market_private.check_delivery_step();

-- The status trigger and some existing RPCs both write history. Attach the
-- explicit note to the history row the trigger wrote in the same transaction.
CREATE FUNCTION market_private.merge_order_status_note()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.notes IS NULL THEN
    RETURN NEW;
  END IF;
  UPDATE public.order_status_history
  SET notes = NEW.notes, changed_by = COALESCE(NEW.changed_by, changed_by)
  WHERE id = (
    SELECT id FROM public.order_status_history
    WHERE order_id = NEW.order_id AND status = NEW.status AND created_at = NEW.created_at AND notes IS NULL
    ORDER BY id LIMIT 1
  );
  IF FOUND THEN RETURN NULL; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER merge_order_status_note BEFORE INSERT ON public.order_status_history
FOR EACH ROW EXECUTE FUNCTION market_private.merge_order_status_note();

CREATE OR REPLACE FUNCTION market_private.reserve_order_stock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  order_store uuid;
  is_admin_store boolean;
  partner_stock public.store_products%ROWTYPE;
BEGIN
  IF NEW.product_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.quantity <= 0 OR NEW.quantity <> trunc(NEW.quantity) THEN
    RAISE EXCEPTION 'Quantity must be a positive number of units';
  END IF;

  SELECT s.id, s.is_admin_store INTO STRICT order_store, is_admin_store
  FROM public.orders o JOIN public.stores s ON s.id = o.store_id WHERE o.id = NEW.order_id;

  IF is_admin_store THEN
    UPDATE public.products SET stock_quantity = stock_quantity - NEW.quantity::integer
    WHERE id = NEW.product_id AND is_active AND stock_quantity >= NEW.quantity;
    IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient stock for %', NEW.product_name; END IF;
  ELSE
    SELECT * INTO partner_stock FROM public.store_products
    WHERE store_id = order_store AND product_id = NEW.product_id AND is_available FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Item unavailable at the selected store'; END IF;
    -- Existing partner catalog rows without a stock count use the availability flag.
    IF partner_stock.stock_quantity IS NULL THEN RETURN NEW; END IF;
    UPDATE public.store_products SET stock_quantity = stock_quantity - NEW.quantity::integer
    WHERE id = partner_stock.id AND stock_quantity >= NEW.quantity;
    IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient stock for %', NEW.product_name; END IF;
  END IF;
  INSERT INTO market_private.inventory_reservations (order_id, order_item_id, product_id, store_product_id, quantity)
  VALUES (NEW.order_id, NEW.id, NEW.product_id, partner_stock.id, NEW.quantity::integer);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.place_order(
  p_section_id UUID,
  p_store_id UUID DEFAULT NULL,
  p_items JSONB DEFAULT '[]'::jsonb,
  p_payment_method TEXT DEFAULT 'cod',
  p_delivery_address TEXT DEFAULT NULL,
  p_delivery_lat DOUBLE PRECISION DEFAULT NULL,
  p_delivery_lng DOUBLE PRECISION DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_customer_id UUID := auth.uid();
  v_order_id UUID;
  v_item JSONB;
  v_product_id UUID;
  v_variant_id UUID;
  v_quantity NUMERIC;
  v_unit_price NUMERIC;
  v_mrp NUMERIC;
  v_product_name TEXT;
  v_variant_label TEXT;
  v_section_id UUID;
  v_item_type public.catalog_item_type;
  v_subtotal NUMERIC := 0;
  v_zone RECORD;
  v_delivery_charge NUMERIC := 0;
  v_platform_fee NUMERIC := 0;
  v_grand_total NUMERIC := 0;
  v_resolved_store_id UUID;
  v_is_admin_store BOOLEAN;
  v_store_status public.store_status;
BEGIN
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_section_id IS NULL THEN
    RAISE EXCEPTION 'section_id is required';
  END IF;
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;

  IF p_payment_method IS NULL OR p_payment_method NOT IN ('cod', 'razorpay') THEN
    RAISE EXCEPTION 'Choose a valid payment method';
  END IF;
  IF NULLIF(btrim(p_delivery_address), '') IS NULL OR p_delivery_lat IS NULL OR p_delivery_lng IS NULL THEN
    RAISE EXCEPTION 'Choose a delivery address';
  END IF;

  -- COD Guard
  IF p_payment_method = 'cod' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.users
      WHERE id = v_customer_id AND verification_status = 'verified'
    ) THEN
      RAISE EXCEPTION 'COD is only available for verified customers';
    END IF;
  END IF;

  -- Resolve Store
  IF p_store_id IS NULL OR p_store_id = public.get_admin_store_id() THEN
    v_resolved_store_id := public.get_admin_store_id();
    v_is_admin_store := true;
  ELSE
    SELECT status INTO v_store_status FROM public.stores WHERE id = p_store_id AND is_admin_store = false;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid store';
    END IF;
    IF v_store_status != 'approved' THEN
      RAISE EXCEPTION 'Store is not approved for ordering';
    END IF;
    v_resolved_store_id := p_store_id;
    v_is_admin_store := false;
  END IF;

  -- Delivery zone / charge / platform-fee % re-derived server-side
  SELECT * INTO v_zone FROM public.check_delivery_zone(p_delivery_lat, p_delivery_lng) LIMIT 1;
  IF v_zone.in_range IS NOT TRUE THEN
    RAISE EXCEPTION 'Delivery address is outside all delivery zones';
  END IF;
  v_delivery_charge := COALESCE(v_zone.delivery_charge, 0);

  INSERT INTO public.orders (
    customer_id, section_id, store_id, payment_method,
    delivery_address, delivery_lat, delivery_lng
  ) VALUES (
    v_customer_id, p_section_id, v_resolved_store_id, p_payment_method::public.payment_method,
    p_delivery_address, p_delivery_lat, p_delivery_lng
  ) RETURNING id INTO v_order_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
    ORDER BY value->>'product_id', value->>'variant_id' LOOP
    v_product_id := (v_item->>'product_id')::UUID;
    v_variant_id := NULLIF(v_item->>'variant_id', '')::UUID;
    v_quantity   := (v_item->>'quantity')::NUMERIC;
    v_unit_price := NULL; v_mrp := NULL; v_variant_label := NULL; v_section_id := NULL;

    IF v_quantity IS NULL OR v_quantity <= 0 THEN
      RAISE EXCEPTION 'Invalid quantity for product %', v_product_id;
    END IF;

    -- Block service items from cart checkout
    SELECT c.item_type INTO v_item_type
    FROM public.products p
    JOIN public.categories c ON c.id = p.category_id
    WHERE p.id = v_product_id;

    IF v_item_type IN ('service', 'vehicle_inquiry') THEN
      RAISE EXCEPTION 'Service items cannot be ordered through standard cart checkout';
    END IF;

    IF NOT v_is_admin_store THEN
      -- Store-scoped item
      SELECT sp.price, sp.mrp, p.name, p.section_id INTO v_unit_price, v_mrp, v_product_name, v_section_id
      FROM public.store_products sp JOIN public.products p ON p.id = sp.product_id
      WHERE sp.store_id = v_resolved_store_id AND sp.product_id = v_product_id AND sp.is_available = true AND p.is_active = true;

      IF NOT FOUND THEN
        SELECT name INTO v_product_name FROM public.products WHERE id = v_product_id;
        RAISE EXCEPTION 'Product "%" is not available in this store', COALESCE(v_product_name, v_product_id::text);
      END IF;
      v_variant_id := NULL;
    ELSE
      -- Owner-stock item (Admin Store)
      SELECT name INTO v_product_name FROM public.products WHERE id = v_product_id;

      -- Step 1: Explicit variant lookup
      IF v_variant_id IS NOT NULL THEN
        SELECT pv.price, pv.mrp, pv.label, p.name, p.section_id
        INTO v_unit_price, v_mrp, v_variant_label, v_product_name, v_section_id
        FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = v_variant_id AND pv.product_id = v_product_id AND pv.is_active = true AND p.is_active = true;
        IF NOT FOUND THEN RAISE EXCEPTION 'The selected variant is unavailable'; END IF;
      END IF;

      -- Step 2: Fallback to default active variant
      IF v_unit_price IS NULL THEN
        SELECT pv.id, pv.price, pv.mrp, pv.label, p.name, p.section_id
        INTO v_variant_id, v_unit_price, v_mrp, v_variant_label, v_product_name, v_section_id
        FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.product_id = v_product_id AND pv.is_default = true AND pv.is_active = true AND p.is_active = true
        LIMIT 1;
      END IF;

      -- Step 3: Fallback to ANY active variant
      IF v_unit_price IS NULL THEN
        SELECT pv.id, pv.price, pv.mrp, pv.label, p.name, p.section_id
        INTO v_variant_id, v_unit_price, v_mrp, v_variant_label, v_product_name, v_section_id
        FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.product_id = v_product_id AND pv.is_active = true AND p.is_active = true
        ORDER BY pv.sort_order, pv.created_at
        LIMIT 1;
      END IF;

      IF v_unit_price IS NULL THEN
        RAISE EXCEPTION 'Product "%" has no purchasable price', COALESCE(v_product_name, v_product_id::text);
      END IF;
    END IF;

    -- Enforce section purity for this order
    IF v_section_id IS NOT NULL AND v_section_id != p_section_id THEN
      RAISE EXCEPTION 'Product "%" belongs to section % and cannot be mixed into order for section %',
        COALESCE(v_product_name, v_product_id::text), v_section_id, p_section_id;
    END IF;

    INSERT INTO public.order_items (
      order_id, product_id, product_name, quantity, unit_price, total_price, variant_id, variant_label, section_id
    ) VALUES (
      v_order_id, v_product_id, v_product_name, v_quantity, v_unit_price, v_unit_price * v_quantity, v_variant_id, v_variant_label, v_section_id
    );

    v_subtotal := v_subtotal + (v_unit_price * v_quantity);
  END LOOP;

  v_platform_fee := ROUND(v_subtotal * COALESCE(v_zone.platform_fee_percent, 0) / 100, 2);
  v_grand_total := v_subtotal + v_delivery_charge + v_platform_fee;

  UPDATE public.orders
  SET total = v_subtotal, delivery_charge = v_delivery_charge, platform_fee = v_platform_fee
  WHERE id = v_order_id;

  -- COD payment row is written here
  IF p_payment_method = 'cod' THEN
    INSERT INTO public.payments (order_id, method, status, amount)
    VALUES (v_order_id, 'cod', 'pending', v_grand_total);
  END IF;

  RETURN v_order_id;
END;
$$;

-- Serialize capture and expiry on the order. A late capture is kept in the
-- payment ledger for refund review even if the order already expired.
CREATE OR REPLACE FUNCTION public.confirm_razorpay_payment(
  p_order_id uuid, p_gateway_order_id text, p_gateway_payment_id text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  payment public.payments%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.orders WHERE id = p_order_id AND payment_method = 'razorpay' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Razorpay order not found'; END IF;

  SELECT * INTO payment FROM public.payments
  WHERE order_id = p_order_id AND gateway_order_id = p_gateway_order_id AND method = 'razorpay'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment does not belong to this order'; END IF;
  IF payment.status IN ('captured', 'refunded') AND payment.gateway_ref = p_gateway_payment_id THEN
    RETURN;
  END IF;
  IF payment.status NOT IN ('pending', 'failed') THEN RAISE EXCEPTION 'Payment already finalized'; END IF;

  UPDATE public.payments SET status = 'captured', gateway_ref = p_gateway_payment_id WHERE id = payment.id;
  UPDATE public.orders SET status = 'confirmed' WHERE id = p_order_id AND status = 'pending';
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_stale_order(p_order_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM 1 FROM public.orders WHERE id = p_order_id AND payment_method = 'razorpay'
    AND status = 'pending' AND created_at < now() - interval '30 minutes' FOR UPDATE;
  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public.payments WHERE order_id = p_order_id AND status IN ('captured', 'refunded')
  ) THEN RETURN; END IF;

  UPDATE public.orders SET status = 'cancelled' WHERE id = p_order_id;
  UPDATE public.payments SET status = 'failed' WHERE order_id = p_order_id AND status = 'pending';
END;
$$;

-- Vault values are configured by environment. The scheduled call remains inert
-- until both values are present and the Edge Function has been deployed.
CREATE OR REPLACE FUNCTION public.invoke_reconcile_edge_function()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  project_url text;
  worker_token text;
BEGIN
  IF to_regclass('vault.decrypted_secrets') IS NULL THEN RETURN; END IF;
  SELECT decrypted_secret INTO project_url FROM vault.decrypted_secrets WHERE name = 'market_supabase_url';
  SELECT decrypted_secret INTO worker_token FROM vault.decrypted_secrets WHERE name = 'market_worker_token';
  IF project_url IS NULL OR worker_token IS NULL OR NOT EXISTS (
    SELECT 1 FROM pg_extension WHERE extname = 'pg_net'
  ) THEN RETURN; END IF;

  PERFORM net.http_post(
    url := rtrim(project_url, '/') || '/functions/v1/reconcile-razorpay-payments',
    headers := jsonb_build_object('Authorization', 'Bearer ' || worker_token, 'Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cancel-stale-razorpay') THEN
      PERFORM cron.unschedule('cancel-stale-razorpay');
    END IF;
    PERFORM cron.schedule('reconcile-razorpay-payments', '*/3 * * * *',
      'SELECT public.invoke_reconcile_edge_function()');
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';

-- Client checkout and COD use the order RPCs for server-calculated totals.
DROP POLICY IF EXISTS customer_orders_insert ON public.orders;
DROP POLICY IF EXISTS customer_order_items_insert ON public.order_items;
DROP POLICY IF EXISTS customer_payments_insert ON public.payments;

REVOKE EXECUTE ON FUNCTION public.admin_mark_refunded(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION market_private.check_service_request_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_super_admin() THEN RETURN NEW; END IF;
  IF NEW.status <> 'pending' OR NEW.provider_id IS NOT NULL OR NEW.assigned_agent_id IS NOT NULL
    OR NEW.provider_response IS NOT NULL OR NEW.scheduled_at IS NOT NULL THEN
    RAISE EXCEPTION 'A new request must start as submitted';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.categories c WHERE c.id = NEW.category_id AND c.item_type = 'service'
      AND c.parent_id IS NOT NULL AND public.is_category_hierarchy_active(c.id)
      AND NOT EXISTS (SELECT 1 FROM public.categories child WHERE child.parent_id = c.id AND child.is_active)
  ) THEN RAISE EXCEPTION 'Choose an available bookable service'; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER check_service_request_insert BEFORE INSERT ON public.service_requests
FOR EACH ROW EXECUTE FUNCTION market_private.check_service_request_insert();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
    AND NOT EXISTS (SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'service_requests') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.service_requests;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.notify_user(uuid, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
DELETE FROM public.push_tokens WHERE token = 'simulated_token_for_expo_go';

CREATE FUNCTION market_private.dispatch_push_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  project_url text;
  worker_token text;
BEGIN
  IF to_regclass('vault.decrypted_secrets') IS NULL OR NOT EXISTS (
    SELECT 1 FROM pg_extension WHERE extname = 'pg_net'
  ) THEN RETURN NEW; END IF;
  SELECT decrypted_secret INTO project_url FROM vault.decrypted_secrets WHERE name = 'market_supabase_url';
  SELECT decrypted_secret INTO worker_token FROM vault.decrypted_secrets WHERE name = 'market_worker_token';
  IF project_url IS NULL OR worker_token IS NULL THEN RETURN NEW; END IF;

  PERFORM net.http_post(
    url := rtrim(project_url, '/') || '/functions/v1/send-push-notification',
    headers := jsonb_build_object('Authorization', 'Bearer ' || worker_token, 'Content-Type', 'application/json'),
    body := jsonb_build_object('notificationId', NEW.id)
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER dispatch_push_notification AFTER INSERT ON public.notifications
FOR EACH ROW EXECUTE FUNCTION market_private.dispatch_push_notification();

NOTIFY pgrst, 'reload schema';
COMMIT;
