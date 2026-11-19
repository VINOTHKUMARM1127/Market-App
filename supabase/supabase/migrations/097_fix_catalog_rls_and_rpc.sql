-- =================================================================================
-- 097_fix_catalog_rls_and_rpc.sql
-- Fix infinite recursion in categories RLS using SECURITY DEFINER helper function,
-- and fix list_products column alias ordering.
-- =================================================================================

BEGIN;

-- 1. Helper function to check if category hierarchy is active without triggering RLS recursion
CREATE OR REPLACE FUNCTION public.is_category_hierarchy_active(p_category_id UUID)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_curr_id UUID := p_category_id;
  v_parent_id UUID;
  v_is_active BOOLEAN;
  v_section_id UUID;
  v_sec_active BOOLEAN;
  v_group_id UUID;
  v_grp_active BOOLEAN;
BEGIN
  IF p_category_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT parent_id, is_active, section_id INTO v_parent_id, v_is_active, v_section_id
  FROM public.categories WHERE id = v_curr_id;

  IF NOT FOUND OR v_is_active IS NOT TRUE THEN
    RETURN false;
  END IF;

  IF v_parent_id IS NOT NULL THEN
    SELECT is_active INTO v_is_active
    FROM public.categories WHERE id = v_parent_id;
    IF NOT FOUND OR v_is_active IS NOT TRUE THEN
      RETURN false;
    END IF;
  END IF;

  SELECT is_active, group_id INTO v_sec_active, v_group_id
  FROM public.sections WHERE id = v_section_id;

  IF NOT FOUND OR v_sec_active IS NOT TRUE THEN
    RETURN false;
  END IF;

  IF v_group_id IS NOT NULL THEN
    SELECT is_active INTO v_grp_active
    FROM public.section_groups WHERE id = v_group_id;
    IF NOT FOUND OR v_grp_active IS NOT TRUE THEN
      RETURN false;
    END IF;
  END IF;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_category_hierarchy_active TO anon, authenticated;

-- 2. Update categories and products RLS policies to use the recursion-safe helper
DROP POLICY IF EXISTS "public_read_categories" ON public.categories;
CREATE POLICY "public_read_categories" ON public.categories
  FOR SELECT USING (
    public.is_super_admin()
    OR public.is_category_hierarchy_active(id)
  );

DROP POLICY IF EXISTS "public_read_products" ON public.products;
CREATE POLICY "public_read_products" ON public.products
  FOR SELECT USING (
    public.is_super_admin()
    OR (
      is_active = true
      AND public.is_category_hierarchy_active(category_id)
    )
  );

