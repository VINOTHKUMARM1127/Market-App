-- Adds the new client APIs without switching off the existing client contracts.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
SET LOCAL lock_timeout = '5s';
CREATE SCHEMA IF NOT EXISTS market_private;
REVOKE ALL ON SCHEMA market_private FROM PUBLIC, anon, authenticated;

CREATE TABLE market_private.delivery_codes (
  assignment_id uuid PRIMARY KEY REFERENCES public.delivery_assignments(id) ON DELETE CASCADE,
  code text NOT NULL,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz
);

INSERT INTO market_private.delivery_codes (assignment_id, code)
SELECT id, otp FROM public.delivery_assignments
WHERE otp IS NOT NULL AND status IN ('assigned', 'picked_up', 'in_transit');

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
  VALUES (NEW.id, COALESCE(NEW.otp, market_private.new_delivery_code()));
  RETURN NEW;
END;
$$;

-- The existing BEFORE INSERT trigger still supplies codes to older apps.
-- Mirror those codes to the private table so updated apps can use the same PIN.
CREATE TRIGGER market_store_delivery_code AFTER INSERT ON public.delivery_assignments
FOR EACH ROW EXECUTE FUNCTION market_private.store_delivery_code();

INSERT INTO market_private.delivery_codes (assignment_id, code)
SELECT id, COALESCE(otp, market_private.new_delivery_code())
FROM public.delivery_assignments WHERE status IN ('assigned', 'picked_up', 'in_transit')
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

CREATE FUNCTION market_private.retire_delivery_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  DELETE FROM market_private.delivery_codes WHERE assignment_id = NEW.id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION market_private.retire_delivery_code() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER retire_delivery_code AFTER UPDATE OF status ON public.delivery_assignments
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('delivered', 'cancelled'))
EXECUTE FUNCTION market_private.retire_delivery_code();

REVOKE ALL ON FUNCTION public.get_delivery_code(uuid), public.complete_delivery_handoff(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_delivery_code(uuid), public.complete_delivery_handoff(uuid, text) TO authenticated;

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
  IF current_setting('marketplace.reserve_checkout_stock', true) IS DISTINCT FROM 'on' THEN
    RETURN NEW;
  END IF;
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

CREATE INDEX ON market_private.checkouts USING gin (order_ids);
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
  new_order_id uuid;
  stock_setting text := COALESCE(current_setting('marketplace.reserve_checkout_stock', true), 'off');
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
    PERFORM set_config('marketplace.reserve_checkout_stock', 'on', true);
    FOR section IN SELECT value FROM jsonb_array_elements(p_sections) ORDER BY value->>'section_id' LOOP
      new_order_id := public.place_order(
        (section->>'section_id')::uuid, p_store_id, section->'items', p_payment_method,
        p_delivery_address, p_delivery_lat, p_delivery_lng
      );
      checkout.order_ids := array_append(checkout.order_ids, new_order_id);
      IF p_payment_method = 'cod' THEN
        PERFORM market_private.consume_order_cart(new_order_id);
      END IF;
    END LOOP;
    PERFORM set_config('marketplace.reserve_checkout_stock', stock_setting, true);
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

-- Older payment functions update the payment before advancing the order.
-- Consume the cart only for orders created by the new checkout.
CREATE FUNCTION market_private.consume_paid_checkout_cart()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.orders WHERE id = NEW.order_id AND status = 'pending')
     AND EXISTS (SELECT 1 FROM market_private.checkouts WHERE order_ids @> ARRAY[NEW.order_id]) THEN
    PERFORM market_private.consume_order_cart(NEW.order_id);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION market_private.consume_paid_checkout_cart() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER consume_paid_checkout_cart AFTER UPDATE OF status ON public.payments
FOR EACH ROW WHEN (NEW.method = 'razorpay' AND NEW.status = 'captured' AND OLD.status <> NEW.status)
EXECUTE FUNCTION market_private.consume_paid_checkout_cart();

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

