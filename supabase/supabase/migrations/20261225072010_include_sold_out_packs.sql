-- Preserve both count and page filters. Never expose a seller-disabled listing.
-- Empty configured packs remain visible with stock 0, no price and no selectable options.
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
      AND (NOT v_is_store_ctx OR (sp.is_available AND sp.price IS NOT NULL) OR
        (sp.variant_pricing AND sp.stock_quantity = 0 AND EXISTS (
          SELECT 1 FROM public.store_products listing WHERE listing.id = sp.id AND listing.is_available
        )))
      -- Exclude service and vehicle inquiries unless explicitly requested
      AND (p_include_services OR c.item_type != 'service')
      AND (p_include_vehicles OR c.item_type != 'vehicle_inquiry')
      -- Price exists check for non-services
      AND (c.item_type = 'service' OR (v_is_store_ctx AND sp.variant_pricing AND sp.stock_quantity = 0) OR (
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
        CASE WHEN v_is_store_ctx THEN (sp.stock_quantity IS NULL OR sp.stock_quantity > 0) ELSE p.stock_quantity > 0 END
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
      AND (NOT v_is_store_ctx OR (sp.is_available AND sp.price IS NOT NULL) OR
        (sp.variant_pricing AND sp.stock_quantity = 0 AND EXISTS (
          SELECT 1 FROM public.store_products listing WHERE listing.id = sp.id AND listing.is_available
        )))
      AND (p_include_services OR c.item_type != 'service')
      AND (p_include_vehicles OR c.item_type != 'vehicle_inquiry')
      AND (c.item_type = 'service' OR (v_is_store_ctx AND sp.variant_pricing AND sp.stock_quantity = 0) OR (
        CASE WHEN v_is_store_ctx THEN sp.price ELSE COALESCE(p.default_price, p.price) END IS NOT NULL
      ))
      AND (p_min_price IS NULL OR (
        CASE WHEN v_is_store_ctx THEN sp.price ELSE COALESCE(p.default_price, p.price) END >= p_min_price
      ))
      AND (p_max_price IS NULL OR (
        CASE WHEN v_is_store_ctx THEN sp.price ELSE COALESCE(p.default_price, p.price) END <= p_max_price
      ))
      AND (NOT p_in_stock_only OR (
        CASE WHEN v_is_store_ctx THEN (sp.stock_quantity IS NULL OR sp.stock_quantity > 0) ELSE p.stock_quantity > 0 END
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
