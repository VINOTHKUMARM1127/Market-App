-- ============================================================
-- 017_provider_app.sql
-- Provider + Delivery app: new tables, RPCs, trigger, RLS fixes
-- ============================================================

-- -------------------------------------------------------
-- 1. NEW TABLES
-- -------------------------------------------------------

-- Service providers (uses existing store_status enum: pending|approved|rejected)
CREATE TABLE public.service_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  status public.store_status NOT NULL DEFAULT 'pending',
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_service_providers_user ON public.service_providers(user_id);
CREATE INDEX idx_service_providers_status ON public.service_providers(status);

CREATE TRIGGER set_service_providers_updated_at
  BEFORE UPDATE ON public.service_providers
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Service provider ↔ category junction
CREATE TABLE public.service_provider_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES public.service_providers(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.service_categories(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(provider_id, category_id)
);

CREATE INDEX idx_service_provider_categories_provider ON public.service_provider_categories(provider_id);

-- Track which real-world provider was dispatched for a service request
ALTER TABLE public.service_requests
  ADD COLUMN provider_id UUID REFERENCES public.service_providers(id);

CREATE INDEX idx_service_requests_provider ON public.service_requests(provider_id);

-- -------------------------------------------------------
-- 2. RPC FUNCTIONS
-- -------------------------------------------------------

-- 2.1 Store owner edits own business info (excludes admin-only fields)
CREATE OR REPLACE FUNCTION public.update_store_profile(
  p_store_id UUID,
  p_name TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL,
  p_owner_phone TEXT DEFAULT NULL,
  p_owner_email TEXT DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  UPDATE public.stores SET
    name = COALESCE(p_name, name),
    address = COALESCE(p_address, address),
    lat = COALESCE(p_lat, lat),
    lng = COALESCE(p_lng, lng),
    owner_phone = COALESCE(p_owner_phone, owner_phone),
    owner_email = COALESCE(p_owner_email, owner_email)
  WHERE id = p_store_id AND owner_id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Store not found or not owned by caller';
  END IF;
END;
$$;

-- 2.2 Delivery partner updates live position + sharing toggle
CREATE OR REPLACE FUNCTION public.update_delivery_location(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_location_sharing_active BOOLEAN
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  UPDATE public.delivery_partners SET
    current_lat = p_lat,
    current_lng = p_lng,
    location_sharing_active = p_location_sharing_active
  WHERE user_id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery partner profile not found for caller';
  END IF;
END;
$$;

-- 2.3 Nearby available orders (ready, unassigned, within radius)
CREATE OR REPLACE FUNCTION public.nearby_available_orders(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_radius_km NUMERIC DEFAULT 10
) RETURNS TABLE (
  order_id UUID, store_id UUID, delivery_address TEXT,
  delivery_lat DOUBLE PRECISION, delivery_lng DOUBLE PRECISION,
  total NUMERIC, distance_km NUMERIC
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.delivery_partners
    WHERE user_id = auth.uid() AND verified = true AND location_sharing_active = true
  ) THEN
    RAISE EXCEPTION 'Caller is not a verified, active delivery partner';
  END IF;

  RETURN QUERY
  SELECT o.id, o.store_id, o.delivery_address, o.delivery_lat, o.delivery_lng, o.total,
    (6371 * acos(LEAST(1.0, GREATEST(-1.0,
      cos(radians(p_lat)) * cos(radians(o.delivery_lat)) *
      cos(radians(o.delivery_lng) - radians(p_lng)) +
      sin(radians(p_lat)) * sin(radians(o.delivery_lat))
    )))) AS distance_km
  FROM public.orders o
  WHERE o.status = 'ready'
    AND NOT EXISTS (
      SELECT 1 FROM public.delivery_assignments da
      WHERE da.order_id = o.id AND da.status != 'cancelled'
    )
  HAVING (6371 * acos(LEAST(1.0, GREATEST(-1.0,
      cos(radians(p_lat)) * cos(radians(o.delivery_lat)) *
      cos(radians(o.delivery_lng) - radians(p_lng)) +
      sin(radians(p_lat)) * sin(radians(o.delivery_lat))
    )))) <= p_radius_km
  ORDER BY distance_km;
END;
$$;

-- 2.4 Accept delivery order (first-accept-wins, moves order to out_for_delivery)
CREATE OR REPLACE FUNCTION public.accept_delivery_order(p_order_id UUID)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_partner_id UUID;
  v_assignment_id UUID;
BEGIN
  SELECT id INTO v_partner_id FROM public.delivery_partners
  WHERE user_id = auth.uid() AND verified = true AND location_sharing_active = true;

  IF v_partner_id IS NULL THEN
    RAISE EXCEPTION 'Caller is not a verified, active delivery partner';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.delivery_assignments
    WHERE order_id = p_order_id AND status != 'cancelled'
  ) THEN
    RAISE EXCEPTION 'Order already has an active assignment';
  END IF;

  INSERT INTO public.delivery_assignments (order_id, partner_id, status)
  VALUES (p_order_id, v_partner_id, 'assigned')
  RETURNING id INTO v_assignment_id;

  UPDATE public.orders SET status = 'out_for_delivery' WHERE id = p_order_id;

  RETURN v_assignment_id;
END;
$$;

-- 2.5 Confirm delivery (validates OTP, flips both assignment + order to delivered)
CREATE OR REPLACE FUNCTION public.confirm_delivery(p_assignment_id UUID, p_otp TEXT)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_order_id UUID;
BEGIN
  SELECT da.order_id INTO v_order_id
  FROM public.delivery_assignments da
  JOIN public.delivery_partners dp ON dp.id = da.partner_id
  WHERE da.id = p_assignment_id AND dp.user_id = auth.uid() AND da.otp = p_otp;

  IF v_order_id IS NULL THEN
    RAISE EXCEPTION 'Invalid OTP or assignment not owned by caller';
  END IF;

  UPDATE public.delivery_assignments SET status = 'delivered' WHERE id = p_assignment_id;
  UPDATE public.orders SET status = 'delivered' WHERE id = v_order_id;
END;
$$;

-- 2.6 Seller order status update (guarded to safe forward set only)
CREATE OR REPLACE FUNCTION public.update_order_status(p_order_id UUID, p_new_status public.order_status)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF p_new_status NOT IN ('confirmed', 'processing', 'ready', 'cancelled') THEN
    RAISE EXCEPTION 'Sellers may only set confirmed, processing, ready, or cancelled';
  END IF;

  UPDATE public.orders o SET status = p_new_status
  FROM public.stores s
  WHERE o.id = p_order_id
    AND o.store_id = s.id
    AND s.owner_id = auth.uid()
    AND s.status = 'approved'
    AND s.fulfillment_mode = 'self_fulfilled';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found, not yours, or store is not self-fulfilled';
  END IF;
END;
$$;

-- -------------------------------------------------------
-- 3. TRIGGER: Auto-generate delivery OTP on assignment creation
-- -------------------------------------------------------

CREATE OR REPLACE FUNCTION public.generate_delivery_otp()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  NEW.otp := lpad(floor(random() * 1000000)::text, 6, '0');
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_delivery_assignment_created
  BEFORE INSERT ON public.delivery_assignments
  FOR EACH ROW EXECUTE FUNCTION public.generate_delivery_otp();

-- -------------------------------------------------------
-- 4. RLS ADDITIONS & FIXES
-- -------------------------------------------------------

-- 4.1 STORES: self-serve creation (no UPDATE policy — use update_store_profile() RPC)
CREATE POLICY "store_owner_stores_insert" ON public.stores
  FOR INSERT WITH CHECK (owner_id = auth.uid() AND status = 'pending');

-- 4.2 FIX: Replace over-broad store_products policy with fulfillment_mode gate
DROP POLICY IF EXISTS "store_owner_store_products_all" ON public.store_products;
CREATE POLICY "store_owner_store_products_all" ON public.store_products
  FOR ALL USING (
    store_id IN (SELECT id FROM public.stores
      WHERE owner_id = auth.uid() AND status = 'approved' AND fulfillment_mode = 'self_fulfilled')
  ) WITH CHECK (
    store_id IN (SELECT id FROM public.stores
      WHERE owner_id = auth.uid() AND status = 'approved' AND fulfillment_mode = 'self_fulfilled')
  );

-- 4.3 FIX: Replace over-broad working_hours policy with fulfillment_mode gate
DROP POLICY IF EXISTS "store_owner_working_hours_all" ON public.store_working_hours;
CREATE POLICY "store_owner_working_hours_all" ON public.store_working_hours
  FOR ALL USING (
    store_id IN (SELECT id FROM public.stores
      WHERE owner_id = auth.uid() AND status = 'approved' AND fulfillment_mode = 'self_fulfilled')
  ) WITH CHECK (
    store_id IN (SELECT id FROM public.stores
      WHERE owner_id = auth.uid() AND status = 'approved' AND fulfillment_mode = 'self_fulfilled')
  );

-- 4.4 Commission read-only for store owners
CREATE POLICY "store_owner_commissions_select" ON public.commissions
  FOR SELECT USING (
    store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid() AND status = 'approved')
  );

CREATE POLICY "store_owner_commission_agreements_select" ON public.commission_agreements
  FOR SELECT USING (
    store_id IN (SELECT id FROM public.stores WHERE owner_id = auth.uid() AND status = 'approved')
  );

-- 4.5 DELIVERY PARTNERS: self-serve creation (no UPDATE policy — use update_delivery_location() RPC)
CREATE POLICY "delivery_partner_insert" ON public.delivery_partners
  FOR INSERT WITH CHECK (
    user_id = auth.uid() AND kyc_status = 'pending' AND verified = false
  );

-- 4.6 Delivery assignment transit updates (only picked_up / in_transit — delivered goes through confirm_delivery())
CREATE POLICY "delivery_partner_assignment_transit_update" ON public.delivery_assignments
  FOR UPDATE USING (
    partner_id IN (SELECT id FROM public.delivery_partners WHERE user_id = auth.uid() AND verified = true)
  ) WITH CHECK (
    status IN ('picked_up', 'in_transit')
  );

-- 4.7 SERVICE PROVIDERS: self-serve creation + category selection + own read
ALTER TABLE public.service_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_provider_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_provider_insert" ON public.service_providers
  FOR INSERT WITH CHECK (user_id = auth.uid() AND status = 'pending');

CREATE POLICY "service_provider_select_own" ON public.service_providers
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY "service_provider_categories_insert" ON public.service_provider_categories
  FOR INSERT WITH CHECK (
    provider_id IN (SELECT id FROM public.service_providers WHERE user_id = auth.uid())
  );

CREATE POLICY "service_provider_categories_select" ON public.service_provider_categories
  FOR SELECT USING (
    provider_id IN (SELECT id FROM public.service_providers WHERE user_id = auth.uid())
  );

-- 4.8 Super admin full access on new tables
CREATE POLICY "super_admin_service_providers_all" ON public.service_providers
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
CREATE POLICY "super_admin_service_provider_categories_all" ON public.service_provider_categories
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- 4.9 Store owner can also see own pending stores (needed for onboarding/pending screen)
-- The existing policy only shows approved stores. We need pending visibility too.
CREATE POLICY "store_owner_stores_select_pending" ON public.stores
  FOR SELECT USING (
    owner_id = auth.uid() AND status IN ('pending', 'rejected')
  );
