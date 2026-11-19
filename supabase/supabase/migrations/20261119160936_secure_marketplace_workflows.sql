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

CREATE TABLE market_private.delivery_codes (
  assignment_id uuid PRIMARY KEY REFERENCES public.delivery_assignments(id) ON DELETE CASCADE,
  code text NOT NULL,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz
);

INSERT INTO market_private.delivery_codes (assignment_id, code)
SELECT id, otp FROM public.delivery_assignments
WHERE otp IS NOT NULL AND status IN ('assigned', 'picked_up', 'in_transit');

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

CREATE FUNCTION market_private.new_delivery_code()
RETURNS text LANGUAGE sql VOLATILE SET search_path = ''
AS $$
  SELECT lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000))::text, 6, '0');
$$;

CREATE FUNCTION market_private.store_delivery_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO market_private.delivery_codes (assignment_id, code)
  VALUES (NEW.id, market_private.new_delivery_code());
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_delivery_assignment_created
AFTER INSERT ON public.delivery_assignments
FOR EACH ROW EXECUTE FUNCTION market_private.store_delivery_code();

INSERT INTO market_private.delivery_codes (assignment_id, code)
SELECT id, market_private.new_delivery_code()
FROM public.delivery_assignments
WHERE status IN ('assigned', 'picked_up', 'in_transit')
ON CONFLICT DO NOTHING;