CREATE OR REPLACE FUNCTION public.generate_settlement(
  p_store_id uuid, p_period_start date, p_period_end date
)
RETURNS public.settlements
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  commission_ids uuid[];
  platform_total numeric;
  store_total numeric;
  order_count integer;
  settlement public.settlements;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can generate settlements';
  END IF;
  IF p_period_start IS NULL OR p_period_end IS NULL OR p_period_end < p_period_start THEN
    RAISE EXCEPTION 'Invalid settlement period';
  END IF;

  -- Serialize settlement generation for the same store, including overlapping periods.
  PERFORM 1 FROM public.stores WHERE id = p_store_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Store not found'; END IF;

  SELECT array_agg(id), COALESCE(sum(amount) FILTER (WHERE payable_to = 'platform'), 0),
    COALESCE(sum(amount) FILTER (WHERE payable_to = 'store'), 0), count(DISTINCT order_id)
  INTO commission_ids, platform_total, store_total, order_count
  FROM (
    SELECT id, amount, payable_to, order_id FROM public.commissions
    WHERE store_id = p_store_id AND status = 'accrued'
      AND created_at >= p_period_start AND created_at < p_period_end + INTERVAL '1 day'
    ORDER BY id FOR UPDATE
  ) AS eligible;
  IF order_count = 0 THEN
    RAISE EXCEPTION 'No accrued commissions found for this store in the given period';
  END IF;

  INSERT INTO public.settlements (
    store_id, period_start, period_end, total_commission_platform, total_commission_store,
    net_amount, total_orders, status
  ) VALUES (
    p_store_id, p_period_start, p_period_end, platform_total, store_total,
    platform_total - store_total, order_count, 'pending'
  ) RETURNING * INTO settlement;

  UPDATE public.commissions SET status = 'settled', settlement_id = settlement.id
  WHERE id = ANY(commission_ids);
  RETURN settlement;
