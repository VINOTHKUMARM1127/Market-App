-- 105_list_products_enhancements.sql
-- 1. Enhance list_products RPC with brand, stock, featured, service exclusion, popular sort, and price consistency.
-- 2. Update get_catalog_tree to return slug, description, icon, level, and status.
-- Fully idempotent.

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Enhanced list_products RPC
-- -----------------------------------------------------------------------------
-- Drop older overloads so function name is unique
DROP FUNCTION IF EXISTS public.list_products(UUID[], UUID, BOOLEAN, UUID, TEXT, TEXT, INT, INT, NUMERIC, NUMERIC);
DROP FUNCTION IF EXISTS public.list_products(UUID[], UUID, BOOLEAN, UUID, TEXT, TEXT, INT, INT, NUMERIC, NUMERIC, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN);

CREATE OR REPLACE FUNCTION public.list_products(
  p_section_ids UUID[] DEFAULT NULL,
  p_category_id UUID DEFAULT NULL,
  p_include_children BOOLEAN DEFAULT true,
  p_store_id UUID DEFAULT NULL,
  p_search TEXT DEFAULT NULL,
  p_sort TEXT DEFAULT 'relevance',
  p_page INT DEFAULT 1,
  p_limit INT DEFAULT 20,
  p_min_price NUMERIC DEFAULT NULL,
  p_max_price NUMERIC DEFAULT NULL,
  p_brand TEXT DEFAULT NULL,
  p_in_stock_only BOOLEAN DEFAULT false,
  p_is_featured BOOLEAN DEFAULT NULL,
  p_include_services BOOLEAN DEFAULT false,
  p_include_vehicles BOOLEAN DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

GRANT EXECUTE ON FUNCTION public.list_products(UUID[], UUID, BOOLEAN, UUID, TEXT, TEXT, INT, INT, NUMERIC, NUMERIC, TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN) TO anon, authenticated;


-- -----------------------------------------------------------------------------
-- 2. Enhanced get_catalog_tree RPC
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_catalog_tree(p_include_inactive BOOLEAN DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

GRANT EXECUTE ON FUNCTION public.get_catalog_tree TO anon, authenticated;

COMMIT;
