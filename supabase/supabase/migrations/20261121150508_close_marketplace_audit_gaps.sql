BEGIN;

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
