BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION market_private.check_minimum_order_subtotal(p_order_ids uuid[])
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

  -- Both checkout paths call this before committing. The legacy place_order
  -- coalesces absent fees to zero, so validate against the authoritative quote.
  IF EXISTS (
    SELECT 1 FROM public.orders o
    LEFT JOIN LATERAL public.check_delivery_zone(o.delivery_lat, o.delivery_lng) q ON true
    WHERE o.id = ANY(p_order_ids) AND (
      q.in_range IS NOT TRUE OR q.delivery_charge IS NULL OR q.platform_fee_percent IS NULL
      OR q.delivery_charge < 0 OR q.platform_fee_percent < 0
      OR o.delivery_charge IS DISTINCT FROM q.delivery_charge
      OR o.platform_fee IS DISTINCT FROM round(o.total * q.platform_fee_percent / 100, 2)
    )
  ) THEN
    RAISE EXCEPTION 'Delivery pricing is unavailable or changed. Please check the address and try again.'
      USING ERRCODE = '22023';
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

-- Freeze delivery milestones. Only backfill substantiated status transitions.
ALTER TABLE public.delivery_assignments ADD COLUMN picked_up_at timestamptz,
  ADD COLUMN delivered_at timestamptz;

WITH milestones AS (
  SELECT a.id, min(h.created_at) FILTER (WHERE h.status = 'out_for_delivery') AS pickup,
    min(h.created_at) FILTER (WHERE h.status = 'delivered') AS completion
  FROM public.delivery_assignments a JOIN public.order_status_history h ON h.order_id = a.order_id
    AND h.created_at >= a.created_at
  WHERE a.status IN ('picked_up','in_transit','delivered')
  GROUP BY a.id
)
UPDATE public.delivery_assignments a SET picked_up_at = m.pickup,
  delivered_at = CASE WHEN a.status = 'delivered' THEN m.completion END
FROM milestones m WHERE a.id = m.id;

CREATE FUNCTION market_private.record_delivery_milestones() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.picked_up_at := OLD.picked_up_at;
  NEW.delivered_at := OLD.delivered_at;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'picked_up' THEN NEW.picked_up_at := now(); END IF;
    IF NEW.status = 'delivered' THEN NEW.delivered_at := now(); END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION market_private.record_delivery_milestones() FROM PUBLIC;
CREATE TRIGGER record_delivery_milestones BEFORE INSERT OR UPDATE ON public.delivery_assignments
FOR EACH ROW EXECUTE FUNCTION market_private.record_delivery_milestones();

CREATE OR REPLACE FUNCTION public.get_delivery_earnings(p_partner_id uuid)
RETURNS TABLE(total_earnings numeric, total_deliveries bigint, today_earnings numeric, today_deliveries bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT COALESCE(sum(earning), 0), count(*), COALESCE(sum(earning) FILTER (WHERE delivered_today), 0),
    count(*) FILTER (WHERE delivered_today)
  FROM (
    SELECT o.delivery_partner_earning AS earning,
      (a.delivered_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date AS delivered_today
    FROM public.delivery_assignments a
    JOIN public.delivery_partners d ON d.id = a.partner_id
    JOIN public.orders o ON o.id = a.order_id
    WHERE d.id = p_partner_id AND d.user_id = auth.uid() AND a.status = 'delivered'
  ) AS deliveries;
$$;
REVOKE ALL ON FUNCTION public.get_delivery_earnings(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_delivery_earnings(uuid) TO authenticated;

-- Payment state may only be changed by validated backend calls.
REVOKE EXECUTE ON FUNCTION public.confirm_razorpay_payment(uuid,text,text),
  public.fail_razorpay_payment(uuid,text), public.cancel_stale_order(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_razorpay_payment(uuid,text,text),
  public.fail_razorpay_payment(uuid,text), public.cancel_stale_order(uuid) TO service_role;

-- All reports run with the caller's existing row policies.
CREATE FUNCTION public.daily_delivered_revenue(p_days integer)
RETURNS TABLE(day date, revenue numeric, platform_fee numeric, delivery_charge numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH bounds AS (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS today),
  days AS (SELECT today - i AS day FROM bounds, generate_series(0, least(90, greatest(1,p_days)) - 1) i),
  deliveries AS (
    SELECT h.order_id, (min(h.created_at) AT TIME ZONE 'Asia/Kolkata')::date AS day
    FROM public.order_status_history h WHERE h.status='delivered' GROUP BY h.order_id
  )
  SELECT d.day, coalesce(sum(o.total),0), coalesce(sum(o.platform_fee),0), coalesce(sum(o.delivery_charge),0)
  FROM days d LEFT JOIN deliveries e ON e.day=d.day
  LEFT JOIN public.orders o ON o.id=e.order_id AND o.status='delivered'
  GROUP BY d.day ORDER BY d.day;
$$;

CREATE FUNCTION public.delivery_performance()
RETURNS TABLE(id uuid, name text, verified boolean, kyc_status text, assigned bigint, completed bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT p.id, p.name::text, p.verified, p.kyc_status::text, count(a.id),
    count(a.id) FILTER (WHERE a.status='delivered')
  FROM public.delivery_partners p LEFT JOIN public.delivery_assignments a ON a.partner_id=p.id
  GROUP BY p.id;
$$;

CREATE FUNCTION public.seller_summary(p_store_id uuid)
RETURNS TABLE(sales numeric, pending_count bigint, confirmed_count bigint, commission numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT coalesce(sum(o.total) FILTER (WHERE o.status='delivered'),0),
    count(*) FILTER (WHERE o.status='pending' AND o.payment_method IS DISTINCT FROM 'razorpay'),
    count(*) FILTER (WHERE o.status='confirmed'),
    (SELECT coalesce(sum(c.amount),0) FROM public.commissions c WHERE c.store_id=p_store_id)
  FROM public.orders o WHERE o.store_id=p_store_id;
$$;

REVOKE ALL ON FUNCTION public.daily_delivered_revenue(integer), public.delivery_performance(),
  public.seller_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.daily_delivered_revenue(integer), public.delivery_performance(),
  public.seller_summary(uuid) TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_publication WHERE pubname='supabase_realtime')
    AND NOT EXISTS (SELECT FROM pg_publication_tables WHERE pubname='supabase_realtime'
      AND schemaname='public' AND tablename='service_requests') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.service_requests;
  END IF;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
