BEGIN;

DO $$
DECLARE
  customer uuid := gen_random_uuid();
  driver uuid := gen_random_uuid();
  admin uuid := gen_random_uuid();
  provider uuid := gen_random_uuid();
  partner_id uuid;
  provider_id uuid;
  request_id uuid;
  order_id uuid;
  paid_order uuid;
  assignment_id uuid;
  handoff_code text;
  item public.products%ROWTYPE;
  service_id uuid;
  sections jsonb;
  checkout record;
  tally integer;
  lease uuid;
  refund_payment uuid;
  late_order uuid;
  staff_user uuid := gen_random_uuid();
  bad_staff uuid := gen_random_uuid();
  ordinary_user uuid := gen_random_uuid();
  settlement public.settlements;
  commission_store uuid;
  changed_agreement uuid;
  earnings record;
BEGIN
  IF has_function_privilege('anon','public.confirm_razorpay_payment(uuid,text,text)','execute')
    OR has_function_privilege('authenticated','public.cancel_stale_order(uuid)','execute')
    OR has_function_privilege('authenticated','public.sync_catalog_images(jsonb,jsonb)','execute')
    OR has_function_privilege('authenticated','public.confirm_delivery(uuid,text)','execute')
    OR NOT has_function_privilege('service_role','public.confirm_razorpay_payment(uuid,text,text)','execute')
    OR has_column_privilege('authenticated','public.delivery_assignments','otp','update') THEN
    RAISE EXCEPTION 'Unexpected privilege';
  END IF;
  INSERT INTO auth.users(id, email, email_confirmed_at, raw_user_meta_data)
  VALUES (customer, 'buyer@example.invalid', now(), '{}'), (driver, 'driver@example.invalid', now(), '{}'),
    (admin, 'admin@example.invalid', now(), '{}'), (provider, 'provider@example.invalid', now(), '{}');
  UPDATE public.users SET verification_status = 'verified' WHERE id = customer;
  UPDATE public.users SET role = 'super_admin' WHERE id = admin;
  UPDATE public.users SET role = 'delivery_partner' WHERE id = driver;
  UPDATE public.users SET role = 'store_owner' WHERE id = provider;

  INSERT INTO public.delivery_partners(user_id, name, phone, current_lat, current_lng, verified, kyc_status)
  VALUES (driver, 'Test Driver', '0000000001', 11.34, 77.71, true, 'approved') RETURNING id INTO partner_id;

  INSERT INTO public.delivery_zones (name, center_lat, center_lng, radius_km)
  VALUES ('Test Zone', 11.34, 77.71, 5);

  SELECT p.* INTO STRICT item FROM public.products p
  WHERE p.stock_quantity > 3 AND EXISTS (
    SELECT 1 FROM public.product_variants pv WHERE pv.product_id = p.id AND pv.is_active
  ) ORDER BY p.id LIMIT 1;
  sections := jsonb_build_array(jsonb_build_object('section_id', item.section_id, 'items',
    jsonb_build_array(jsonb_build_object('product_id', item.id, 'quantity', 1))));

  PERFORM set_config('request.jwt.claim.sub', customer::text, true);
  SELECT * INTO STRICT checkout FROM public.place_market_checkout('smoke-test-cod-order-0001', sections, NULL, 'cod',
    'Sample address', 11.34, 77.71);
  order_id := checkout.order_id;
  SELECT * INTO STRICT checkout FROM public.place_market_checkout('smoke-test-cod-order-0001', sections, NULL, 'cod',
    'Sample address', 11.34, 77.71);
  IF checkout.order_id <> order_id OR
    (SELECT stock_quantity FROM public.products WHERE id = item.id) <> item.stock_quantity - 1 THEN
    RAISE EXCEPTION 'COD checkout retry was not idempotent';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.payments WHERE payments.order_id = checkout.order_id AND method = 'cod') THEN
    RAISE EXCEPTION 'COD payment row missing';
  END IF;
  BEGIN
    PERFORM public.place_market_checkout('smoke-test-cod-batch-0001',
      sections || jsonb_build_array(jsonb_build_object('section_id', item.section_id, 'items',
        jsonb_build_array(jsonb_build_object('product_id', item.id, 'quantity', item.stock_quantity + 1)))),
      NULL, 'cod', 'Sample address', 11.34, 77.71);
    RAISE EXCEPTION 'Batch accepted unavailable stock';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Insufficient stock%' THEN RAISE; END IF;
  END;
  IF (SELECT stock_quantity FROM public.products WHERE id = item.id) <> item.stock_quantity - 1 THEN
    RAISE EXCEPTION 'Failed batch changed inventory';
  END IF;

  SELECT * INTO STRICT checkout FROM public.place_market_checkout('smoke-test-rzp-order-0001', sections, NULL, 'razorpay',
    'Sample address', 11.34, 77.71);
  paid_order := checkout.order_id;
  SELECT * INTO STRICT checkout FROM public.place_market_checkout('smoke-test-rzp-order-0002', sections, NULL, 'razorpay',
    'Sample address', 11.34, 77.71);
  IF checkout.order_id <> paid_order THEN RAISE EXCEPTION 'Equivalent payment checkout was duplicated'; END IF;
  lease := public.claim_gateway_order(paid_order);
  IF lease IS NULL OR public.claim_gateway_order(paid_order) IS NOT NULL THEN
    RAISE EXCEPTION 'Gateway claim was not exclusive';
  END IF;
  IF NOT public.finish_gateway_order(paid_order, lease, 'gateway-test-order') THEN
    RAISE EXCEPTION 'Gateway claim could not be finished';
  END IF;
  PERFORM public.confirm_razorpay_payment(paid_order, 'gateway-test-order', 'gateway-test-paid');
  PERFORM public.confirm_razorpay_payment(paid_order, 'gateway-test-order', 'gateway-test-paid');
  SELECT * INTO STRICT checkout FROM public.place_market_checkout('smoke-test-rzp-order-0002', sections, NULL, 'razorpay',
    'Sample address', 11.34, 77.71);
  IF checkout.order_id <> paid_order THEN RAISE EXCEPTION 'Resumed checkout duplicated after capture'; END IF;
  SELECT count(*) INTO tally FROM public.order_status_history h WHERE h.order_id = paid_order AND h.status = 'confirmed';
  IF tally <> 1 THEN RAISE EXCEPTION 'Payment confirmation history duplicated'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.payments WHERE payments.order_id = paid_order AND status = 'captured') THEN
    RAISE EXCEPTION 'Payment capture failed';
  END IF;
  SELECT id INTO STRICT refund_payment FROM public.payments WHERE payments.order_id = paid_order;
  PERFORM public.record_razorpay_refund(refund_payment, 'gateway-test-refund', admin);
  PERFORM public.record_razorpay_refund(refund_payment, 'gateway-test-refund', admin);
  IF NOT EXISTS (SELECT 1 FROM public.payments WHERE id = refund_payment AND status = 'refunded') THEN
    RAISE EXCEPTION 'Refund state missing';
  END IF;

  SELECT market_order.order_id INTO STRICT late_order
  FROM public.place_market_checkout('smoke-test-late-payment-0001', sections, NULL,
    'razorpay', 'Sample address', 11.34, 77.71) AS market_order;
  lease := public.claim_gateway_order(late_order);
  IF NOT public.finish_gateway_order(late_order, lease, 'gateway-test-late') THEN
    RAISE EXCEPTION 'Late payment gateway order setup failed';
  END IF;
  UPDATE public.orders SET created_at = now() - interval '45 minutes' WHERE id = late_order;
  PERFORM public.cancel_stale_order(late_order);
  PERFORM public.confirm_razorpay_payment(late_order, 'gateway-test-late', 'gateway-late-payment');
  PERFORM public.confirm_razorpay_payment(late_order, 'gateway-test-late', 'gateway-late-payment');
  IF (SELECT status FROM public.orders WHERE id = late_order) <> 'cancelled'
    OR NOT EXISTS (SELECT 1 FROM public.payments p WHERE p.order_id = late_order AND status = 'captured')
    OR (SELECT count(*) FROM public.notifications
        WHERE type = 'late_payment_capture' AND metadata->>'order_id' = late_order::text
          AND user_id IN (admin, customer)) <> 2 THEN
    RAISE EXCEPTION 'Late capture failed to notify the customer and staff exactly once';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', admin::text, true);
  UPDATE public.orders SET status = 'ready', delivery_partner_earning = 15 WHERE id = checkout.order_id;
  PERFORM public.assign_delivery_partner(checkout.order_id, partner_id);
  IF (SELECT status FROM public.orders WHERE id = checkout.order_id) <> 'ready' THEN
    RAISE EXCEPTION 'Order moved into transit before pickup';
  END IF;
  SELECT id INTO STRICT assignment_id FROM public.delivery_assignments da WHERE da.order_id = checkout.order_id;
  PERFORM set_config('request.jwt.claim.sub', customer::text, true);
  IF public.get_delivery_code(checkout.order_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Code exposed before pickup';
  END IF;
  UPDATE public.delivery_assignments SET status = 'picked_up' WHERE id = assignment_id;
  IF (SELECT status FROM public.orders WHERE id = checkout.order_id) <> 'out_for_delivery' THEN
    RAISE EXCEPTION 'Pickup did not update order status';
  END IF;
  handoff_code := public.get_delivery_code(checkout.order_id);
  IF handoff_code IS NULL OR handoff_code !~ '^[0-9]{6}$' THEN RAISE EXCEPTION 'Customer code missing'; END IF;
  IF (SELECT otp FROM public.delivery_assignments WHERE id = assignment_id) IS NOT NULL THEN
    RAISE EXCEPTION 'Code still present in assignment';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', driver::text, true);
  IF public.get_delivery_code(checkout.order_id) IS NOT NULL THEN RAISE EXCEPTION 'Driver can read code'; END IF;
  IF public.complete_delivery_handoff(assignment_id, 'wrong-code') <> 'invalid' THEN
    RAISE EXCEPTION 'Delivery accepted invalid code';
  END IF;
  IF public.complete_delivery_handoff(assignment_id, handoff_code) <> 'delivered'
    OR public.complete_delivery_handoff(assignment_id, handoff_code) <> 'delivered' THEN
    RAISE EXCEPTION 'Delivery did not complete safely';
  END IF;
  SELECT count(*) INTO tally FROM public.delivery_partner_ledgers l WHERE l.order_id = paid_order;
  IF tally <> 1 THEN RAISE EXCEPTION 'Driver earnings were not recorded exactly once'; END IF;
  SELECT * INTO STRICT earnings FROM public.get_delivery_earnings(partner_id);
  IF earnings.total_earnings <> 15 OR earnings.total_deliveries <> 1 OR earnings.today_deliveries <> 1 THEN
    RAISE EXCEPTION 'Driver totals are incorrect';
  END IF;
  UPDATE public.orders SET delivery_partner_earning = 0, delivery_charge = 25 WHERE id = paid_order;
  IF (SELECT total_earnings FROM public.get_delivery_earnings(partner_id)) <> 0 THEN
    RAISE EXCEPTION 'A zero driver earning was replaced by the delivery charge';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', customer::text, true);
  IF (SELECT total_deliveries FROM public.get_delivery_earnings(partner_id)) <> 0 THEN
    RAISE EXCEPTION 'Driver totals were exposed to another account';
  END IF;

  INSERT INTO public.service_providers(user_id, name, phone, status)
  VALUES (provider, 'Test Provider', '0000000002', 'approved') RETURNING id INTO provider_id;
  SELECT c.id INTO STRICT service_id FROM public.categories c WHERE c.item_type = 'service'
    AND c.parent_id IS NOT NULL AND c.is_active ORDER BY c.name LIMIT 1;
  INSERT INTO public.service_provider_categories(provider_id, category_id) VALUES (provider_id, service_id);
  PERFORM set_config('request.jwt.claim.sub', customer::text, true);
  INSERT INTO public.service_requests(customer_id, category_id, phone, address)
  VALUES (customer, service_id, '0000000003', 'Sample address') RETURNING id INTO request_id;
  PERFORM set_config('request.jwt.claim.sub', admin::text, true);
  PERFORM public.assign_service_request(request_id, provider_id);
  PERFORM set_config('request.jwt.claim.sub', provider::text, true);
  PERFORM public.update_service_job(request_id, 'decline');
  IF EXISTS (SELECT 1 FROM public.service_requests WHERE id = request_id AND (status <> 'pending' OR service_requests.provider_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'Declined request was not returned to the queue';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', admin::text, true);
  PERFORM public.assign_service_request(request_id, provider_id);
  PERFORM set_config('request.jwt.claim.sub', provider::text, true);
  PERFORM public.update_service_job(request_id, 'accept', now() + interval '1 hour');
  PERFORM public.change_service_appointment(request_id, 'reschedule', now() + interval '2 hours');
  IF (SELECT scheduled_at FROM public.service_requests WHERE id = request_id) <> now() + interval '2 hours' THEN
    RAISE EXCEPTION 'Service reschedule did not update the appointment';
  END IF;
  PERFORM public.change_service_appointment(request_id, 'release');
  IF NOT EXISTS (SELECT 1 FROM public.service_requests sr WHERE sr.id = request_id
      AND sr.status = 'pending' AND sr.provider_id IS NULL AND sr.scheduled_at IS NULL) THEN
    RAISE EXCEPTION 'Released job was not cleared for reassignment';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', admin::text, true);
  PERFORM public.assign_service_request(request_id, provider_id);
  PERFORM set_config('request.jwt.claim.sub', provider::text, true);
  PERFORM public.update_service_job(request_id, 'accept', now() + interval '1 hour');
  PERFORM public.update_service_job(request_id, 'complete');
  IF NOT EXISTS (SELECT 1 FROM public.service_requests WHERE id = request_id AND status = 'completed' AND scheduled_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Service workflow did not complete';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', customer::text, true);
  INSERT INTO public.service_requests(customer_id, category_id, phone, address)
  VALUES (customer, service_id, '0000000003', 'Sample address') RETURNING id INTO request_id;
  PERFORM set_config('request.jwt.claim.sub', admin::text, true);
  PERFORM public.assign_service_request(request_id, provider_id);
  PERFORM set_config('request.jwt.claim.sub', customer::text, true);
  PERFORM public.change_service_appointment(request_id, 'cancel');
  IF NOT EXISTS (SELECT 1 FROM public.service_requests WHERE id = request_id
      AND status = 'cancelled' AND provider_response IS NULL AND scheduled_at IS NULL) THEN
    RAISE EXCEPTION 'Customer cancellation did not update service status';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', admin::text, true);
  INSERT INTO public.stores (owner_id, name, section_id, status)
  VALUES (provider, 'Audit settlement store', item.section_id, 'approved') RETURNING id INTO commission_store;
  INSERT INTO public.commission_agreements (store_id, rate)
  VALUES (commission_store, 10) RETURNING id INTO changed_agreement;
  PERFORM public.update_commission_agreement(changed_agreement, 20, 'flat', 'active', 'Audit rate change');
  IF NOT EXISTS (SELECT 1 FROM public.commission_history
      WHERE commission_history.agreement_id = changed_agreement AND previous_rate = 10 AND new_rate = 20 AND changed_by = admin) THEN
    RAISE EXCEPTION 'Commission update did not log the change';
  END IF;
  INSERT INTO public.commissions (order_id, store_id, amount, payable_to)
  VALUES (order_id, commission_store, 31, 'platform');
  SELECT * INTO STRICT settlement FROM public.generate_settlement(commission_store, current_date, current_date);
  IF settlement.total_commission_platform <> 31 OR settlement.total_orders <> 1
    OR NOT EXISTS (SELECT 1 FROM public.commissions WHERE store_id = commission_store AND settlement_id = settlement.id) THEN
    RAISE EXCEPTION 'Settlement did not claim the exact commission';
  END IF;
  BEGIN
    PERFORM public.generate_settlement(commission_store, current_date - 1, current_date + 1);
    RAISE EXCEPTION 'Commission was included in a second settlement';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'No accrued commissions%' THEN RAISE; END IF;
  END;

  INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data)
  VALUES (staff_user, 'staff@example.invalid', now(), '{"name":"Test Staff"}',
    jsonb_build_object('marketplace_staff', jsonb_build_object('role', 'telecalling', 'categories', jsonb_build_array(service_id))));
  IF (SELECT role FROM public.users WHERE id = staff_user) <> 'telecalling'
    OR NOT EXISTS (SELECT 1 FROM public.telecalling_access WHERE user_id = staff_user AND category_id = service_id) THEN
    RAISE EXCEPTION 'Staff account role and category access were not created';
  END IF;
  BEGIN
    INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data)
    VALUES (bad_staff, 'badstaff@example.invalid', now(), '{}',
      jsonb_build_object('marketplace_staff', jsonb_build_object('role', 'telecalling', 'categories', jsonb_build_array(gen_random_uuid()))));
    RAISE EXCEPTION 'Invalid staff category was accepted';
  EXCEPTION WHEN foreign_key_violation THEN
    IF EXISTS (SELECT 1 FROM auth.users WHERE id = bad_staff) THEN RAISE EXCEPTION 'Partial staff account remained'; END IF;
  END;
  INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
  VALUES (ordinary_user, 'ordinary@example.invalid', now(), '{"marketplace_staff":{"role":"super_admin","categories":[]}}');
  IF (SELECT role FROM public.users WHERE id = ordinary_user) <> 'customer' THEN
    RAISE EXCEPTION 'Staff provisioning trusted user-controlled metadata';
  END IF;
END;
$$;

ROLLBACK;
