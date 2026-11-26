-- Restore the five function definitions audited on the live project.
-- Their prerequisite schema and migration history precede this file.

-- change_service_appointment(p_request_id uuid, p_action text, p_scheduled_at timestamp with time zone)
CREATE OR REPLACE FUNCTION public.change_service_appointment(p_request_id uuid, p_action text, p_scheduled_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

-- get_catalog_tree(p_include_inactive boolean)
CREATE OR REPLACE FUNCTION public.get_catalog_tree(p_include_inactive boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  WITH active_product_counts AS (
    SELECT
      p.category_id,
      COUNT(DISTINCT p.id) AS prod_count
    FROM public.products p
    JOIN public.categories c ON c.id = p.category_id
    WHERE p.is_active = true
      AND (c.item_type = 'service' OR p.default_price IS NOT NULL OR p.price IS NOT NULL)
    GROUP BY p.category_id
  ),
  subcategories_agg AS (
    SELECT
      c_sub.parent_id,
      jsonb_agg(
        jsonb_build_object(
          'id', c_sub.id,
          'name', c_sub.name,
          'slug', c_sub.slug,
          'description', c_sub.description,
          'icon', c_sub.icon,
          'level', c_sub.level,
          'status', c_sub.status,
          'section_id', c_sub.section_id,
          'parent_id', c_sub.parent_id,
          'item_type', c_sub.item_type,
          'sort_order', c_sub.sort_order,
          'is_active', c_sub.is_active,
          'image_url', c_sub.image_url,
          'product_count', COALESCE(apc.prod_count, 0)
        ) ORDER BY c_sub.sort_order, c_sub.name
      ) AS subcategories,
      COALESCE(SUM(COALESCE(apc.prod_count, 0)), 0) AS sub_product_count
    FROM public.categories c_sub
    LEFT JOIN active_product_counts apc ON apc.category_id = c_sub.id
    WHERE c_sub.parent_id IS NOT NULL
      AND (p_include_inactive OR c_sub.is_active = true)
    GROUP BY c_sub.parent_id
  ),
  categories_agg AS (
    SELECT
      c_top.section_id,
      jsonb_agg(
        jsonb_build_object(
          'id', c_top.id,
          'name', c_top.name,
          'slug', c_top.slug,
          'description', c_top.description,
          'icon', c_top.icon,
          'level', c_top.level,
          'status', c_top.status,
          'section_id', c_top.section_id,
          'parent_id', c_top.parent_id,
          'item_type', c_top.item_type,
          'sort_order', c_top.sort_order,
          'is_active', c_top.is_active,
          'image_url', c_top.image_url,
          'product_count', COALESCE(apc.prod_count, 0) + COALESCE(sub.sub_product_count, 0),
          'direct_product_count', COALESCE(apc.prod_count, 0),
          'subcategories', COALESCE(sub.subcategories, '[]'::jsonb)
        ) ORDER BY c_top.sort_order, c_top.name
      ) AS categories
    FROM public.categories c_top
    LEFT JOIN active_product_counts apc ON apc.category_id = c_top.id
    LEFT JOIN subcategories_agg sub ON sub.parent_id = c_top.id
    WHERE c_top.parent_id IS NULL
      AND (p_include_inactive OR c_top.is_active = true)
    GROUP BY c_top.section_id
  ),
  sections_agg AS (
    SELECT
      s.group_id,
      jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'group_id', s.group_id,
          'name', s.name,
          'theme_color', s.theme_color,
          'icon', s.icon,
          'sort_order', s.sort_order,
          'is_active', s.is_active,
          'categories', COALESCE(cat.categories, '[]'::jsonb)
        ) ORDER BY s.sort_order, s.name
      ) AS sections
    FROM public.sections s
    LEFT JOIN categories_agg cat ON cat.section_id = s.id
    WHERE (p_include_inactive OR s.is_active = true)
    GROUP BY s.group_id
  )
  SELECT
    jsonb_agg(
      jsonb_build_object(
        'id', g.id,
        'name', g.name,
        'slug', g.slug,
        'icon', g.icon,
        'image_url', g.image_url,
        'sort_order', g.sort_order,
        'is_active', g.is_active,
        'sections', COALESCE(sec.sections, '[]'::jsonb)
      ) ORDER BY g.sort_order, g.name
    ) INTO v_result
    FROM public.section_groups g
    LEFT JOIN sections_agg sec ON sec.group_id = g.id
    WHERE (p_include_inactive OR g.is_active = true);

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$function$;

