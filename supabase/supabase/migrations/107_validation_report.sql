-- 107_validation_report.sql
-- Validation function to verify complete catalog integrity:
-- 1. 0 orphan products
-- 2. 0 products on non-leaf categories
-- 3. 0 product/category section mismatches
-- 4. 0 category depth > 2 violations
-- 5. 0 category/parent section mismatches
-- 6. Total counts per level and leaf coverage verification.

CREATE OR REPLACE FUNCTION public.get_catalog_health_report()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_orphan_prods BIGINT;
  v_prods_on_l2 BIGINT;
  v_section_mismatches BIGINT;
  v_depth_violations BIGINT;
  v_cat_section_mismatches BIGINT;
  v_underpopulated_l3 BIGINT;
  v_total_products BIGINT;
  v_total_variants BIGINT;
  v_total_l2 BIGINT;
  v_total_l3 BIGINT;
  v_total_sections BIGINT;
  v_total_groups BIGINT;
BEGIN
  -- 1. Orphan products (no category or non-existent category)
  SELECT COUNT(*) INTO v_orphan_prods
  FROM public.products p
  LEFT JOIN public.categories c ON c.id = p.category_id
  WHERE p.category_id IS NULL OR c.id IS NULL;

  -- 2. Products assigned to L2 (non-leaf categories)
  SELECT COUNT(*) INTO v_prods_on_l2
  FROM public.products p
  JOIN public.categories c ON c.id = p.category_id
  WHERE c.parent_id IS NULL;

  -- 3. Product / Category section mismatch
  SELECT COUNT(*) INTO v_section_mismatches
  FROM public.products p
  JOIN public.categories c ON c.id = p.category_id
  WHERE p.section_id <> c.section_id;

  -- 4. Category depth > 2 violations (parent has a parent)
  SELECT COUNT(*) INTO v_depth_violations
  FROM public.categories c
  JOIN public.categories p ON p.id = c.parent_id
  WHERE p.parent_id IS NOT NULL;

  -- 5. Child category section != parent category section
  SELECT COUNT(*) INTO v_cat_section_mismatches
  FROM public.categories c
  JOIN public.categories p ON p.id = c.parent_id
  WHERE c.section_id <> p.section_id;

  -- 6. L3 categories with fewer than 5 products (excluding services)
  SELECT COUNT(*) INTO v_underpopulated_l3
  FROM (
    SELECT c.id, COUNT(p.id) AS prod_count
    FROM public.categories c
    LEFT JOIN public.products p ON p.category_id = c.id AND p.is_active = true
    WHERE c.parent_id IS NOT NULL AND c.is_active = true AND c.item_type != 'service'
    GROUP BY c.id
    HAVING COUNT(p.id) < 5
  ) sub;

  -- Totals
  SELECT COUNT(*) INTO v_total_products FROM public.products WHERE is_active = true;
  SELECT COUNT(*) INTO v_total_variants FROM public.product_variants WHERE is_active = true;
  SELECT COUNT(*) INTO v_total_l2 FROM public.categories WHERE parent_id IS NULL AND is_active = true;
  SELECT COUNT(*) INTO v_total_l3 FROM public.categories WHERE parent_id IS NOT NULL AND is_active = true;
  SELECT COUNT(*) INTO v_total_sections FROM public.sections WHERE is_active = true;
  SELECT COUNT(*) INTO v_total_groups FROM public.section_groups WHERE is_active = true;

  RETURN jsonb_build_object(
    'healthy', (
      v_orphan_prods = 0 AND
      v_prods_on_l2 = 0 AND
      v_section_mismatches = 0 AND
      v_depth_violations = 0 AND
      v_cat_section_mismatches = 0 AND
      v_underpopulated_l3 = 0
    ),
    'violations', jsonb_build_object(
      'orphan_products', v_orphan_prods,
      'products_on_l2_non_leaf', v_prods_on_l2,
      'product_section_mismatches', v_section_mismatches,
      'category_depth_violations', v_depth_violations,
      'category_section_mismatches', v_cat_section_mismatches,
      'underpopulated_l3_count', v_underpopulated_l3
    ),
    'counts', jsonb_build_object(
      'active_products', v_total_products,
      'active_variants', v_total_variants,
      'l2_categories', v_total_l2,
      'l3_subcategories', v_total_l3,
      'active_sections', v_total_sections,
      'active_section_groups', v_total_groups
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_catalog_health_report TO anon, authenticated;

-- Output direct diagnostics to stdout when run via psql/supabase
DO $$
DECLARE
  v_rep jsonb := public.get_catalog_health_report();
BEGIN
  RAISE NOTICE '=== CATALOG INTEGRITY REPORT ===';
  RAISE NOTICE '%', jsonb_pretty(v_rep);
END;
$$;
