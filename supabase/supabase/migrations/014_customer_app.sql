-- ============================================================
-- 014_customer_app.sql
-- Customer-facing tables, RLS policies, and delivery zone RPC
-- Run AFTER 001–013 on the same Supabase project.
-- ============================================================

-- -------------------------------------------------------
-- 1. New tables
-- -------------------------------------------------------

-- Customer saved addresses
CREATE TABLE public.addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'home' CHECK (label IN ('home', 'work', 'other')),
  address_text TEXT NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_addresses_user ON public.addresses(user_id);

-- Post-delivery reviews
CREATE TABLE public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  photos JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(order_id, customer_id)  -- one review per order per customer
);

CREATE INDEX idx_reviews_order ON public.reviews(order_id);
CREATE INDEX idx_reviews_customer ON public.reviews(customer_id);
CREATE INDEX idx_reviews_store ON public.reviews(store_id);

-- FCM push token storage
CREATE TABLE public.push_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  fcm_token TEXT NOT NULL,
  device_type TEXT DEFAULT 'android',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, fcm_token)
);

CREATE INDEX idx_push_tokens_user ON public.push_tokens(user_id);

-- -------------------------------------------------------
-- 2. Enable RLS on new tables
-- -------------------------------------------------------
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;

-- -------------------------------------------------------
-- 3. Super admin full access on new tables
-- -------------------------------------------------------
CREATE POLICY "super_admin_addresses_all" ON public.addresses
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE POLICY "super_admin_reviews_all" ON public.reviews
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE POLICY "super_admin_push_tokens_all" ON public.push_tokens
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- -------------------------------------------------------
-- 4. Customer RLS policies
-- -------------------------------------------------------

-- 4a. Users: customers can read AND update their own row (name, phone, avatar)
CREATE POLICY "customer_update_own_profile" ON public.users
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- 4b. Addresses: full CRUD on own rows
CREATE POLICY "customer_addresses_select" ON public.addresses
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY "customer_addresses_insert" ON public.addresses
  FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY "customer_addresses_update" ON public.addresses
  FOR UPDATE USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "customer_addresses_delete" ON public.addresses
  FOR DELETE USING (user_id = auth.uid());

-- 4c. Push tokens: full CRUD on own rows
CREATE POLICY "customer_push_tokens_select" ON public.push_tokens
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY "customer_push_tokens_insert" ON public.push_tokens
  FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY "customer_push_tokens_update" ON public.push_tokens
  FOR UPDATE USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "customer_push_tokens_delete" ON public.push_tokens
  FOR DELETE USING (user_id = auth.uid());

-- 4d. Stores: customers can read approved stores (supplements existing public_read)
CREATE POLICY "customer_stores_read_approved" ON public.stores
  FOR SELECT USING (status = 'approved');

-- 4e. Store products: customers can read available products
CREATE POLICY "customer_store_products_read_available" ON public.store_products
  FOR SELECT USING (is_available = true);

-- 4f. Orders: customers can create orders for themselves
CREATE POLICY "customer_orders_insert" ON public.orders
  FOR INSERT WITH CHECK (customer_id = auth.uid());

-- 4g. Order items: customers can insert items for their own orders
CREATE POLICY "customer_order_items_insert" ON public.order_items
  FOR INSERT WITH CHECK (
    order_id IN (SELECT id FROM public.orders WHERE customer_id = auth.uid())
  );

-- 4h. Order items: customers can read their own order items
-- (supplements existing customer_own_order_items from 010)
-- Already exists in 010_rls_policies.sql, skipping.

-- 4i. Service requests: create for self, read own
CREATE POLICY "customer_service_requests_insert" ON public.service_requests
  FOR INSERT WITH CHECK (customer_id = auth.uid());

CREATE POLICY "customer_service_requests_select" ON public.service_requests
  FOR SELECT USING (customer_id = auth.uid());

-- 4j. Workforce requests: create for self, read own
CREATE POLICY "customer_workforce_requests_insert" ON public.workforce_requests
  FOR INSERT WITH CHECK (true);  -- workforce requests don't have customer_id FK