-- get_delivery_code(p_order_id uuid)
CREATE OR REPLACE FUNCTION public.get_delivery_code(p_order_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT dc.code
  FROM public.orders o
  JOIN public.delivery_assignments da ON da.order_id = o.id
  JOIN market_private.delivery_codes dc ON dc.assignment_id = da.id
  WHERE o.id = p_order_id AND o.customer_id = (SELECT auth.uid())
    AND da.status IN ('picked_up', 'in_transit')
  ORDER BY da.created_at DESC LIMIT 1;
$function$;

-- list_products(p_section_ids uuid[], p_category_id uuid, p_include_children boolean, p_store_id uuid, p_search text, p_sort text, p_page integer, p_limit integer, p_min_price numeric, p_max_price numeric, p_brand text, p_in_stock_only boolean, p_is_featured boolean, p_include_services boolean, p_include_vehicles boolean)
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
      p.stock_quantity,
      p.attributes,
      p.is_featured,
      p.category_id,
      p.section_id,
      p.created_at,
      p.has_variants,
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
    LEFT JOIN public.store_products sp ON (v_is_store_ctx AND sp.product_id = p.id AND sp.store_id = p_store_id)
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
      p.stock_quantity,
      p.attributes,
      p.is_featured,
      p.category_id,
      p.section_id,
      p.created_at,
      p.has_variants,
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
    LEFT JOIN public.store_products sp ON (v_is_store_ctx AND sp.product_id = p.id AND sp.store_id = p_store_id)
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
      'variants', COALESCE((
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
      ), '[]'::jsonb)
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

-- place_market_checkout(p_request_id text, p_sections jsonb, p_store_id uuid, p_payment_method text, p_delivery_address text, p_delivery_lat double precision, p_delivery_lng double precision)
CREATE OR REPLACE FUNCTION public.place_market_checkout(p_request_id text, p_sections jsonb, p_store_id uuid, p_payment_method text, p_delivery_address text, p_delivery_lat double precision, p_delivery_lng double precision)
 RETURNS TABLE(order_id uuid, status order_status, amount numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  customer uuid := auth.uid();
  section jsonb;
  new_order_id uuid;
  stock_setting text := COALESCE(current_setting('marketplace.reserve_checkout_stock', true), 'off');
  checkout_parameters jsonb := jsonb_build_array(p_sections, p_store_id, p_payment_method,
    p_delivery_address, p_delivery_lat, p_delivery_lng);
  checkout market_private.checkouts%ROWTYPE;
BEGIN
  IF customer IS NULL THEN RAISE EXCEPTION 'Sign in before placing an order'; END IF;
  IF p_request_id IS NULL OR length(p_request_id) NOT BETWEEN 16 AND 80
    OR p_sections IS NULL OR jsonb_typeof(p_sections) <> 'array'
    OR jsonb_array_length(p_sections) NOT BETWEEN 1 AND 10
    OR (p_payment_method = 'razorpay' AND jsonb_array_length(p_sections) <> 1) THEN
    RAISE EXCEPTION 'Invalid checkout';
  END IF;
  IF p_payment_method = 'razorpay' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(customer::text || checkout_parameters::text, 0));
  END IF;
  INSERT INTO market_private.checkouts (customer_id, request_id, parameters)
  VALUES (customer, p_request_id, checkout_parameters) ON CONFLICT DO NOTHING;

  SELECT c.* INTO checkout FROM market_private.checkouts c
  WHERE c.customer_id = customer AND c.request_id = p_request_id FOR UPDATE;
  IF checkout.parameters <> checkout_parameters THEN RAISE EXCEPTION 'Checkout contents changed'; END IF;

  IF cardinality(checkout.order_ids) = 0 AND p_payment_method = 'razorpay' THEN
    -- Record the same pending order for every session that resumes it.
    SELECT c.order_ids INTO checkout.order_ids
    FROM market_private.checkouts c JOIN public.orders o ON o.id = c.order_ids[1]
    WHERE c.customer_id = customer AND c.parameters = checkout_parameters AND o.status = 'pending'
    ORDER BY c.created_at DESC LIMIT 1;
    checkout.order_ids := COALESCE(checkout.order_ids, '{}');
  END IF;

  IF cardinality(checkout.order_ids) = 0 THEN
    PERFORM set_config('marketplace.reserve_checkout_stock', 'on', true);
    FOR section IN SELECT value FROM jsonb_array_elements(p_sections) ORDER BY value->>'section_id' LOOP
      new_order_id := public.place_order(
        (section->>'section_id')::uuid, p_store_id, section->'items', p_payment_method,
        p_delivery_address, p_delivery_lat, p_delivery_lng
      );
      checkout.order_ids := array_append(checkout.order_ids, new_order_id);
      IF p_payment_method = 'cod' THEN
        PERFORM market_private.consume_order_cart(new_order_id);
      END IF;
    END LOOP;
    PERFORM set_config('marketplace.reserve_checkout_stock', stock_setting, true);
  END IF;
  UPDATE market_private.checkouts c SET order_ids = checkout.order_ids
  WHERE c.customer_id = customer AND c.request_id = p_request_id AND c.order_ids <> checkout.order_ids;
  RETURN QUERY SELECT o.id, o.status, o.total + o.delivery_charge + o.platform_fee
  FROM unnest(checkout.order_ids) WITH ORDINALITY AS ordered(id, position)
  JOIN public.orders o ON o.id = ordered.id ORDER BY ordered.position;
END;
$function$;
