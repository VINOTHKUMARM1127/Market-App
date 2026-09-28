-- ============================================================
-- 069_admin_store_default.sql
-- Store Selection & Order Routing Feature
-- ============================================================

-- 1. Modify stores table to support Admin Store
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS is_admin_store BOOLEAN NOT NULL DEFAULT false;

-- Ensure only one admin store exists
CREATE UNIQUE INDEX IF NOT EXISTS idx_stores_single_admin ON public.stores(is_admin_store) WHERE is_admin_store = true;

-- Relax section_id requirement for admin store
ALTER TABLE public.stores ALTER COLUMN section_id DROP NOT NULL;
ALTER TABLE public.stores ADD CONSTRAINT chk_stores_admin_or_section CHECK (is_admin_store OR section_id IS NOT NULL);

-- 2. Seed Admin Store
INSERT INTO public.stores (name, status, is_admin_store, owner_id, section_id, is_client_owned, fulfillment_mode)
VALUES ('Admin Store', 'approved', true, NULL, NULL, true, 'self_fulfilled')
ON CONFLICT DO NOTHING;

-- 3. Helper to get admin store ID
CREATE OR REPLACE FUNCTION public.get_admin_store_id() RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.stores WHERE is_admin_store = true LIMIT 1;
$$;

-- 4. Protect Admin Store from modification/deletion
CREATE OR REPLACE FUNCTION public.protect_admin_store() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF OLD.is_admin_store = true THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Cannot delete the admin store';
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.is_admin_store = false THEN
        RAISE EXCEPTION 'Cannot demote the admin store';
      END IF;
      IF NEW.status != 'approved' THEN
        RAISE EXCEPTION 'Admin store must remain approved';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_admin_store_trigger ON public.stores;
CREATE TRIGGER protect_admin_store_trigger
  BEFORE UPDATE OR DELETE ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.protect_admin_store();

-- 5. Orders: Default missing store_id to admin store
CREATE OR REPLACE FUNCTION public.set_order_admin_store() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.store_id IS NULL THEN
    NEW.store_id := public.get_admin_store_id();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_order_default_admin_store ON public.orders;
CREATE TRIGGER on_order_default_admin_store
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_order_admin_store();

-- 6. Backfill orders and enforce NOT NULL
UPDATE public.orders SET store_id = public.get_admin_store_id() WHERE store_id IS NULL;
ALTER TABLE public.orders ALTER COLUMN store_id SET NOT NULL;

-- 7. Update set_order_source trigger
CREATE OR REPLACE FUNCTION public.set_order_source()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_is_admin BOOLEAN;
  v_mode public.fulfillment_mode;
BEGIN
  -- Defensive check just in case it runs before on_order_default_admin_store
  IF NEW.store_id IS NULL THEN
    NEW.store_id := public.get_admin_store_id();
  END IF;

  SELECT is_admin_store, fulfillment_mode INTO v_is_admin, v_mode
  FROM public.stores WHERE id = NEW.store_id;

  IF v_is_admin THEN
    NEW.order_source := 'owner_stock';
  ELSIF v_mode = 'commission_only' THEN
    NEW.order_source := 'partner_commission';
  ELSE
    NEW.order_source := 'partner_self';
  END IF;

  RETURN NEW;
END;
$$;

