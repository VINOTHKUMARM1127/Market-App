-- ============================================================
-- 078_delivery_mode_and_own_partner_network.sql
--
-- Implements the "General Delivery Partners" vs "Own Delivery
-- Partners" toggle from the delivery-assignment spec:
--
--   * stores.delivery_mode ('general' | 'own')
--   * store_delivery_partners: an admin-managed roster of which
--     verified delivery partners belong to a given store's own
--     network
--   * is_partner_eligible_for_store(): single source of truth for
--     "can this partner see/accept this order", used by both
--     nearby_available_orders() and accept_delivery_order() so the
--     pull-based query and the atomic-claim RPC can never disagree
--   * admin_set_store_delivery_mode / admin_add_own_delivery_partner /
--     admin_remove_own_delivery_partner: super-admin-only RPCs for
--     the Admin Panel
--   * delivery_pool_events: a narrow, non-sensitive event log
--     (order_id, store_id, status only — no customer/payment data)
--     that the provider app can subscribe to via Supabase Realtime
--     to know "something changed, re-run nearby_available_orders()"
--     without widening direct table access to public.orders.
--
-- Orders with store_id = NULL (owner-stock / Admin Store orders)
-- are always treated as 'general' — there is no "own network" for
-- an order with no specific store owner.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Delivery mode on stores
-- ------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'delivery_mode') THEN
    CREATE TYPE public.delivery_mode AS ENUM ('general', 'own');
  END IF;
END $$;

ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS delivery_mode public.delivery_mode NOT NULL DEFAULT 'general';
CREATE INDEX IF NOT EXISTS idx_stores_delivery_mode ON public.stores(delivery_mode);

-- ------------------------------------------------------------
-- 2. Own delivery partner network (admin-managed roster)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.store_delivery_partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  partner_id UUID NOT NULL REFERENCES public.delivery_partners(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(store_id, partner_id)
);

CREATE INDEX IF NOT EXISTS idx_store_delivery_partners_store ON public.store_delivery_partners(store_id);
CREATE INDEX IF NOT EXISTS idx_store_delivery_partners_partner ON public.store_delivery_partners(partner_id);

ALTER TABLE public.store_delivery_partners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "super_admin_store_delivery_partners_all" ON public.store_delivery_partners;
CREATE POLICY "super_admin_store_delivery_partners_all" ON public.store_delivery_partners
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- A partner can see which stores' own networks they belong to
-- (useful for the provider app to show "You're on X's own team").
DROP POLICY IF EXISTS "delivery_partner_own_network_select" ON public.store_delivery_partners;
CREATE POLICY "delivery_partner_own_network_select" ON public.store_delivery_partners
  FOR SELECT USING (
    partner_id IN (SELECT id FROM public.delivery_partners WHERE user_id = auth.uid())
  );

