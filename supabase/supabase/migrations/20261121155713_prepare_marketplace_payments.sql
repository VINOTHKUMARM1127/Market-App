-- Make payment and refund functions available to both app versions.
BEGIN;
SET LOCAL lock_timeout = '5s';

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

NOTIFY pgrst, 'reload schema';

COMMIT;