-- 8. Recreate place_order with Admin Store logic and COD guard (from 054 & 066)
CREATE OR REPLACE FUNCTION public.place_order(
  p_section_id UUID,
  p_store_id UUID DEFAULT NULL,
  p_items JSONB DEFAULT '[]'::jsonb,
  p_payment_method TEXT DEFAULT 'cod',
  p_delivery_address TEXT DEFAULT NULL,
  p_delivery_lat DOUBLE PRECISION DEFAULT NULL,
  p_delivery_lng DOUBLE PRECISION DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_customer_id UUID := auth.uid();
  v_order_id UUID;
  v_item JSONB;
  v_product_id UUID;
  v_variant_id UUID;
  v_quantity NUMERIC;
  v_unit_price NUMERIC;
  v_mrp NUMERIC;
  v_product_name TEXT;
  v_variant_label TEXT;
  v_section_id UUID;
  v_subtotal NUMERIC := 0;
  v_zone RECORD;
  v_delivery_charge NUMERIC := 0;
  v_platform_fee NUMERIC := 0;
  v_grand_total NUMERIC := 0;
  v_resolved_store_id UUID;
  v_is_admin_store BOOLEAN;
  v_store_status public.store_status;
BEGIN
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;

  -- COD Guard
  IF p_payment_method = 'cod' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.users
      WHERE id = v_customer_id AND verification_status = 'verified'
    ) THEN
      RAISE EXCEPTION 'COD is only available for verified customers';
    END IF;
  END IF;

  -- Resolve Store
  IF p_store_id IS NULL OR p_store_id = public.get_admin_store_id() THEN
    v_resolved_store_id := public.get_admin_store_id();
    v_is_admin_store := true;
  ELSE
    SELECT status INTO v_store_status FROM public.stores WHERE id = p_store_id AND is_admin_store = false;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid store';
    END IF;
    IF v_store_status != 'approved' THEN
      RAISE EXCEPTION 'Store is not approved for ordering';
    END IF;
    v_resolved_store_id := p_store_id;
    v_is_admin_store := false;
  END IF;

  -- Delivery zone / charge / platform-fee % re-derived server-side
  SELECT * INTO v_zone FROM public.check_delivery_zone(p_delivery_lat, p_delivery_lng) LIMIT 1;
  IF v_zone.in_range IS NOT TRUE THEN
    RAISE EXCEPTION 'Delivery address is outside all delivery zones';
  END IF;
  v_delivery_charge := COALESCE(v_zone.delivery_charge, 0);

  INSERT INTO public.orders (
    customer_id, section_id, store_id, payment_method,
    delivery_address, delivery_lat, delivery_lng
  ) VALUES (
    v_customer_id, p_section_id, v_resolved_store_id, p_payment_method::public.payment_method,
    p_delivery_address, p_delivery_lat, p_delivery_lng
  ) RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_product_id := (v_item->>'product_id')::UUID;
    v_variant_id := NULLIF(v_item->>'variant_id', '')::UUID;
    v_quantity   := (v_item->>'quantity')::NUMERIC;
    v_unit_price := NULL; v_mrp := NULL; v_variant_label := NULL; v_section_id := NULL;

    IF v_quantity IS NULL OR v_quantity <= 0 THEN
      RAISE EXCEPTION 'Invalid quantity for product %', v_product_id;
    END IF;

    IF NOT v_is_admin_store THEN
      -- Store-scoped item
      SELECT sp.price, sp.mrp, p.name, p.section_id INTO v_unit_price, v_mrp, v_product_name, v_section_id
      FROM public.store_products sp JOIN public.products p ON p.id = sp.product_id
      WHERE sp.store_id = v_resolved_store_id AND sp.product_id = v_product_id AND sp.is_available = true;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Product % is not available in this store', v_product_id;
      END IF;
      v_variant_id := NULL;
    ELSE
      -- Owner-stock item (Admin Store)
      IF v_variant_id IS NOT NULL THEN
        SELECT pv.price, pv.mrp, pv.label, p.name, p.section_id
        INTO v_unit_price, v_mrp, v_variant_label, v_product_name, v_section_id
        FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = v_variant_id AND pv.product_id = v_product_id AND pv.is_active = true;
      END IF;
      IF v_unit_price IS NULL THEN
        SELECT pv.id, pv.price, pv.mrp, pv.label, p.name, p.section_id
        INTO v_variant_id, v_unit_price, v_mrp, v_variant_label, v_product_name, v_section_id
        FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.product_id = v_product_id AND pv.is_default = true AND pv.is_active = true
        LIMIT 1;
      END IF;
      IF v_unit_price IS NULL THEN
        RAISE EXCEPTION 'Product % has no purchasable price', v_product_id;
      END IF;
    END IF;

    INSERT INTO public.order_items (
      order_id, product_id, product_name, quantity, unit_price, total_price, variant_id, variant_label, section_id
    ) VALUES (
      v_order_id, v_product_id, v_product_name, v_quantity, v_unit_price, v_unit_price * v_quantity, v_variant_id, v_variant_label, v_section_id
    );

    v_subtotal := v_subtotal + (v_unit_price * v_quantity);
  END LOOP;

  v_platform_fee := ROUND(v_subtotal * COALESCE(v_zone.platform_fee_percent, 0) / 100, 2);
  v_grand_total := v_subtotal + v_delivery_charge + v_platform_fee;

  UPDATE public.orders
  SET total = v_subtotal, delivery_charge = v_delivery_charge, platform_fee = v_platform_fee
  WHERE id = v_order_id;

  -- COD payment row is written here
  IF p_payment_method = 'cod' THEN
    INSERT INTO public.payments (order_id, method, status, amount)
    VALUES (v_order_id, 'cod', 'pending', v_grand_total);
  END IF;

  RETURN v_order_id;
END;
$$;
