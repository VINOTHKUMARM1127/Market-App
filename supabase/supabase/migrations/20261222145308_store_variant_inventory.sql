BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- A listing keeps its existing price and stock until the seller configures a pack.
-- Never copy the product balance into every pack.
CREATE TABLE public.store_variant_inventory (
  store_product_id uuid NOT NULL REFERENCES public.store_products(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  price numeric(10,2) NOT NULL CHECK(price > 0 AND price <> 'NaN'::numeric),
  stock_quantity integer NOT NULL CHECK(stock_quantity >= 0),
  PRIMARY KEY(store_product_id,variant_id)
);
CREATE INDEX store_variant_inventory_variant ON public.store_variant_inventory(variant_id);
ALTER TABLE public.store_variant_inventory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_variant_inventory FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.store_variant_inventory TO anon, authenticated;
GRANT INSERT, UPDATE(price, stock_quantity) ON public.store_variant_inventory TO authenticated;
GRANT ALL ON public.store_variant_inventory TO service_role;

CREATE POLICY listing_visible ON public.store_variant_inventory FOR SELECT TO anon, authenticated
USING (EXISTS (SELECT FROM public.store_products sp WHERE sp.id=store_product_id));

CREATE POLICY owner_writes ON public.store_variant_inventory FOR ALL TO authenticated
USING (EXISTS (
  SELECT FROM public.store_products sp JOIN public.stores s ON s.id=sp.store_id
  WHERE sp.id=store_product_id AND s.owner_id=(SELECT auth.uid()) AND s.status='approved'
    AND s.fulfillment_mode='self_fulfilled' AND NOT s.is_admin_store
))
WITH CHECK (EXISTS (
  SELECT FROM public.store_products sp JOIN public.stores s ON s.id=sp.store_id
  JOIN public.product_variants pv ON pv.product_id=sp.product_id
  WHERE sp.id=store_product_id AND pv.id=variant_id AND pv.is_active
    AND s.owner_id=(SELECT auth.uid()) AND s.status='approved'
    AND s.fulfillment_mode='self_fulfilled' AND NOT s.is_admin_store
));

-- A configured but empty listing must not fall back to the old product price.
CREATE VIEW public.store_catalog WITH (security_invoker=true) AS
SELECT sp.id, sp.store_id,sp.product_id,sp.created_at,
  CASE WHEN packs.configured THEN packs.low ELSE sp.price END AS price,
  CASE WHEN packs.configured THEN NULL ELSE sp.mrp END AS mrp,
  CASE WHEN packs.configured THEN coalesce(packs.units,0) ELSE sp.stock_quantity END AS stock_quantity,
  sp.is_available AND (NOT packs.configured OR packs.low IS NOT NULL) AS is_available,
  packs.configured AS variant_pricing, coalesce(packs.options,'[]'::jsonb) AS variants
FROM public.store_products sp
CROSS JOIN LATERAL (
  SELECT count(*)>0 AS configured,
    min(i.price) FILTER(WHERE pv.id IS NOT NULL) AS low,
    sum(i.stock_quantity) FILTER(WHERE pv.id IS NOT NULL) AS units,
    jsonb_agg(jsonb_build_object('id',pv.id,'label',pv.label,'is_default',pv.is_default,
      'sort_order',pv.sort_order,'price',i.price,'stock_quantity',i.stock_quantity,'is_active',true)
      ORDER BY pv.sort_order,pv.id) FILTER(WHERE pv.id IS NOT NULL) AS options
  FROM public.store_variant_inventory i
  LEFT JOIN public.product_variants pv ON pv.id=i.variant_id AND pv.product_id=sp.product_id
    AND pv.is_active AND i.stock_quantity>0
  WHERE i.store_product_id=sp.id
) packs;
GRANT SELECT ON public.store_catalog TO anon,authenticated,service_role;

ALTER TABLE market_private.inventory_reservations ADD COLUMN store_variant_id uuid;
CREATE OR REPLACE FUNCTION market_private.reserve_order_stock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  order_store uuid;
  is_admin_store boolean;
  partner_stock public.store_products%ROWTYPE;
BEGIN
  IF current_setting('marketplace.reserve_checkout_stock', true) IS DISTINCT FROM 'on' AND NEW.variant_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.product_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.quantity <= 0 OR NEW.quantity <> trunc(NEW.quantity) THEN
    RAISE EXCEPTION 'Quantity must be a positive number of units';
  END IF;

  SELECT s.id, s.is_admin_store INTO STRICT order_store, is_admin_store
  FROM public.orders o JOIN public.stores s ON s.id = o.store_id WHERE o.id = NEW.order_id;

  IF is_admin_store AND current_setting('marketplace.reserve_checkout_stock', true) IS DISTINCT FROM 'on' THEN
    RETURN NEW;
  END IF;
  IF is_admin_store THEN
    UPDATE public.products SET stock_quantity = stock_quantity - NEW.quantity::integer
    WHERE id = NEW.product_id AND is_active AND stock_quantity >= NEW.quantity;
    IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient stock for %', NEW.product_name; END IF;
  ELSE
    SELECT * INTO partner_stock FROM public.store_products
    WHERE store_id = order_store AND product_id = NEW.product_id AND is_available FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Item unavailable at the selected store'; END IF;
    IF NEW.variant_id IS NOT NULL THEN
      UPDATE public.store_variant_inventory SET stock_quantity=stock_quantity-NEW.quantity::integer
      WHERE store_product_id=partner_stock.id AND variant_id=NEW.variant_id
        AND price=NEW.unit_price AND stock_quantity>=NEW.quantity;
      IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient stock or changed price for %', NEW.variant_label; END IF;
      INSERT INTO market_private.inventory_reservations
        (order_id,order_item_id,product_id,store_product_id,store_variant_id,quantity)
      VALUES (NEW.order_id,NEW.id,NEW.product_id,partner_stock.id,NEW.variant_id,NEW.quantity::integer);
      RETURN NEW;
    END IF;
    IF EXISTS (SELECT FROM public.store_variant_inventory WHERE store_product_id=partner_stock.id) THEN
      RAISE EXCEPTION 'Select an available variant';
    END IF;
    -- Existing partner catalog rows without a stock count use the availability flag.
    IF partner_stock.stock_quantity IS NULL THEN RETURN NEW; END IF;
    UPDATE public.store_products SET stock_quantity = stock_quantity - NEW.quantity::integer
    WHERE id = partner_stock.id AND stock_quantity >= NEW.quantity;
    IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient stock for %', NEW.product_name; END IF;
  END IF;
  INSERT INTO market_private.inventory_reservations (order_id, order_item_id, product_id, store_product_id, quantity)
  VALUES (NEW.order_id, NEW.id, NEW.product_id, partner_stock.id, NEW.quantity::integer);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION market_private.release_order_stock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  reservation market_private.inventory_reservations%ROWTYPE;
  is_owner_stock boolean;
BEGIN
  SELECT is_admin_store INTO is_owner_stock FROM public.stores WHERE id = NEW.store_id;
  FOR reservation IN DELETE FROM market_private.inventory_reservations
    WHERE order_id = NEW.id RETURNING *
  LOOP
    IF is_owner_stock THEN
      UPDATE public.products SET stock_quantity = stock_quantity + reservation.quantity WHERE id = reservation.product_id;
    ELSIF reservation.store_variant_id IS NOT NULL THEN
      UPDATE public.store_variant_inventory SET stock_quantity=stock_quantity+reservation.quantity
      WHERE store_product_id=reservation.store_product_id AND variant_id=reservation.store_variant_id;
    ELSIF reservation.store_product_id IS NOT NULL THEN
      UPDATE public.store_products SET stock_quantity = stock_quantity + reservation.quantity
      WHERE id = reservation.store_product_id AND stock_quantity IS NOT NULL;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION market_private.place_order(
  p_section_id UUID,
  p_store_id UUID DEFAULT NULL,
  p_items JSONB DEFAULT '[]'::jsonb,
  p_payment_method TEXT DEFAULT 'cod',
  p_delivery_address TEXT DEFAULT NULL,
  p_delivery_lat DOUBLE PRECISION DEFAULT NULL,
  p_delivery_lng DOUBLE PRECISION DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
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
  v_item_type public.catalog_item_type;
  v_subtotal NUMERIC := 0;
  v_zone RECORD;
  v_delivery_charge NUMERIC := 0;
  v_platform_fee NUMERIC := 0;
  v_grand_total NUMERIC := 0;
  v_resolved_store_id UUID;
  v_is_admin_store BOOLEAN;
  v_store_status public.store_status;
  v_listing_id uuid;
BEGIN
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_section_id IS NULL THEN
    RAISE EXCEPTION 'section_id is required';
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

    -- Block service items from cart checkout
    SELECT c.item_type INTO v_item_type
    FROM public.products p
    JOIN public.categories c ON c.id = p.category_id
    WHERE p.id = v_product_id;

    IF v_item_type = 'service' THEN
      RAISE EXCEPTION 'Service items cannot be ordered through standard cart checkout';
    END IF;

    IF NOT v_is_admin_store THEN
      -- Store-scoped item
      SELECT sp.id, sp.price, sp.mrp, p.name, p.section_id INTO v_listing_id, v_unit_price, v_mrp, v_product_name, v_section_id
      FROM public.store_products sp JOIN public.products p ON p.id = sp.product_id
      WHERE sp.store_id = v_resolved_store_id AND sp.product_id = v_product_id AND sp.is_available = true AND p.is_active = true FOR UPDATE OF sp;

      IF NOT FOUND THEN
        SELECT name INTO v_product_name FROM public.products WHERE id = v_product_id;
        RAISE EXCEPTION 'Product "%" is not available in this store', COALESCE(v_product_name, v_product_id::text);
      END IF;
      IF EXISTS (SELECT FROM public.store_variant_inventory WHERE store_product_id=v_listing_id) THEN
        SELECT i.price, pv.label INTO v_unit_price, v_variant_label
        FROM public.store_variant_inventory i JOIN public.product_variants pv ON pv.id=i.variant_id
        WHERE i.store_product_id=v_listing_id AND i.variant_id=v_variant_id
          AND pv.product_id=v_product_id AND pv.is_active AND i.stock_quantity >= v_quantity
        FOR UPDATE OF i;
        IF NOT FOUND THEN RAISE EXCEPTION 'Select an available variant for %',v_product_name; END IF;
      ELSE
        v_variant_id := NULL;
      END IF;
    ELSE
      -- Owner-stock item (Admin Store)
      SELECT name INTO v_product_name FROM public.products WHERE id = v_product_id;

      -- Step 1: Explicit variant lookup
      IF v_variant_id IS NOT NULL THEN
        SELECT pv.price, pv.mrp, pv.label, p.name, p.section_id
        INTO v_unit_price, v_mrp, v_variant_label, v_product_name, v_section_id
        FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.id = v_variant_id AND pv.product_id = v_product_id AND pv.is_active = true AND p.is_active = true;
      END IF;

      -- Step 2: Fallback to default active variant
      IF v_unit_price IS NULL THEN
        SELECT pv.id, pv.price, pv.mrp, pv.label, p.name, p.section_id
        INTO v_variant_id, v_unit_price, v_mrp, v_variant_label, v_product_name, v_section_id
        FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.product_id = v_product_id AND pv.is_default = true AND pv.is_active = true AND p.is_active = true
        LIMIT 1;
      END IF;

      -- Step 3: Fallback to ANY active variant
      IF v_unit_price IS NULL THEN
        SELECT pv.id, pv.price, pv.mrp, pv.label, p.name, p.section_id
        INTO v_variant_id, v_unit_price, v_mrp, v_variant_label, v_product_name, v_section_id
        FROM public.product_variants pv JOIN public.products p ON p.id = pv.product_id
        WHERE pv.product_id = v_product_id AND pv.is_active = true AND p.is_active = true
        ORDER BY pv.sort_order, pv.created_at
        LIMIT 1;
      END IF;

      IF v_unit_price IS NULL THEN
        RAISE EXCEPTION 'Product "%" has no purchasable price', COALESCE(v_product_name, v_product_id::text);
      END IF;
    END IF;

    IF v_item ? 'quoted_unit_price' AND round((v_item->>'quoted_unit_price')::numeric,2) IS DISTINCT FROM v_unit_price THEN
      RAISE EXCEPTION 'The price changed. Refresh the cart before placing this order.';
    END IF;

    -- Enforce section purity for this order
    IF v_section_id IS NOT NULL AND v_section_id != p_section_id THEN
      RAISE EXCEPTION 'Product "%" belongs to section % and cannot be mixed into order for section %',
        COALESCE(v_product_name, v_product_id::text), v_section_id, p_section_id;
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

  -- The multi-section RPC consumes exact cart rows on COD or payment capture.
  IF current_setting('marketplace.reserve_checkout_stock', true) IS DISTINCT FROM 'on' THEN
    PERFORM market_private.consume_order_cart(v_order_id);
  END IF;
  RETURN v_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_products(p_section_ids uuid[] DEFAULT NULL::uuid[], p_category_id uuid DEFAULT NULL::uuid, p_include_children boolean DEFAULT true, p_store_id uuid DEFAULT NULL::uuid, p_search text DEFAULT NULL::text, p_sort text DEFAULT 'relevance'::text, p_page integer DEFAULT 1, p_limit integer DEFAULT 20, p_min_price numeric DEFAULT NULL::numeric, p_max_price numeric DEFAULT NULL::numeric, p_brand text DEFAULT NULL::text, p_in_stock_only boolean DEFAULT false, p_is_featured boolean DEFAULT NULL::boolean, p_include_services boolean DEFAULT false, p_include_vehicles boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_page INT := GREATEST(COALESCE(p_page, 1), 1);
  v_limit INT := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
  v_offset INT := (v_page - 1) * v_limit;
  v_category_ids UUID[];
  v_clean_search TEXT;
  v_total_count BIGINT := 0;
  v_items jsonb := '[]'::jsonb;
  v_is_store_ctx BOOLEAN := false;
BEGIN
  IF p_store_id IS NOT NULL AND p_store_id != public.get_admin_store_id() THEN
    v_is_store_ctx := true;
  END IF;

  -- Category resolution: if L2 provided and include_children=true, resolve to child L3s + L2 itself
  IF p_category_id IS NOT NULL THEN
    IF p_include_children THEN
      SELECT array_agg(id) INTO v_category_ids
      FROM public.categories
      WHERE id = p_category_id OR parent_id = p_category_id;
    ELSE
      v_category_ids := ARRAY[p_category_id];
    END IF;
  END IF;

  IF p_search IS NOT NULL AND trim(p_search) != '' THEN
    v_clean_search := trim(regexp_replace(p_search, '[,()''"&|:!*]', ' ', 'g'));
  ELSE
    v_clean_search := NULL;
  END IF;

  WITH base_eligible AS (
    SELECT
      p.id,
      p.name,
      p.slug,
      p.description,
      p.images,
      p.unit,
      p.brand,
      p.sku,
      p.discount_price,
      CASE WHEN v_is_store_ctx THEN sp.stock_quantity ELSE p.stock_quantity END AS stock_quantity,
      p.attributes,
      p.is_featured,
      p.category_id,
      p.section_id,
      p.created_at,
      CASE WHEN v_is_store_ctx THEN sp.variant_pricing ELSE p.has_variants END AS has_variants,
      sp.variants AS store_packs,
      c.name AS category_name,
      c.slug AS category_slug,
      c.item_type,
      s.name AS section_name,
      s.theme_color AS section_theme_color,
      CASE
        WHEN v_is_store_ctx THEN sp.price
        ELSE COALESCE(p.default_price, p.price)
      END AS eff_price,
      CASE
        WHEN v_is_store_ctx THEN sp.mrp
        ELSE COALESCE(
          (SELECT mrp FROM public.product_variants pv WHERE pv.product_id = p.id AND pv.is_default = true AND pv.is_active = true LIMIT 1),
          p.mrp
        )
      END AS eff_mrp,
      CASE
        WHEN v_is_store_ctx THEN sp.price
        ELSE COALESCE(p.min_price, p.default_price, p.price)
      END AS eff_min_price,
      COALESCE(pop.order_count, 0) AS popularity_score
    FROM public.products p
    JOIN public.categories c ON c.id = p.category_id
    JOIN public.sections s ON s.id = p.section_id
    LEFT JOIN public.section_groups sg ON sg.id = s.group_id
    LEFT JOIN public.categories parent ON parent.id = c.parent_id
    LEFT JOIN public.store_catalog sp ON (v_is_store_ctx AND sp.product_id = p.id AND sp.store_id = p_store_id)
    LEFT JOIN public.popular_products pop ON pop.product_id = p.id
    WHERE p.is_active = true
      AND c.is_active = true
      AND (c.parent_id IS NULL OR parent.is_active = true)
      AND s.is_active = true
      AND (s.group_id IS NULL OR sg.is_active = true)
      AND (p_section_ids IS NULL OR p.section_id = ANY(p_section_ids))
      AND (v_category_ids IS NULL OR p.category_id = ANY(v_category_ids))
      AND (NOT v_is_store_ctx OR (sp.is_available = true AND sp.price IS NOT NULL))
      -- Exclude service and vehicle inquiries unless explicitly requested
      AND (p_include_services OR c.item_type != 'service')
      AND (p_include_vehicles OR c.item_type != 'vehicle_inquiry')
      -- Price exists check for non-services
      AND (c.item_type = 'service' OR (
        CASE WHEN v_is_store_ctx THEN sp.price ELSE COALESCE(p.default_price, p.price) END IS NOT NULL
      ))
      -- Consistent Price Filtering
      AND (p_min_price IS NULL OR (
        CASE WHEN v_is_store_ctx THEN sp.price ELSE COALESCE(p.default_price, p.price) END >= p_min_price
      ))
      AND (p_max_price IS NULL OR (
        CASE WHEN v_is_store_ctx THEN sp.price ELSE COALESCE(p.default_price, p.price) END <= p_max_price
      ))
      -- In Stock Only Filter
      AND (NOT p_in_stock_only OR (
        CASE WHEN v_is_store_ctx THEN sp.stock_quantity > 0 ELSE p.stock_quantity > 0 END
      ))
      -- Brand Filter
      AND (p_brand IS NULL OR p.brand ILIKE p_brand)
      -- Featured Filter
      AND (p_is_featured IS NULL OR p.is_featured = p_is_featured)
      -- Search
      AND (
        v_clean_search IS NULL
        OR p.name ILIKE '%' || v_clean_search || '%'
        OR COALESCE(p.brand, '') ILIKE '%' || v_clean_search || '%'
        OR COALESCE(p.description, '') ILIKE '%' || v_clean_search || '%'
        OR c.name ILIKE '%' || v_clean_search || '%'
      )
  )
  SELECT COUNT(*) INTO v_total_count FROM base_eligible;

  WITH base_eligible AS (
    SELECT
      p.id,
      p.name,
      p.slug,
      p.description,
      p.images,
      p.unit,
      p.brand,
      p.sku,
      p.discount_price,
      CASE WHEN v_is_store_ctx THEN sp.stock_quantity ELSE p.stock_quantity END AS stock_quantity,
      p.attributes,
      p.is_featured,
      p.category_id,
      p.section_id,
      p.created_at,
      CASE WHEN v_is_store_ctx THEN sp.variant_pricing ELSE p.has_variants END AS has_variants,
      sp.variants AS store_packs,
      c.name AS category_name,
      c.slug AS category_slug,
      c.item_type,
      s.name AS section_name,
      s.theme_color AS section_theme_color,
      CASE
        WHEN v_is_store_ctx THEN sp.price
        ELSE COALESCE(p.default_price, p.price)
      END AS eff_price,
      CASE
        WHEN v_is_store_ctx THEN sp.mrp
        ELSE COALESCE(
          (SELECT mrp FROM public.product_variants pv WHERE pv.product_id = p.id AND pv.is_default = true AND pv.is_active = true LIMIT 1),
          p.mrp
        )
      END AS eff_mrp,
      CASE
        WHEN v_is_store_ctx THEN sp.price
        ELSE COALESCE(p.min_price, p.default_price, p.price)
      END AS eff_min_price,
      COALESCE(pop.order_count, 0) AS popularity_score
    FROM public.products p
    JOIN public.categories c ON c.id = p.category_id
    JOIN public.sections s ON s.id = p.section_id
    LEFT JOIN public.section_groups sg ON sg.id = s.group_id
    LEFT JOIN public.categories parent ON parent.id = c.parent_id
    LEFT JOIN public.store_catalog sp ON (v_is_store_ctx AND sp.product_id = p.id AND sp.store_id = p_store_id)
    LEFT JOIN public.popular_products pop ON pop.product_id = p.id
    WHERE p.is_active = true
      AND c.is_active = true
      AND (c.parent_id IS NULL OR parent.is_active = true)
      AND s.is_active = true
      AND (s.group_id IS NULL OR sg.is_active = true)
      AND (p_section_ids IS NULL OR p.section_id = ANY(p_section_ids))
      AND (v_category_ids IS NULL OR p.category_id = ANY(v_category_ids))
      AND (NOT v_is_store_ctx OR (sp.is_available = true AND sp.price IS NOT NULL))
      AND (p_include_services OR c.item_type != 'service')
      AND (p_include_vehicles OR c.item_type != 'vehicle_inquiry')
      AND (c.item_type = 'service' OR (
        CASE WHEN v_is_store_ctx THEN sp.price ELSE COALESCE(p.default_price, p.price) END IS NOT NULL
      ))
      AND (p_min_price IS NULL OR (
        CASE WHEN v_is_store_ctx THEN sp.price ELSE COALESCE(p.default_price, p.price) END >= p_min_price
      ))
      AND (p_max_price IS NULL OR (
        CASE WHEN v_is_store_ctx THEN sp.price ELSE COALESCE(p.default_price, p.price) END <= p_max_price
      ))
      AND (NOT p_in_stock_only OR (
        CASE WHEN v_is_store_ctx THEN sp.stock_quantity > 0 ELSE p.stock_quantity > 0 END
      ))
      AND (p_brand IS NULL OR p.brand ILIKE p_brand)
      AND (p_is_featured IS NULL OR p.is_featured = p_is_featured)
      AND (
        v_clean_search IS NULL
        OR p.name ILIKE '%' || v_clean_search || '%'
        OR COALESCE(p.brand, '') ILIKE '%' || v_clean_search || '%'
        OR COALESCE(p.description, '') ILIKE '%' || v_clean_search || '%'
        OR c.name ILIKE '%' || v_clean_search || '%'
      )
  ),
  paginated AS (
    SELECT * FROM base_eligible
    ORDER BY
      CASE WHEN p_sort = 'price_asc' THEN eff_price END ASC,
      CASE WHEN p_sort = 'price_desc' THEN eff_price END DESC,
      CASE WHEN p_sort = 'name_asc' THEN name END ASC,
      CASE WHEN p_sort = 'popular' THEN popularity_score END DESC,
      CASE WHEN p_sort = 'newest' THEN created_at END DESC,
      popularity_score DESC,
      created_at DESC
    LIMIT v_limit OFFSET v_offset
  )
  SELECT jsonb_agg(
    jsonb_build_object(
      'id', ep.id,
      'name', ep.name,
      'slug', ep.slug,
      'description', ep.description,
      'images', ep.images,
      'unit', ep.unit,
      'brand', ep.brand,
      'sku', ep.sku,
      'discount_price', ep.discount_price,
      'stock_quantity', ep.stock_quantity,
      'attributes', ep.attributes,
      'is_featured', ep.is_featured,
      'category_id', ep.category_id,
      'section_id', ep.section_id,
      'category_name', ep.category_name,
      'category_slug', ep.category_slug,
      'section_name', ep.section_name,
      'section_theme_color', ep.section_theme_color,
      'item_type', ep.item_type,
      'price', ep.eff_price,
      'mrp', ep.eff_mrp,
      'min_price', ep.eff_min_price,
      'has_variants', ep.has_variants,
      'created_at', ep.created_at,
      'store_id', CASE WHEN v_is_store_ctx THEN p_store_id ELSE NULL END,
      'variant_pricing', v_is_store_ctx AND ep.has_variants,
      'variants', CASE WHEN v_is_store_ctx THEN ep.store_packs ELSE COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', pv.id,
            'label', pv.label,
            'price', pv.price,
            'mrp', pv.mrp,
            'sku', pv.sku,
            'is_default', pv.is_default
          ) ORDER BY pv.sort_order, pv.created_at
        )
        FROM public.product_variants pv
        WHERE pv.product_id = ep.id AND pv.is_active = true
      ), '[]'::jsonb) END
    )
  ) INTO v_items
  FROM paginated ep;

  RETURN jsonb_build_object(
    'items', COALESCE(v_items, '[]'::jsonb),
    'total_count', v_total_count,
    'page', v_page,
    'limit', v_limit,
    'total_pages', CEIL(v_total_count::numeric / v_limit),
    'has_more', ((v_page * v_limit) < v_total_count)
  );
END;
$function$;


NOTIFY pgrst, 'reload schema';
COMMIT;