CREATE POLICY "customer_workforce_requests_select" ON public.workforce_requests
  FOR SELECT USING (true);  -- read own determined by app logic since no FK

-- 4k. Payments: read own (through order)
CREATE POLICY "customer_payments_select" ON public.payments
  FOR SELECT USING (
    order_id IN (SELECT id FROM public.orders WHERE customer_id = auth.uid())
  );

-- 4l. Reviews: insert own, read own
CREATE POLICY "customer_reviews_insert" ON public.reviews
  FOR INSERT WITH CHECK (customer_id = auth.uid());

CREATE POLICY "customer_reviews_select" ON public.reviews
  FOR SELECT USING (customer_id = auth.uid());

-- Also allow reading reviews publicly for store ratings
CREATE POLICY "public_reviews_read" ON public.reviews
  FOR SELECT USING (true);

-- 4m. Delivery assignments: read where the linked order belongs to customer
--     (needed for delivery OTP display — rule 4.7)
CREATE POLICY "customer_delivery_assignments_select" ON public.delivery_assignments
  FOR SELECT USING (
    order_id IN (SELECT id FROM public.orders WHERE customer_id = auth.uid())
  );

-- 4n. Order status history: read own order history
CREATE POLICY "customer_order_status_history_select" ON public.order_status_history
  FOR SELECT USING (
    order_id IN (SELECT id FROM public.orders WHERE customer_id = auth.uid())
  );

-- -------------------------------------------------------
-- 5. Delivery zone check RPC function
-- Uses Haversine formula to compute distance, then finds
-- the matching pricing_rules slab for that zone.
-- Called via supabase.rpc('check_delivery_zone', { p_lat, p_lng })
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_delivery_zone(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION
)
RETURNS TABLE(
  zone_id UUID,
  zone_name TEXT,
  in_range BOOLEAN,
  delivery_charge NUMERIC,
  platform_fee_percent NUMERIC
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_zone RECORD;
  v_distance_km NUMERIC;
  v_pricing RECORD;
  v_found BOOLEAN := false;
BEGIN
  -- Check each active delivery zone
  FOR v_zone IN
    SELECT dz.id, dz.name, dz.center_lat, dz.center_lng, dz.radius_km
    FROM public.delivery_zones dz
    WHERE dz.is_active = true
    ORDER BY
      -- Order by distance so we find the nearest zone first
      (6371 * acos(
        cos(radians(p_lat)) * cos(radians(dz.center_lat)) *
        cos(radians(dz.center_lng) - radians(p_lng)) +
        sin(radians(p_lat)) * sin(radians(dz.center_lat))
      ))
  LOOP
    -- Haversine distance in km
    v_distance_km := 6371 * acos(
      LEAST(1.0, GREATEST(-1.0,
        cos(radians(p_lat)) * cos(radians(v_zone.center_lat)) *
        cos(radians(v_zone.center_lng) - radians(p_lng)) +
        sin(radians(p_lat)) * sin(radians(v_zone.center_lat))
      ))
    );

    IF v_distance_km <= v_zone.radius_km THEN
      -- Find the matching pricing slab for this distance
      SELECT pr.delivery_charge, pr.platform_fee_percent
      INTO v_pricing
      FROM public.pricing_rules pr
      WHERE pr.zone_id = v_zone.id
        AND pr.is_active = true
        AND v_distance_km >= pr.min_distance_km
        AND v_distance_km < pr.max_distance_km
      ORDER BY pr.min_distance_km
      LIMIT 1;

      zone_id := v_zone.id;
      zone_name := v_zone.name;
      in_range := true;
      delivery_charge := COALESCE(v_pricing.delivery_charge, 0);
      platform_fee_percent := COALESCE(v_pricing.platform_fee_percent, 0);
      v_found := true;
      RETURN NEXT;
      RETURN;
    END IF;
  END LOOP;

  -- No zone matched — return out of range
  IF NOT v_found THEN
    zone_id := NULL;
    zone_name := NULL;
    in_range := false;
    delivery_charge := 0;
    platform_fee_percent := 0;
    RETURN NEXT;
  END IF;
END;
$$;