END;
$$;
REVOKE ALL ON FUNCTION public.generate_settlement(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_settlement(uuid, date, date) TO authenticated;

CREATE FUNCTION public.update_commission_agreement(
  p_id uuid, p_rate numeric, p_structure public.commission_structure,
  p_status public.agreement_status, p_reason text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  agreement public.commission_agreements;
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Only super admins can change agreements'; END IF;
  IF p_rate IS NULL OR p_rate < 0 OR p_rate >= 100000000 OR p_rate = 'NaN'::numeric
    OR p_status IS NULL OR p_structure IS NULL OR (p_structure = 'percentage' AND p_rate > 100)
    OR NULLIF(btrim(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'Enter a valid rate and a reason for the change';
  END IF;

  SELECT * INTO agreement FROM public.commission_agreements WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Agreement not found'; END IF;
  IF ROW(agreement.rate, agreement.structure, agreement.status)
    IS NOT DISTINCT FROM ROW(round(p_rate, 2), p_structure, p_status) THEN
    RETURN;
  END IF;

  UPDATE public.commission_agreements SET rate = p_rate, structure = p_structure, status = p_status WHERE id = p_id;
  INSERT INTO public.commission_history
    (agreement_id, previous_rate, new_rate, previous_status, new_status, changed_by, change_reason)
  VALUES
    (p_id, agreement.rate, p_rate, agreement.status, p_status, auth.uid(), btrim(p_reason));
END;
$$;
REVOKE ALL ON FUNCTION public.update_commission_agreement(uuid, numeric, public.commission_structure, public.agreement_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_commission_agreement(uuid, numeric, public.commission_structure, public.agreement_status, text) TO authenticated;

CREATE FUNCTION market_private.flag_late_razorpay_capture()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  cancelled_order public.orders;
BEGIN
  SELECT * INTO cancelled_order FROM public.orders WHERE id = NEW.order_id AND status = 'cancelled';
  IF NOT FOUND THEN RETURN NEW; END IF;

  INSERT INTO public.notifications (user_id, title, body, type, metadata)
  SELECT u.id, 'Captured payment needs refund review',
    'Razorpay captured payment after this order was cancelled. Review it in Admin Payments.',
    'late_payment_capture', jsonb_build_object('order_id', NEW.order_id, 'payment_id', NEW.id)
  FROM public.users u WHERE u.role = 'super_admin';

  PERFORM public.notify_user(cancelled_order.customer_id, 'Payment refund review',
    'We received your payment after the order was cancelled. The marketplace team has been notified for refund review.',
    'late_payment_capture', jsonb_build_object('order_id', NEW.order_id));
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION market_private.flag_late_razorpay_capture() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER flag_late_razorpay_capture
AFTER UPDATE OF status ON public.payments
FOR EACH ROW WHEN (NEW.method = 'razorpay' AND NEW.status = 'captured' AND OLD.status <> NEW.status)
EXECUTE FUNCTION market_private.flag_late_razorpay_capture();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public' AND tablename = 'payments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payments;
  END IF;
END;
$$;

CREATE FUNCTION public.change_service_appointment(
  p_request_id uuid, p_action text, p_scheduled_at timestamptz DEFAULT NULL
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  request public.service_requests;
  actor uuid := auth.uid();
  assigned_provider boolean;
  staff boolean;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Sign in to change the appointment'; END IF;
  SELECT * INTO request FROM public.service_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Service appointment is unavailable'; END IF;
  staff := market_private.can_dispatch_service(request.category_id);
  assigned_provider := EXISTS (
    SELECT 1 FROM public.service_providers
    WHERE id = request.provider_id AND user_id = actor AND status = 'approved'
  );

  IF p_action = 'cancel' AND (staff OR request.customer_id = actor)
     AND request.status IN ('pending', 'contacted', 'in_progress') THEN
    UPDATE public.service_requests SET status = 'cancelled', provider_response = NULL, scheduled_at = NULL
    WHERE id = p_request_id;
  ELSIF (staff OR assigned_provider) AND request.status = 'in_progress'
        AND request.provider_response = 'accepted' THEN
    IF p_action = 'reschedule' THEN
      IF p_scheduled_at IS NULL OR p_scheduled_at <= now() THEN
        RAISE EXCEPTION 'Choose a future appointment time';
      END IF;
      UPDATE public.service_requests SET scheduled_at = p_scheduled_at WHERE id = p_request_id;
    ELSIF p_action = 'release' THEN
      UPDATE public.service_requests SET status = 'pending', provider_id = NULL,
        provider_response = NULL, scheduled_at = NULL WHERE id = p_request_id;
    ELSE
      RAISE EXCEPTION 'This action is unavailable for the current service appointment';
    END IF;
  ELSE
    RAISE EXCEPTION 'This action is unavailable for the current service appointment';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.change_service_appointment(uuid, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_service_appointment(uuid, text, timestamptz) TO authenticated;

CREATE FUNCTION public.get_delivery_earnings(p_partner_id uuid)
RETURNS TABLE(total_earnings numeric, total_deliveries bigint, today_earnings numeric, today_deliveries bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT COALESCE(sum(earning), 0), count(*), COALESCE(sum(earning) FILTER (WHERE delivered_today), 0),
    count(*) FILTER (WHERE delivered_today)
  FROM (
    SELECT COALESCE(o.delivery_partner_earning, o.delivery_charge, 0) AS earning,
      (a.updated_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date AS delivered_today
    FROM public.delivery_assignments a
    JOIN public.delivery_partners d ON d.id = a.partner_id
    JOIN public.orders o ON o.id = a.order_id
    WHERE d.id = p_partner_id AND d.user_id = auth.uid() AND a.status = 'delivered'
  ) AS deliveries;
$$;
REVOKE ALL ON FUNCTION public.get_delivery_earnings(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_delivery_earnings(uuid) TO authenticated;

-- App metadata is controlled by the Auth Admin API. This runs after creation
-- of the public profile and shares the transaction that creates the Auth user.
CREATE FUNCTION market_private.provision_staff_account()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  provision jsonb := NEW.raw_app_meta_data->'marketplace_staff';
  staff_role text := provision->>'role';
BEGIN
  IF staff_role IS NULL OR staff_role NOT IN ('telecalling', 'super_admin')
    OR jsonb_typeof(provision->'categories') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid staff role or category access';
  END IF;

  UPDATE public.users SET role = staff_role::public.user_role WHERE id = NEW.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Staff profile was not created'; END IF;
  IF staff_role = 'telecalling' THEN
    INSERT INTO public.telecalling_access (user_id, category_id)
    SELECT NEW.id, category_id::uuid
    FROM (SELECT DISTINCT jsonb_array_elements_text(provision->'categories') AS category_id) AS selected;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION market_private.provision_staff_account() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER zz_provision_marketplace_staff
AFTER INSERT ON auth.users
FOR EACH ROW WHEN (NEW.raw_app_meta_data ? 'marketplace_staff')
EXECUTE FUNCTION market_private.provision_staff_account();

CREATE OR REPLACE FUNCTION public.admin_review_product_request(
  p_request_id UUID,
  p_approve BOOLEAN,
  p_rejection_reason TEXT DEFAULT NULL
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_request RECORD;
  v_product_id UUID;
  v_admin_id UUID := auth.uid();
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can review product requests';
  END IF;

  SELECT * INTO v_request FROM public.product_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found';
  END IF;

  IF v_request.status != 'pending' THEN
    RAISE EXCEPTION 'Request is already %', v_request.status;
  END IF;

  IF p_approve THEN
    -- Insert into master products
    INSERT INTO public.products (
      name, description, images, category_id, section_id, unit, price
    ) VALUES (
      v_request.name, v_request.description, v_request.images,
      v_request.category_id, v_request.section_id, v_request.unit,
      v_request.proposed_price
    ) RETURNING id INTO v_product_id;

    -- Add a default product_variant to ensure it is purchasable if it has a price
    IF v_request.proposed_price IS NOT NULL AND v_request.proposed_price > 0 THEN
      INSERT INTO public.product_variants (product_id, label, price, mrp, is_default)
      VALUES (v_product_id, COALESCE(v_request.unit, '1 Pack'), v_request.proposed_price, NULL, true);

      -- Add to store_products
      INSERT INTO public.store_products (
        store_id, product_id, price, is_available
      ) VALUES (
        v_request.store_id, v_product_id, v_request.proposed_price, true
      );
    END IF;

    -- Update request
    UPDATE public.product_requests
    SET status = 'approved',
        created_product_id = v_product_id,
        reviewed_by = v_admin_id,
        reviewed_at = now()
    WHERE id = p_request_id;

    -- Notify submitter
    PERFORM public.notify_user(
      v_request.submitted_by,
      'Product Request Approved',
      'Your request for ' || v_request.name || ' has been approved' ||
        CASE WHEN v_request.proposed_price > 0 THEN ' and added to your inventory.'
             ELSE '. Set a price when adding it to your inventory.' END,
      'product_request_approved',
      jsonb_build_object('request_id', p_request_id, 'product_id', v_product_id)
    );
  ELSE
    -- Reject
    IF p_rejection_reason IS NULL OR trim(p_rejection_reason) = '' THEN
      RAISE EXCEPTION 'Rejection reason is required';
    END IF;

    UPDATE public.product_requests
    SET status = 'rejected',
        rejection_reason = p_rejection_reason,
        reviewed_by = v_admin_id,
        reviewed_at = now()
    WHERE id = p_request_id;

    -- Notify submitter
    PERFORM public.notify_user(
      v_request.submitted_by,
      'Product Request Rejected',
      'Your request for ' || v_request.name || ' was rejected: ' || p_rejection_reason,
      'product_request_rejected',
      jsonb_build_object('request_id', p_request_id)
    );
  END IF;

  RETURN json_build_object('success', true);
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
