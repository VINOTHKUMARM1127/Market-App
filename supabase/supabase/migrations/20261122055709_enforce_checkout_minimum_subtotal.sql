BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Keep the existing pricing, authorisation and stock logic in one place.
ALTER FUNCTION public.place_order(uuid, uuid, jsonb, text, text, double precision, double precision)
  SET SCHEMA market_private;
REVOKE ALL ON FUNCTION market_private.place_order(uuid, uuid, jsonb, text, text, double precision, double precision)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION market_private.check_minimum_order_subtotal(p_order_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  setting jsonb;
  minimum_subtotal numeric;
  merchandise_subtotal numeric;
BEGIN
  SELECT value INTO setting FROM public.app_settings WHERE key = 'min_order_amount';

  IF jsonb_typeof(setting) IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'The minimum order amount is not configured. Please contact support.';
  END IF;
  minimum_subtotal := (setting #>> '{}')::numeric;
  IF minimum_subtotal < 0 THEN
    RAISE EXCEPTION 'The minimum order amount is not configured. Please contact support.';
  END IF;

  -- orders.total is the merchandise subtotal. Fees are stored separately.
  SELECT COALESCE(sum(o.total), 0) INTO merchandise_subtotal
  FROM public.orders o WHERE o.id = ANY(p_order_ids);

  IF merchandise_subtotal < minimum_subtotal THEN
    RAISE EXCEPTION 'The minimum order subtotal is ₹%. Add more items and try again.', minimum_subtotal
      USING ERRCODE = '22023';
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION market_private.check_minimum_order_subtotal(uuid[])
  FROM PUBLIC, anon, authenticated, service_role;

-- Older clients still call the single-order RPC with the same defaults.
CREATE FUNCTION public.place_order(
  p_section_id uuid,
  p_store_id uuid DEFAULT NULL,
  p_items jsonb DEFAULT '[]'::jsonb,
  p_payment_method text DEFAULT 'cod',
  p_delivery_address text DEFAULT NULL,
  p_delivery_lat double precision DEFAULT NULL,
  p_delivery_lng double precision DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  created_order_id uuid;
BEGIN
  created_order_id := market_private.place_order(
    p_section_id, p_store_id, p_items, p_payment_method,
    p_delivery_address, p_delivery_lat, p_delivery_lng
  );
  PERFORM market_private.check_minimum_order_subtotal(ARRAY[created_order_id]);
  RETURN created_order_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.place_order(uuid, uuid, jsonb, text, text, double precision, double precision)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_order(uuid, uuid, jsonb, text, text, double precision, double precision)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.place_market_checkout(p_request_id text, p_sections jsonb, p_store_id uuid, p_payment_method text, p_delivery_address text, p_delivery_lat double precision, p_delivery_lng double precision)
 RETURNS TABLE(order_id uuid, status public.order_status, amount numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      new_order_id := market_private.place_order(
        (section->>'section_id')::uuid, p_store_id, section->'items', p_payment_method,
        p_delivery_address, p_delivery_lat, p_delivery_lng
      );
      checkout.order_ids := array_append(checkout.order_ids, new_order_id);
    END LOOP;

    -- These totals come from the existing server-side pricing function.
    -- An exception rolls back all orders, stock reservations, payments and cart writes.
    PERFORM market_private.check_minimum_order_subtotal(checkout.order_ids);
    IF p_payment_method = 'cod' THEN
      FOREACH new_order_id IN ARRAY checkout.order_ids LOOP
        PERFORM market_private.consume_order_cart(new_order_id);
      END LOOP;
    END IF;
    PERFORM set_config('marketplace.reserve_checkout_stock', stock_setting, true);
  END IF;
  UPDATE market_private.checkouts c SET order_ids = checkout.order_ids
  WHERE c.customer_id = customer AND c.request_id = p_request_id AND c.order_ids <> checkout.order_ids;
  RETURN QUERY SELECT o.id, o.status, o.total + o.delivery_charge + o.platform_fee
  FROM unnest(checkout.order_ids) WITH ORDINALITY AS ordered(id, position)
  JOIN public.orders o ON o.id = ordered.id ORDER BY ordered.position;
END;
$function$;

-- Browser checkout must go through the RPCs. Keep the super-admin policies and
-- service-role access for operations that write directly.
DROP POLICY IF EXISTS customer_orders_insert ON public.orders;
DROP POLICY IF EXISTS customer_order_items_insert ON public.order_items;

NOTIFY pgrst, 'reload schema';
COMMIT;