-- ------------------------------------------------------------
-- 3. Single source of truth for eligibility
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_partner_eligible_for_store(p_partner_id UUID, p_store_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT CASE
    WHEN p_store_id IS NULL THEN true
    WHEN (SELECT delivery_mode FROM public.stores WHERE id = p_store_id) = 'own' THEN
      EXISTS (
        SELECT 1 FROM public.store_delivery_partners
        WHERE store_id = p_store_id AND partner_id = p_partner_id
      )
    ELSE true
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.is_partner_eligible_for_store(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_partner_eligible_for_store(UUID, UUID) TO authenticated;

-- ------------------------------------------------------------
-- 4. Admin-only management RPCs (Admin Panel)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_store_delivery_mode(p_store_id UUID, p_mode public.delivery_mode)
RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only admins can change a store''s delivery mode';
  END IF;

  IF p_mode = 'own' AND EXISTS (SELECT 1 FROM public.stores WHERE id = p_store_id AND is_admin_store = true) THEN
    RAISE EXCEPTION 'The Admin Store has no owner and cannot use Own Delivery Partners';
  END IF;

  UPDATE public.stores SET delivery_mode = p_mode WHERE id = p_store_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Store not found';
  END IF;

  RETURN json_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_add_own_delivery_partner(p_store_id UUID, p_partner_id UUID)
RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only admins can manage a store''s own delivery network';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.stores WHERE id = p_store_id) THEN
    RAISE EXCEPTION 'Store not found';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.delivery_partners WHERE id = p_partner_id AND verified = true) THEN
    RAISE EXCEPTION 'Delivery partner not found or not verified';
  END IF;

  INSERT INTO public.store_delivery_partners (store_id, partner_id)
  VALUES (p_store_id, p_partner_id)
  ON CONFLICT (store_id, partner_id) DO NOTHING;

  RETURN json_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_remove_own_delivery_partner(p_store_id UUID, p_partner_id UUID)
RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only admins can manage a store''s own delivery network';
  END IF;

  DELETE FROM public.store_delivery_partners WHERE store_id = p_store_id AND partner_id = p_partner_id;

  RETURN json_build_object('success', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_set_store_delivery_mode(UUID, public.delivery_mode) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_store_delivery_mode(UUID, public.delivery_mode) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_add_own_delivery_partner(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_add_own_delivery_partner(UUID, UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_remove_own_delivery_partner(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_remove_own_delivery_partner(UUID, UUID) TO authenticated;

-- ------------------------------------------------------------
-- 5. nearby_available_orders(): add the eligibility gate
-- ------------------------------------------------------------
DROP FUNCTION IF EXISTS public.nearby_available_orders(DOUBLE PRECISION, DOUBLE PRECISION, NUMERIC);

CREATE OR REPLACE FUNCTION public.nearby_available_orders(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_radius_km NUMERIC DEFAULT 10
) RETURNS TABLE (
  order_id UUID, store_id UUID, delivery_address TEXT,
  delivery_lat DOUBLE PRECISION, delivery_lng DOUBLE PRECISION,
  total NUMERIC, distance_km NUMERIC,
  store_name TEXT, pickup_address TEXT, pickup_lat DOUBLE PRECISION, pickup_lng DOUBLE PRECISION
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_warehouse_address TEXT;
    v_warehouse_lat DOUBLE PRECISION;
    v_warehouse_lng DOUBLE PRECISION;
    v_partner_id UUID;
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

  RETURN QUERY
  SELECT o.id, o.store_id, o.delivery_address, o.delivery_lat, o.delivery_lng, o.total,
    (6371 * acos(LEAST(1.0, GREATEST(-1.0,
      cos(radians(p_lat)) * cos(radians(COALESCE(s.lat, v_warehouse_lat))) *
      cos(radians(COALESCE(s.lng, v_warehouse_lng)) - radians(p_lng)) +
      sin(radians(p_lat)) * sin(radians(COALESCE(s.lat, v_warehouse_lat)))
    )))) AS distance_km,
    COALESCE(s.name, 'Owner Warehouse') AS store_name,
    COALESCE(s.address, v_warehouse_address) AS pickup_address,
    COALESCE(s.lat, v_warehouse_lat) AS pickup_lat,
    COALESCE(s.lng, v_warehouse_lng) AS pickup_lng
  FROM public.orders o
  LEFT JOIN public.stores s ON o.store_id = s.id
  WHERE o.status = 'ready'
    AND NOT EXISTS (
      SELECT 1 FROM public.delivery_assignments da
      WHERE da.order_id = o.id AND da.status != 'cancelled'
    )
    -- NEW: General vs Own network gate
    AND public.is_partner_eligible_for_store(v_partner_id, o.store_id)
    AND (6371 * acos(LEAST(1.0, GREATEST(-1.0,
      cos(radians(p_lat)) * cos(radians(COALESCE(s.lat, v_warehouse_lat))) *
      cos(radians(COALESCE(s.lng, v_warehouse_lng)) - radians(p_lng)) +
      sin(radians(p_lat)) * sin(radians(COALESCE(s.lat, v_warehouse_lat)))
    )))) <= p_radius_km
  ORDER BY distance_km;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.nearby_available_orders(DOUBLE PRECISION, DOUBLE PRECISION, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nearby_available_orders(DOUBLE PRECISION, DOUBLE PRECISION, NUMERIC) TO authenticated;

-- ------------------------------------------------------------
-- 6. accept_delivery_order(): same eligibility gate, checked
--    before AND after the atomic claim (defensive; store_id
--    can't change today, but this keeps the two checks honest
--    if that assumption ever changes).
-- ------------------------------------------------------------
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
     SET status = 'out_for_delivery'
   WHERE id = p_order_id
     AND status = 'ready'
  RETURNING * INTO v_order;

  IF v_order IS NULL THEN
    RAISE EXCEPTION 'ORDER_NOT_READY: Order does not exist or is no longer in ready state';
  END IF;

  IF NOT public.is_partner_eligible_for_store(v_partner.id, v_order.store_id) THEN
    UPDATE public.orders SET status = 'ready' WHERE id = p_order_id;
    RAISE EXCEPTION 'NOT_ELIGIBLE: This order belongs to a store''s own delivery network';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.delivery_assignments
     WHERE order_id = p_order_id AND status != 'cancelled'
  ) THEN
    UPDATE public.orders SET status = 'ready' WHERE id = p_order_id;
    RAISE EXCEPTION 'ALREADY_ASSIGNED';
  END IF;

  SELECT lat, lng
    INTO v_pickup_lat, v_pickup_lng
    FROM public.resolve_order_pickup_point(p_order_id);

  IF v_pickup_lat IS NULL OR v_pickup_lng IS NULL THEN
    UPDATE public.orders SET status = 'ready' WHERE id = p_order_id;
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
    UPDATE public.orders SET status = 'ready' WHERE id = p_order_id;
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
    UPDATE public.orders SET status = 'ready' WHERE id = p_order_id;
    RAISE EXCEPTION 'ALREADY_ASSIGNED';
  END;

  RETURN v_assignment_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.accept_delivery_order(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_delivery_order(UUID) TO authenticated;

-- ------------------------------------------------------------
-- 7. delivery_pool_events: narrow realtime signal for the
--    provider app. Deliberately carries NO customer or payment
--    data — only enough to know "re-fetch your nearby orders".
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.delivery_pool_events (
  id BIGSERIAL PRIMARY KEY,
  order_id UUID NOT NULL,
  store_id UUID,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_delivery_pool_events_created ON public.delivery_pool_events(created_at DESC);

ALTER TABLE public.delivery_pool_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "delivery_partner_pool_events_select" ON public.delivery_pool_events;
CREATE POLICY "delivery_partner_pool_events_select" ON public.delivery_pool_events
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.delivery_partners
      WHERE user_id = auth.uid() AND verified = true
    )
  );

DROP POLICY IF EXISTS "super_admin_pool_events_all" ON public.delivery_pool_events;
CREATE POLICY "super_admin_pool_events_all" ON public.delivery_pool_events
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.log_delivery_pool_event() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.status = 'ready')
     OR (TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND (NEW.status = 'ready' OR OLD.status = 'ready')) THEN
    INSERT INTO public.delivery_pool_events (order_id, store_id, status)
    VALUES (NEW.id, NEW.store_id, NEW.status);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_order_delivery_pool_event ON public.orders;
CREATE TRIGGER on_order_delivery_pool_event
  AFTER INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.log_delivery_pool_event();

-- Housekeeping: callable manually or on a schedule (e.g. pg_cron,
-- if enabled on this project) to trim old events. Not run
-- automatically here so this migration has no cron dependency.
CREATE OR REPLACE FUNCTION public.cleanup_delivery_pool_events() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$
  DELETE FROM public.delivery_pool_events WHERE created_at < now() - interval '24 hours';
$$;

-- Make sure the table streams over Realtime. If your project manages
-- publications another way, enable Realtime for this table from
-- Database > Replication in the Supabase dashboard instead.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'delivery_pool_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.delivery_pool_events;
  END IF;
END $$;
