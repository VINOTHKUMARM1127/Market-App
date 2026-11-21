-- Run on a disposable database with the preparation migration alone.
BEGIN;

DO $$
DECLARE
  buyer uuid := gen_random_uuid();
  driver uuid := gen_random_uuid();
  partner uuid;
  product public.products%ROWTYPE;
  items jsonb;
  section_group jsonb;
  legacy_order uuid;
  new_order uuid;
  legacy_assignment uuid;
  new_assignment uuid;
  legacy_pin text;
  new_pin text;
BEGIN
  IF NOT has_function_privilege('authenticated', 'public.confirm_delivery(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'The older delivery endpoint must remain available during preparation';
  END IF;

  INSERT INTO auth.users(id, email, email_confirmed_at, raw_user_meta_data)
    VALUES (buyer, 'phase-buyer@example.invalid', now(), '{}'),
           (driver, 'phase-driver@example.invalid', now(), '{}');
  UPDATE public.users SET verification_status = 'verified' WHERE id = buyer;
  UPDATE public.users SET role = 'delivery_partner' WHERE id = driver;
  INSERT INTO public.delivery_partners (user_id, name, phone, current_lat, current_lng, verified, kyc_status)
    VALUES (driver, 'Phase Driver', '0000000004', 11.34, 77.71, true, 'approved') RETURNING id INTO partner;
  INSERT INTO public.delivery_zones (name, center_lat, center_lng, radius_km)
    VALUES ('Phase Zone', 11.34, 77.71, 5);

  SELECT p.* INTO STRICT product FROM public.products p
    WHERE p.is_active AND p.stock_quantity > 3
      AND EXISTS (SELECT 1 FROM public.product_variants v WHERE v.product_id = p.id AND v.is_active)
    ORDER BY p.id LIMIT 1;
  items := jsonb_build_array(jsonb_build_object('product_id', product.id, 'quantity', 1));
  section_group := jsonb_build_array(jsonb_build_object('section_id', product.section_id, 'items', items));

  PERFORM set_config('request.jwt.claim.sub', buyer::text, true);
  legacy_order := public.place_order(product.section_id, NULL, items, 'cod', 'Sample address', 11.34, 77.71);
  IF (SELECT stock_quantity FROM public.products WHERE id = product.id) <> product.stock_quantity THEN
    RAISE EXCEPTION 'Preparing the release changed stock behavior for legacy checkout';
  END IF;

  SELECT order_id INTO STRICT new_order FROM public.place_market_checkout(
    'phase-preparation-order-0001', section_group, NULL, 'cod', 'Sample address', 11.34, 77.71
  );
  IF (SELECT stock_quantity FROM public.products WHERE id = product.id) <> product.stock_quantity - 1 THEN
    RAISE EXCEPTION 'The new checkout did not reserve stock';
  END IF;

  UPDATE public.orders SET status = 'out_for_delivery' WHERE id IN (legacy_order, new_order);
  INSERT INTO public.delivery_assignments(order_id, partner_id)
    VALUES (legacy_order, partner) RETURNING id, otp INTO legacy_assignment, legacy_pin;
  INSERT INTO public.delivery_assignments(order_id, partner_id)
    VALUES (new_order, partner) RETURNING id, otp INTO new_assignment, new_pin;
  UPDATE public.delivery_assignments SET status = 'picked_up' WHERE id IN (legacy_assignment, new_assignment);

  IF legacy_pin IS NULL OR new_pin IS NULL OR public.get_delivery_code(new_order) IS DISTINCT FROM new_pin THEN
    RAISE EXCEPTION 'The PIN differs between app versions';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', driver::text, true);
  IF public.get_delivery_code(new_order) IS NOT NULL THEN
    RAISE EXCEPTION 'The new PIN endpoint must be limited to the order customer';
  END IF;
  PERFORM public.confirm_delivery(legacy_assignment, legacy_pin);
  IF public.complete_delivery_handoff(new_assignment, new_pin) <> 'delivered' THEN
    RAISE EXCEPTION 'The updated app could not complete a delivery';
  END IF;
  IF (SELECT count(*) FROM public.orders WHERE id IN (legacy_order, new_order) AND status = 'delivered') <> 2 THEN
    RAISE EXCEPTION 'Both app versions must be able to complete deliveries';
  END IF;
END;
$$;

ROLLBACK;