-- 3. Fix list_products RPC: use nested CTE so eff_price is a selectable column in ORDER BY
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
  p_max_price NUMERIC DEFAULT NULL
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
      p.description,
      p.images,
      p.unit,
      p.category_id,
      p.section_id,
      p.created_at,
      p.has_variants,
      c.name AS category_name,
      c.item_type,
      s.name AS section_name,
      s.theme_color AS section_theme_color,
      CASE
        WHEN v_is_store_ctx THEN sp.price
        ELSE p.default_price
      END AS eff_price,
      CASE
        WHEN v_is_store_ctx THEN sp.mrp
        ELSE (SELECT mrp FROM public.product_variants pv WHERE pv.product_id = p.id AND pv.is_default = true AND pv.is_active = true LIMIT 1)
      END AS eff_mrp,
      CASE
        WHEN v_is_store_ctx THEN sp.price
        ELSE p.min_price
      END AS eff_min_price
    FROM public.products p
    JOIN public.categories c ON c.id = p.category_id
    JOIN public.sections s ON s.id = p.section_id
    LEFT JOIN public.section_groups sg ON sg.id = s.group_id
    LEFT JOIN public.categories parent ON parent.id = c.parent_id
    LEFT JOIN public.store_products sp ON (v_is_store_ctx AND sp.product_id = p.id AND sp.store_id = p_store_id)
    WHERE p.is_active = true
      AND c.is_active = true
      AND (c.parent_id IS NULL OR parent.is_active = true)
      AND s.is_active = true
      AND (s.group_id IS NULL OR sg.is_active = true)
      AND (p_section_ids IS NULL OR p.section_id = ANY(p_section_ids))
      AND (v_category_ids IS NULL OR p.category_id = ANY(v_category_ids))
      AND (NOT v_is_store_ctx OR (sp.is_available = true AND sp.price IS NOT NULL))
      AND (c.item_type = 'service' OR (
        CASE WHEN v_is_store_ctx THEN sp.price ELSE p.default_price END IS NOT NULL
      ))
      AND (p_min_price IS NULL OR (CASE WHEN v_is_store_ctx THEN sp.price ELSE p.min_price END >= p_min_price))
      AND (p_max_price IS NULL OR (CASE WHEN v_is_store_ctx THEN sp.price ELSE p.default_price END <= p_max_price))
      AND (
        v_clean_search IS NULL
        OR p.name ILIKE '%' || v_clean_search || '%'
        OR COALESCE(p.description, '') ILIKE '%' || v_clean_search || '%'
        OR c.name ILIKE '%' || v_clean_search || '%'
      )
  )
  SELECT COUNT(*) INTO v_total_count FROM base_eligible;

  WITH base_eligible AS (
    SELECT
      p.id,
      p.name,
      p.description,
      p.images,
      p.unit,
      p.category_id,
      p.section_id,
      p.created_at,
      p.has_variants,
      c.name AS category_name,
      c.item_type,
      s.name AS section_name,
      s.theme_color AS section_theme_color,
      CASE
        WHEN v_is_store_ctx THEN sp.price
        ELSE p.default_price
      END AS eff_price,
      CASE
        WHEN v_is_store_ctx THEN sp.mrp
        ELSE (SELECT mrp FROM public.product_variants pv WHERE pv.product_id = p.id AND pv.is_default = true AND pv.is_active = true LIMIT 1)
      END AS eff_mrp,
      CASE
        WHEN v_is_store_ctx THEN sp.price
        ELSE p.min_price
      END AS eff_min_price
    FROM public.products p
    JOIN public.categories c ON c.id = p.category_id
    JOIN public.sections s ON s.id = p.section_id
    LEFT JOIN public.section_groups sg ON sg.id = s.group_id
    LEFT JOIN public.categories parent ON parent.id = c.parent_id
    LEFT JOIN public.store_products sp ON (v_is_store_ctx AND sp.product_id = p.id AND sp.store_id = p_store_id)
    WHERE p.is_active = true
      AND c.is_active = true
      AND (c.parent_id IS NULL OR parent.is_active = true)
      AND s.is_active = true
      AND (s.group_id IS NULL OR sg.is_active = true)
      AND (p_section_ids IS NULL OR p.section_id = ANY(p_section_ids))
      AND (v_category_ids IS NULL OR p.category_id = ANY(v_category_ids))
      AND (NOT v_is_store_ctx OR (sp.is_available = true AND sp.price IS NOT NULL))
      AND (c.item_type = 'service' OR (
        CASE WHEN v_is_store_ctx THEN sp.price ELSE p.default_price END IS NOT NULL
      ))
      AND (p_min_price IS NULL OR (CASE WHEN v_is_store_ctx THEN sp.price ELSE p.min_price END >= p_min_price))
      AND (p_max_price IS NULL OR (CASE WHEN v_is_store_ctx THEN sp.price ELSE p.default_price END <= p_max_price))
      AND (
        v_clean_search IS NULL
        OR p.name ILIKE '%' || v_clean_search || '%'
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
      CASE WHEN p_sort = 'newest' THEN created_at END DESC,
      created_at DESC
    LIMIT v_limit OFFSET v_offset
  )
  SELECT jsonb_agg(
    jsonb_build_object(
      'id', ep.id,
      'name', ep.name,
      'description', ep.description,
      'images', ep.images,
      'unit', ep.unit,
      'category_id', ep.category_id,
      'section_id', ep.section_id,
      'category_name', ep.category_name,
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
    'total_pages', CEIL(v_total_count::numeric / v_limit)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.list_products TO anon, authenticated;

COMMIT;
