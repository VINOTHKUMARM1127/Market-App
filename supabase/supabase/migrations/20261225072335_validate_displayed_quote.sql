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
  checkout_parameters jsonb := jsonb_build_array(
    -- Keep the legacy idempotency identity so an upgrade cannot duplicate a pending payment.
    (SELECT jsonb_agg(value - 'quoted_amount' ORDER BY ordinality)
       FROM jsonb_array_elements(p_sections) WITH ORDINALITY), p_store_id, p_payment_method,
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
      -- Amount is a client assertion only. The database owns prices, fees and stock.
      IF section ? 'quoted_amount' AND NOT EXISTS (
        SELECT 1 FROM public.orders o WHERE o.id = new_order_id AND
        o.total + o.delivery_charge + o.platform_fee = (section->>'quoted_amount')::numeric
      ) THEN
        RAISE EXCEPTION 'The checkout price changed. Refresh your address and review the new total.';
      END IF;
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
  -- Revalidate a reused, still pending gateway order before returning it.
  IF p_payment_method = 'razorpay' AND EXISTS (
    SELECT FROM public.orders o WHERE o.id=checkout.order_ids[1] AND o.status='pending'
  ) THEN
    PERFORM market_private.check_minimum_order_subtotal(checkout.order_ids);
  END IF;
  UPDATE market_private.checkouts c SET order_ids = checkout.order_ids
  WHERE c.customer_id = customer AND c.request_id = p_request_id AND c.order_ids <> checkout.order_ids;
  RETURN QUERY SELECT o.id, o.status, o.total + o.delivery_charge + o.platform_fee
  FROM unnest(checkout.order_ids) WITH ORDINALITY AS ordered(id, position)
  JOIN public.orders o ON o.id = ordered.id ORDER BY ordered.position;
END;
$function$;