CREATE FUNCTION public.get_delivery_code(p_order_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT dc.code
  FROM public.orders o
  JOIN public.delivery_assignments da ON da.order_id = o.id
  JOIN market_private.delivery_codes dc ON dc.assignment_id = da.id
  WHERE o.id = p_order_id AND o.customer_id = (SELECT auth.uid())
    AND da.status IN ('picked_up', 'in_transit')
  ORDER BY da.created_at DESC LIMIT 1;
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

CREATE FUNCTION market_private.mark_order_picked_up()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE public.orders SET status = 'out_for_delivery'
  WHERE id = NEW.order_id AND status = 'ready';
  IF NOT FOUND AND NOT EXISTS (
    SELECT 1 FROM public.orders WHERE id = NEW.order_id AND status = 'out_for_delivery'
  ) THEN RAISE EXCEPTION 'Order is not ready for pickup'; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER mark_order_picked_up AFTER UPDATE OF status ON public.delivery_assignments
FOR EACH ROW WHEN (OLD.status = 'assigned' AND NEW.status = 'picked_up')
EXECUTE FUNCTION market_private.mark_order_picked_up();

CREATE FUNCTION public.complete_delivery_handoff(p_assignment_id uuid, p_otp text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  assignment public.delivery_assignments%ROWTYPE;
  delivered_order public.orders%ROWTYPE;
  delivery_code market_private.delivery_codes%ROWTYPE;
  gross_total numeric;
BEGIN
  SELECT da.* INTO assignment FROM public.delivery_assignments da
  JOIN public.delivery_partners dp ON dp.id = da.partner_id
  WHERE da.id = p_assignment_id AND dp.user_id = (SELECT auth.uid()) AND dp.verified
  FOR UPDATE OF da;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery assignment not found';
  END IF;
  IF assignment.status = 'delivered' THEN
    RETURN 'delivered';
  END IF;
  IF assignment.status NOT IN ('picked_up', 'in_transit') THEN
    RAISE EXCEPTION 'Pick up the order before confirming delivery';
  END IF;

  SELECT * INTO delivery_code FROM market_private.delivery_codes
  WHERE assignment_id = assignment.id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'unavailable';
  END IF;
  IF delivery_code.locked_until > now() THEN
    RETURN 'locked';
  END IF;
  IF p_otp IS DISTINCT FROM delivery_code.code THEN
    UPDATE market_private.delivery_codes
    SET failed_attempts = CASE WHEN locked_until IS NOT NULL THEN 1 ELSE failed_attempts + 1 END,
        locked_until = CASE WHEN locked_until IS NULL AND failed_attempts >= 4
                          THEN now() + interval '15 minutes' END
    WHERE assignment_id = assignment.id;
    RETURN 'invalid';
  END IF;

  SELECT * INTO STRICT delivered_order FROM public.orders WHERE id = assignment.order_id FOR UPDATE;
  IF delivered_order.status <> 'out_for_delivery' THEN
    RAISE EXCEPTION 'Order is no longer out for delivery';
  END IF;
  gross_total := delivered_order.total + delivered_order.delivery_charge + delivered_order.platform_fee;
  UPDATE public.delivery_assignments SET status = 'delivered' WHERE id = assignment.id;
  UPDATE public.orders SET status = 'delivered' WHERE id = delivered_order.id;
  DELETE FROM market_private.delivery_codes WHERE assignment_id = assignment.id;

  IF delivered_order.delivery_partner_earning > 0 THEN
    INSERT INTO public.delivery_partner_ledgers (
      partner_id, order_id, transaction_type, amount, description, created_by
    ) VALUES (
      assignment.partner_id, delivered_order.id, 'commission_earned',
      delivered_order.delivery_partner_earning, 'Earned commission for delivery', auth.uid()
    );
  END IF;

  IF delivered_order.payment_method = 'cod' AND gross_total > 0 THEN
    INSERT INTO public.cod_collections (partner_id, order_id, amount_collected, status)
    VALUES (assignment.partner_id, delivered_order.id, gross_total, 'pending_remittance');
    UPDATE public.payments SET status = 'captured'
    WHERE order_id = delivered_order.id AND method = 'cod' AND status = 'pending';
  END IF;
  RETURN 'delivered';
END;
$$;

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

REVOKE ALL ON FUNCTION public.get_delivery_code(uuid), public.complete_delivery_handoff(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_delivery_code(uuid), public.complete_delivery_handoff(uuid, text) TO authenticated;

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

ALTER TABLE public.store_products ADD COLUMN IF NOT EXISTS stock_quantity integer;
ALTER TABLE public.store_products ADD CONSTRAINT market_store_stock_nonnegative
  CHECK (stock_quantity >= 0) NOT VALID;

CREATE TABLE market_private.inventory_reservations (
  order_item_id uuid PRIMARY KEY REFERENCES public.order_items(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  store_product_id uuid REFERENCES public.store_products(id) ON DELETE SET NULL,
  quantity integer NOT NULL CHECK (quantity > 0)
);
CREATE INDEX ON market_private.inventory_reservations (order_id);

CREATE FUNCTION market_private.reserve_order_stock()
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

CREATE TRIGGER reserve_order_stock AFTER INSERT ON public.order_items
FOR EACH ROW EXECUTE FUNCTION market_private.reserve_order_stock();

CREATE FUNCTION market_private.release_order_stock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  reservation market_private.inventory_reservations%ROWTYPE;
  is_owner_stock boolean;
BEGIN
  SELECT is_admin_store INTO is_owner_stock FROM public.stores WHERE id = NEW.store_id;
  FOR reservation IN DELETE FROM market_private.inventory_reservations
    WHERE order_id = NEW.id RETURNING *
  LOOP
    IF is_owner_stock THEN
      UPDATE public.products SET stock_quantity = stock_quantity + reservation.quantity WHERE id = reservation.product_id;
    ELSIF reservation.store_product_id IS NOT NULL THEN
      UPDATE public.store_products SET stock_quantity = stock_quantity + reservation.quantity
      WHERE id = reservation.store_product_id AND stock_quantity IS NOT NULL;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER release_order_stock AFTER UPDATE OF status ON public.orders
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'cancelled')
EXECUTE FUNCTION market_private.release_order_stock();

CREATE TABLE market_private.checkouts (
  customer_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  request_id text NOT NULL,
  parameters jsonb NOT NULL,
  order_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, request_id)
);

CREATE FUNCTION market_private.consume_order_cart(p_order_id uuid)
RETURNS void LANGUAGE sql SET search_path = ''
AS $$
  DELETE FROM public.cart_items c
  USING public.orders o, public.order_items oi, public.stores s
  WHERE o.id = p_order_id AND oi.order_id = o.id AND s.id = o.store_id
    AND c.customer_id = o.customer_id AND c.section_id = o.section_id
    AND c.product_id = oi.product_id AND c.quantity = oi.quantity
    AND (c.variant_id IS NULL OR c.variant_id = oi.variant_id)
    AND (c.store_id = o.store_id OR (s.is_admin_store AND c.store_id IS NULL));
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
    PERFORM market_private.consume_order_cart(v_order_id);
  END IF;

  RETURN v_order_id;
END;
$$;

CREATE FUNCTION public.place_market_checkout(
  p_request_id text, p_sections jsonb, p_store_id uuid, p_payment_method text,
  p_delivery_address text, p_delivery_lat double precision, p_delivery_lng double precision
)
RETURNS TABLE(order_id uuid, status public.order_status, amount numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  customer uuid := auth.uid();
  section jsonb;
  checkout_parameters jsonb := jsonb_build_array(p_sections, p_store_id, p_payment_method,
    p_delivery_address, p_delivery_lat, p_delivery_lng);
  checkout market_private.checkouts%ROWTYPE;
BEGIN
  IF customer IS NULL THEN RAISE EXCEPTION 'Sign in before placing an order'; END IF;
  IF p_request_id IS NULL OR length(p_request_id) NOT BETWEEN 16 AND 80
    OR p_sections IS NULL OR jsonb_typeof(p_sections) <> 'array'
    OR jsonb_array_length(p_sections) NOT BETWEEN 1 AND 10
    OR (p_payment_method = 'razorpay' AND jsonb_array_length(p_sections) <> 1) THEN
    RAISE EXCEPTION 'Invalid checkout';
  END IF;
  IF p_payment_method = 'razorpay' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(customer::text || checkout_parameters::text, 0));
  END IF;
  INSERT INTO market_private.checkouts (customer_id, request_id, parameters)
  VALUES (customer, p_request_id, checkout_parameters) ON CONFLICT DO NOTHING;

  SELECT c.* INTO checkout FROM market_private.checkouts c
  WHERE c.customer_id = customer AND c.request_id = p_request_id FOR UPDATE;
  IF checkout.parameters <> checkout_parameters THEN RAISE EXCEPTION 'Checkout contents changed'; END IF;

  IF cardinality(checkout.order_ids) = 0 AND p_payment_method = 'razorpay' THEN
    -- Record the same pending order for every session that resumes it.
    SELECT c.order_ids INTO checkout.order_ids
    FROM market_private.checkouts c JOIN public.orders o ON o.id = c.order_ids[1]
    WHERE c.customer_id = customer AND c.parameters = checkout_parameters AND o.status = 'pending'
    ORDER BY c.created_at DESC LIMIT 1;
    checkout.order_ids := COALESCE(checkout.order_ids, '{}');
  END IF;

  IF cardinality(checkout.order_ids) = 0 THEN
    FOR section IN SELECT value FROM jsonb_array_elements(p_sections) ORDER BY value->>'section_id' LOOP
      checkout.order_ids := array_append(checkout.order_ids, public.place_order(
        (section->>'section_id')::uuid, p_store_id, section->'items', p_payment_method,
        p_delivery_address, p_delivery_lat, p_delivery_lng
      ));
    END LOOP;
  END IF;
  UPDATE market_private.checkouts c SET order_ids = checkout.order_ids
  WHERE c.customer_id = customer AND c.request_id = p_request_id AND c.order_ids <> checkout.order_ids;
  RETURN QUERY SELECT o.id, o.status, o.total + o.delivery_charge + o.platform_fee
  FROM unnest(checkout.order_ids) WITH ORDINALITY AS ordered(id, position)
  JOIN public.orders o ON o.id = ordered.id ORDER BY ordered.position;
END;
$$;
REVOKE ALL ON FUNCTION public.place_market_checkout(text, jsonb, uuid, text, text, double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_market_checkout(text, jsonb, uuid, text, text, double precision, double precision) TO authenticated;

ALTER TABLE public.service_requests
  ADD COLUMN provider_response text CHECK (provider_response IN ('pending', 'accepted', 'declined')),
  ADD COLUMN scheduled_at timestamptz;

CREATE POLICY service_provider_read_assigned_requests ON public.service_requests
FOR SELECT TO authenticated USING (EXISTS (
  SELECT 1 FROM public.service_providers sp
  WHERE sp.id = provider_id AND sp.user_id = (SELECT auth.uid()) AND sp.status = 'approved'
));

CREATE FUNCTION market_private.can_dispatch_service(p_category uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT COALESCE(public.is_super_admin(), false) OR (
    COALESCE(public.is_telecalling(), false)
    AND EXISTS (SELECT 1 FROM public.categories c WHERE c.id = p_category
      AND (c.id IN (SELECT public.get_telecalling_categories())
        OR c.parent_id IN (SELECT public.get_telecalling_categories())))
  );
$$;

CREATE FUNCTION public.service_provider_candidates(p_request_id uuid)
RETURNS TABLE (id uuid, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT sp.id, sp.name FROM public.service_requests sr
  JOIN public.categories c ON c.id = sr.category_id
  JOIN public.service_providers sp ON sp.status = 'approved'
  WHERE sr.id = p_request_id AND market_private.can_dispatch_service(sr.category_id)
    AND EXISTS (SELECT 1 FROM public.service_provider_categories pc
      WHERE pc.provider_id = sp.id AND pc.category_id IN (c.id, c.parent_id))
  ORDER BY sp.name, sp.id;
$$;

CREATE FUNCTION public.assign_service_request(p_request_id uuid, p_provider_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  request public.service_requests%ROWTYPE;
BEGIN
  SELECT * INTO request FROM public.service_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR NOT market_private.can_dispatch_service(request.category_id) THEN
    RAISE EXCEPTION 'You cannot assign this request';
  END IF;
  IF request.status IN ('in_progress', 'completed', 'cancelled') THEN
    RAISE EXCEPTION 'This request can no longer be assigned';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.service_provider_candidates(p_request_id) c WHERE c.id = p_provider_id) THEN
    RAISE EXCEPTION 'Select an approved provider for this service';
  END IF;
  UPDATE public.service_requests SET provider_id = p_provider_id, provider_response = 'pending',
    status = 'contacted', scheduled_at = NULL WHERE id = p_request_id;
END;
$$;

CREATE FUNCTION public.update_service_job(p_request_id uuid, p_action text, p_scheduled_at timestamptz DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  request public.service_requests%ROWTYPE;
BEGIN
  SELECT sr.* INTO request FROM public.service_requests sr
  JOIN public.service_providers sp ON sp.id = sr.provider_id
  WHERE sr.id = p_request_id AND sp.status = 'approved' AND sp.user_id = (SELECT auth.uid())
  FOR UPDATE OF sr;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assigned service request not found'; END IF;

  IF request.status = 'contacted' AND request.provider_response = 'pending' AND p_action = 'decline' THEN
    UPDATE public.service_requests SET provider_id = NULL, provider_response = 'declined', status = 'pending'
    WHERE id = request.id;
  ELSIF request.status = 'contacted' AND request.provider_response = 'pending' AND p_action = 'accept' THEN
    IF p_scheduled_at IS NULL OR p_scheduled_at <= now() THEN
      RAISE EXCEPTION 'Choose a future appointment time';
    END IF;
    UPDATE public.service_requests SET provider_response = 'accepted', status = 'in_progress', scheduled_at = p_scheduled_at
    WHERE id = request.id;
  ELSIF request.status = 'in_progress' AND request.provider_response = 'accepted' AND p_action = 'complete' THEN
    UPDATE public.service_requests SET status = 'completed' WHERE id = request.id;
  ELSE
    RAISE EXCEPTION 'This action is unavailable for the current request';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.service_provider_candidates(uuid), public.assign_service_request(uuid, uuid),
  public.update_service_job(uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.service_provider_candidates(uuid), public.assign_service_request(uuid, uuid),
  public.update_service_job(uuid, text, timestamptz) TO authenticated;

NOTIFY pgrst, 'reload schema';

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
  IF FOUND AND EXISTS (
    SELECT 1 FROM market_private.checkouts WHERE order_ids @> ARRAY[p_order_id]
  ) THEN
    PERFORM market_private.consume_order_cart(p_order_id);
  END IF;
END;
$$;
CREATE INDEX ON market_private.checkouts USING gin (order_ids);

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

CREATE FUNCTION public.record_razorpay_refund(p_payment_id uuid, p_gateway_refund_id text, p_actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  refunded_order uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_actor AND role = 'super_admin')
    OR NULLIF(p_gateway_refund_id, '') IS NULL THEN
    RAISE EXCEPTION 'Refund authorization missing';
  END IF;
  UPDATE public.payments SET status = 'refunded'
  WHERE id = p_payment_id AND method = 'razorpay' AND status = 'captured'
  RETURNING order_id INTO refunded_order;
  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM public.payments WHERE id = p_payment_id AND status = 'refunded') THEN RETURN; END IF;
    RAISE EXCEPTION 'Captured payment not found';
  END IF;
  INSERT INTO public.order_status_history (order_id, status, changed_by, notes)
  SELECT id, status, p_actor, 'Razorpay refund ' || p_gateway_refund_id FROM public.orders WHERE id = refunded_order;
END;
$$;
REVOKE ALL ON FUNCTION public.record_razorpay_refund(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_razorpay_refund(uuid, text, uuid) TO service_role;

CREATE TABLE market_private.gateway_order_leases (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  token uuid NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE FUNCTION public.claim_gateway_order(p_order_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  lease_token uuid;
BEGIN
  PERFORM 1 FROM public.orders WHERE id = p_order_id AND status = 'pending' AND payment_method = 'razorpay' FOR UPDATE;
  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public.payments WHERE order_id = p_order_id AND method = 'razorpay' AND status = 'pending'
  ) THEN RETURN NULL; END IF;
  INSERT INTO market_private.gateway_order_leases (order_id, token, expires_at)
  VALUES (p_order_id, gen_random_uuid(), now() + interval '45 seconds')
  ON CONFLICT (order_id) DO UPDATE SET token = EXCLUDED.token, expires_at = EXCLUDED.expires_at
  WHERE gateway_order_leases.expires_at < now()
  RETURNING token INTO lease_token;
  RETURN lease_token;
END;
$$;

CREATE FUNCTION public.finish_gateway_order(p_order_id uuid, p_token uuid, p_gateway_order_id text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  gross_total numeric;
BEGIN
  SELECT total + delivery_charge + platform_fee INTO gross_total
  FROM public.orders WHERE id = p_order_id AND status = 'pending' AND payment_method = 'razorpay' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  DELETE FROM market_private.gateway_order_leases WHERE order_id = p_order_id AND token = p_token;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_gateway_order_id IS NULL THEN RETURN true; END IF;
  INSERT INTO public.payments (order_id, method, status, amount, gateway_order_id)
  VALUES (p_order_id, 'razorpay', 'pending', gross_total, p_gateway_order_id);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_gateway_order(uuid), public.finish_gateway_order(uuid, uuid, text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_gateway_order(uuid), public.finish_gateway_order(uuid, uuid, text) TO service_role;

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
