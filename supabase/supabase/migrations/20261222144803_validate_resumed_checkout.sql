BEGIN;
SET LOCAL lock_timeout='5s';
-- Edge Functions call this after verifying order ownership, before issuing any gateway ID.
CREATE FUNCTION public.validate_gateway_checkout(p_order_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM public.orders WHERE id=p_order_id AND status='pending'
      AND payment_method='razorpay') THEN RETURN false; END IF;
  PERFORM market_private.check_minimum_order_subtotal(ARRAY[p_order_id]);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_gateway_checkout(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_gateway_checkout(uuid) TO service_role;
-- These functions are internal. Clients have no direct notification or refund write path.
REVOKE EXECUTE ON FUNCTION public.notify_user(uuid,text,text,text,jsonb),
  public.admin_mark_refunded(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_user(uuid,text,text,text,jsonb),
  public.admin_mark_refunded(uuid,text) TO service_role;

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

CREATE OR REPLACE FUNCTION public.nearby_available_orders(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_radius_km NUMERIC DEFAULT 10
) RETURNS TABLE (
  order_id UUID, store_id UUID, delivery_address TEXT,
  delivery_lat DOUBLE PRECISION, delivery_lng DOUBLE PRECISION,
  total NUMERIC, distance_km NUMERIC, delivery_distance_km NUMERIC,
  store_name TEXT, pickup_address TEXT, pickup_lat DOUBLE PRECISION, pickup_lng DOUBLE PRECISION,
  delivery_partner_earning NUMERIC
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    v_warehouse_address TEXT;
    v_warehouse_lat DOUBLE PRECISION;
    v_warehouse_lng DOUBLE PRECISION;
    v_partner_id UUID;
    v_max_radius NUMERIC;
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

  SELECT (value #>> '{}')::numeric INTO v_max_radius
  FROM public.app_settings WHERE key='max_delivery_radius_km' AND jsonb_typeof(value)='number';
  IF v_max_radius IS NULL OR v_max_radius <= 0 OR p_radius_km IS NULL OR p_radius_km <= 0 THEN
    RAISE EXCEPTION 'Delivery search radius is unavailable';
  END IF;

  RETURN QUERY
  SELECT
    eligible.id, eligible.store_id, eligible.delivery_address,
    eligible.delivery_lat, eligible.delivery_lng, eligible.total,
    eligible.distance_km, eligible.delivery_distance_km, eligible.store_name, eligible.pickup_address,
    eligible.pickup_lat, eligible.pickup_lng,
    eligible.delivery_partner_earning
  FROM (
    SELECT
      o.id, o.store_id, o.delivery_address, o.delivery_lat, o.delivery_lng, o.total,
      (6371 * acos(LEAST(1.0, GREATEST(-1.0,
        cos(radians(p_lat)) * cos(radians(COALESCE(s.lat, v_warehouse_lat))) *
        cos(radians(COALESCE(s.lng, v_warehouse_lng)) - radians(p_lng)) +
        sin(radians(p_lat)) * sin(radians(COALESCE(s.lat, v_warehouse_lat)))
      ))))::NUMERIC AS distance_km,
      (6371 * acos(LEAST(1.0, GREATEST(-1.0,
        cos(radians(COALESCE(s.lat, v_warehouse_lat))) * cos(radians(o.delivery_lat)) *
        cos(radians(o.delivery_lng) - radians(COALESCE(s.lng, v_warehouse_lng))) +
        sin(radians(COALESCE(s.lat, v_warehouse_lat))) * sin(radians(o.delivery_lat))
      ))))::NUMERIC AS delivery_distance_km,
      COALESCE(s.name, 'Owner Warehouse') AS store_name,
      COALESCE(s.address, v_warehouse_address) AS pickup_address,
      COALESCE(s.lat, v_warehouse_lat) AS pickup_lat,
      COALESCE(s.lng, v_warehouse_lng) AS pickup_lng,
      o.delivery_partner_earning
    FROM public.orders o
    LEFT JOIN public.stores s ON o.store_id = s.id
    WHERE o.status = 'ready'
      AND o.driver_visibility = 'open'   -- admin must explicitly open
      AND NOT EXISTS (
        SELECT 1 FROM public.delivery_assignments da
        WHERE da.order_id = o.id AND da.status != 'cancelled'
      )
      -- General vs Own network gate
      AND public.is_partner_eligible_for_store(v_partner_id, o.store_id)
  ) eligible
  WHERE eligible.distance_km <= least(p_radius_km,v_max_radius)
  ORDER BY eligible.distance_km;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.nearby_available_orders(DOUBLE PRECISION, DOUBLE PRECISION, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nearby_available_orders(DOUBLE PRECISION, DOUBLE PRECISION, NUMERIC) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
