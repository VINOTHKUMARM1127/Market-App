-- =================================================================================
-- 096_catalog_groups_and_rpcs.sql
-- Catalog Restructure: section_groups, 9 business categories, item_type,
-- variant price sync triggers, catalog tree RPC, list_products RPC, search RPC,
-- admin_create_product RPC, and hardened RLS for inactive hierarchies.
-- =================================================================================

BEGIN;

-- ---------------------------------------------------------------------------------
-- 1. Catalog Item Type Enum
-- ---------------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.catalog_item_type AS ENUM (
    'physical',
    'weighted',
    'menu',
    'service',
    'vehicle_inquiry'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- ---------------------------------------------------------------------------------
-- 2. Table: section_groups (4 Customer-Facing Groups)
-- ---------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.section_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  icon TEXT,
  image_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_section_groups_updated_at ON public.section_groups;
CREATE TRIGGER set_section_groups_updated_at
  BEFORE UPDATE ON public.section_groups
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.section_groups ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------------
-- 3. Alter Table: sections (Add group_id FK)
-- ---------------------------------------------------------------------------------
ALTER TABLE public.sections
  ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES public.section_groups(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_sections_group ON public.sections(group_id);

-- ---------------------------------------------------------------------------------
-- 4. Alter Table: categories (Add item_type and inheritance triggers)
-- ---------------------------------------------------------------------------------
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS item_type public.catalog_item_type NOT NULL DEFAULT 'physical';

CREATE OR REPLACE FUNCTION public.sync_category_item_type()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.parent_id IS NOT NULL THEN
    SELECT item_type INTO NEW.item_type
    FROM public.categories
    WHERE id = NEW.parent_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_category_item_type ON public.categories;
CREATE TRIGGER trg_sync_category_item_type
  BEFORE INSERT OR UPDATE OF parent_id, item_type ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_category_item_type();

CREATE OR REPLACE FUNCTION public.cascade_category_item_type_to_children()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.item_type IS DISTINCT FROM NEW.item_type THEN
    UPDATE public.categories
    SET item_type = NEW.item_type
    WHERE parent_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cascade_category_item_type ON public.categories;
CREATE TRIGGER trg_cascade_category_item_type
  AFTER UPDATE OF item_type ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.cascade_category_item_type_to_children();

-- ---------------------------------------------------------------------------------
-- 5. Alter Table: products (Add min_price, default_price, has_variants and triggers)
-- ---------------------------------------------------------------------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS min_price NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS default_price NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS has_variants BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_products_min_price ON public.products(min_price);
CREATE INDEX IF NOT EXISTS idx_products_default_price ON public.products(default_price);

CREATE OR REPLACE FUNCTION public.sync_product_prices()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_product_id UUID;
  v_min_price NUMERIC(10,2);
  v_default_price NUMERIC(10,2);
  v_variant_count INT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_product_id := OLD.product_id;
  ELSE
    v_product_id := NEW.product_id;
  END IF;

  SELECT
    MIN(price) FILTER (WHERE is_active = true),
    COALESCE(
      MAX(price) FILTER (WHERE is_default = true AND is_active = true),
      MIN(price) FILTER (WHERE is_active = true)
    ),
    COUNT(*) FILTER (WHERE is_active = true)
  INTO v_min_price, v_default_price, v_variant_count
  FROM public.product_variants
  WHERE product_id = v_product_id;

  UPDATE public.products
  SET
    min_price = v_min_price,
    default_price = v_default_price,
    has_variants = (COALESCE(v_variant_count, 0) > 1)
  WHERE id = v_product_id;

  IF TG_OP = 'UPDATE' AND OLD.product_id != NEW.product_id THEN
    SELECT
      MIN(price) FILTER (WHERE is_active = true),
      COALESCE(
        MAX(price) FILTER (WHERE is_default = true AND is_active = true),
        MIN(price) FILTER (WHERE is_active = true)
      ),
      COUNT(*) FILTER (WHERE is_active = true)
    INTO v_min_price, v_default_price, v_variant_count
    FROM public.product_variants
    WHERE product_id = OLD.product_id;

    UPDATE public.products
    SET
      min_price = v_min_price,
      default_price = v_default_price,
      has_variants = (COALESCE(v_variant_count, 0) > 1)
    WHERE id = OLD.product_id;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_product_prices ON public.product_variants;
CREATE TRIGGER trg_sync_product_prices
  AFTER INSERT OR UPDATE OR DELETE ON public.product_variants
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_product_prices();

-- ---------------------------------------------------------------------------------
-- 6. Seed the 4 Customer Groups
-- ---------------------------------------------------------------------------------
INSERT INTO public.section_groups (id, name, slug, icon, sort_order, is_active)
VALUES
  ('a1111111-1111-4111-a111-111111111111', 'Groceries & Food', 'groceries-food', 'shopping-basket', 1, true),
  ('a2222222-2222-4222-a222-222222222222', 'Fashion & Lifestyle', 'fashion-lifestyle', 'shirt', 2, true),
  ('a3333333-3333-4333-a333-333333333333', 'Electronics & Home', 'electronics-home', 'tv', 3, true),
  ('a4444444-4444-4444-a444-444444444444', 'Services', 'services', 'wrench', 4, true)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  slug = EXCLUDED.slug,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = EXCLUDED.is_active;

-- ---------------------------------------------------------------------------------
-- 7. Map Existing 4 Sections & Seed 5 New Business Categories (9 Total)
-- ---------------------------------------------------------------------------------
-- Map existing 0a9ef323-e1c6-4bf5-acd1-6ae35bbf2c58 (Groceries) -> Grocery & Essentials
UPDATE public.sections
SET
  name = 'Grocery & Essentials',
  group_id = 'a1111111-1111-4111-a111-111111111111',
  sort_order = 1,
  icon = COALESCE(icon, 'shopping-basket'),
  theme_color = COALESCE(theme_color, '#1c823e')
WHERE id = '0a9ef323-e1c6-4bf5-acd1-6ae35bbf2c58';

-- Map existing f7f5ed83-d0e9-4859-a063-18a428779cfd (Meat) -> Meat
UPDATE public.sections
SET
  name = 'Meat',
  group_id = 'a1111111-1111-4111-a111-111111111111',
  sort_order = 2,
  icon = COALESCE(icon, 'beef'),
  theme_color = COALESCE(theme_color, '#f24840')
WHERE id = 'f7f5ed83-d0e9-4859-a063-18a428779cfd';

-- Map existing afd30611-3e1f-44dd-9250-cd0bf025c910 (Clothing) -> Fashion & Lifestyle
UPDATE public.sections
SET
  name = 'Fashion & Lifestyle',
  group_id = 'a2222222-2222-4222-a222-222222222222',
  sort_order = 1,
  icon = COALESCE(icon, 'shirt'),
  theme_color = COALESCE(theme_color, '#8b5cf6')
WHERE id = 'afd30611-3e1f-44dd-9250-cd0bf025c910';

-- Map existing c0ac15a0-4939-4972-8438-0fa7fe7c92d0 (Services) -> Services
UPDATE public.sections
SET
  name = 'Services',
  group_id = 'a4444444-4444-4444-a444-444444444444',
  sort_order = 1,
  icon = COALESCE(icon, 'wrench'),
  theme_color = COALESCE(theme_color, '#3b82f6')
WHERE id = 'c0ac15a0-4939-4972-8438-0fa7fe7c92d0';

-- Seed 5 New Sections
INSERT INTO public.sections (id, group_id, name, theme_color, icon, sort_order, is_active)
VALUES
  ('b1111111-1111-4111-b111-111111111111', 'a1111111-1111-4111-a111-111111111111', 'Food & Dining', '#ea580c', 'utensils', 3, true),
  ('b2222222-2222-4222-b222-222222222222', 'a2222222-2222-4222-a222-222222222222', 'Baby & Kids', '#ec4899', 'baby', 2, true),
  ('b3333333-3333-4333-b333-333333333333', 'a3333333-3333-4333-a333-333333333333', 'Electronics & Appliances', '#0284c7', 'tv', 1, true),
  ('b4444444-4444-4444-b444-444444444444', 'a3333333-3333-4333-a333-333333333333', 'Home & Living', '#059669', 'home', 2, true),
  ('b5555555-5555-4555-b555-555555555555', 'a4444444-4444-4444-a444-444444444444', 'Automotive', '#dc2626', 'car', 2, true)
ON CONFLICT (id) DO UPDATE SET
  group_id = EXCLUDED.group_id,
  name = EXCLUDED.name,
  theme_color = EXCLUDED.theme_color,
  icon = EXCLUDED.icon,
  sort_order = EXCLUDED.sort_order,
  is_active = EXCLUDED.is_active;

-- ---------------------------------------------------------------------------------
-- 8. Backfill Category item_type & Product Prices
-- ---------------------------------------------------------------------------------
UPDATE public.categories
SET item_type = 'service'
WHERE section_id = 'c0ac15a0-4939-4972-8438-0fa7fe7c92d0';

UPDATE public.categories
SET item_type = 'weighted'
WHERE section_id = 'f7f5ed83-d0e9-4859-a063-18a428779cfd';

UPDATE public.categories
SET item_type = 'physical'
WHERE item_type IS NULL OR section_id NOT IN ('c0ac15a0-4939-4972-8438-0fa7fe7c92d0', 'f7f5ed83-d0e9-4859-a063-18a428779cfd');

UPDATE public.products p
SET
  min_price = sub.min_price,
  default_price = sub.default_price,
  has_variants = (sub.variant_count > 1)
FROM (
  SELECT
    product_id,
    MIN(price) FILTER (WHERE is_active = true) AS min_price,
    COALESCE(
      MAX(price) FILTER (WHERE is_default = true AND is_active = true),
      MIN(price) FILTER (WHERE is_active = true)
    ) AS default_price,
    COUNT(*) FILTER (WHERE is_active = true) AS variant_count
  FROM public.product_variants
  GROUP BY product_id
) sub
WHERE p.id = sub.product_id;

-- ---------------------------------------------------------------------------------
-- 9. Row Level Security Policies
-- ---------------------------------------------------------------------------------
DROP POLICY IF EXISTS "super_admin_section_groups_all" ON public.section_groups;
CREATE POLICY "super_admin_section_groups_all" ON public.section_groups
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "public_read_section_groups" ON public.section_groups;
CREATE POLICY "public_read_section_groups" ON public.section_groups
  FOR SELECT USING (is_active = true OR public.is_super_admin());

-- sections (hide when section is inactive OR group is inactive)
DROP POLICY IF EXISTS "public_read_sections" ON public.sections;
CREATE POLICY "public_read_sections" ON public.sections
  FOR SELECT USING (
    public.is_super_admin()
    OR (
      is_active = true
      AND (
        group_id IS NULL
        OR EXISTS (
          SELECT 1 FROM public.section_groups sg WHERE sg.id = sections.group_id AND sg.is_active = true
        )
      )
    )
  );

-- categories (hide when category is inactive, parent category is inactive, or section/group is inactive)
DROP POLICY IF EXISTS "public_read_categories" ON public.categories;
CREATE POLICY "public_read_categories" ON public.categories
  FOR SELECT USING (
    public.is_super_admin()
    OR (
      is_active = true
      AND (
        parent_id IS NULL
        OR EXISTS (
          SELECT 1 FROM public.categories p WHERE p.id = categories.parent_id AND p.is_active = true
        )
      )
      AND EXISTS (
        SELECT 1
        FROM public.sections s
        LEFT JOIN public.section_groups sg ON sg.id = s.group_id
        WHERE s.id = categories.section_id
          AND s.is_active = true
          AND (s.group_id IS NULL OR sg.is_active = true)
      )
    )
  );

-- products (hide when product is inactive, or category/parent/section/group is inactive)
DROP POLICY IF EXISTS "public_read_products" ON public.products;
CREATE POLICY "public_read_products" ON public.products
  FOR SELECT USING (
    public.is_super_admin()
    OR (
      is_active = true
      AND EXISTS (
        SELECT 1
        FROM public.categories c
        JOIN public.sections s ON s.id = c.section_id
        LEFT JOIN public.section_groups sg ON sg.id = s.group_id
        LEFT JOIN public.categories parent ON parent.id = c.parent_id
        WHERE c.id = products.category_id
          AND c.is_active = true
          AND (c.parent_id IS NULL OR parent.is_active = true)
          AND s.is_active = true
          AND (s.group_id IS NULL OR sg.is_active = true)
      )
    )
  );

-- ---------------------------------------------------------------------------------
-- 10. RPC: get_catalog_tree(p_include_inactive boolean)
-- ---------------------------------------------------------------------------------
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
      AND (c.item_type = 'service' OR p.default_price IS NOT NULL)
    GROUP BY p.category_id
  ),
  subcategories_agg AS (
    SELECT
      c_sub.parent_id,
      jsonb_agg(
        jsonb_build_object(
          'id', c_sub.id,
          'name', c_sub.name,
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

-- ---------------------------------------------------------------------------------
-- 11. RPC: list_products(...)
-- ---------------------------------------------------------------------------------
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

  WITH eligible_products AS (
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
  SELECT COUNT(*) INTO v_total_count FROM eligible_products;

  WITH eligible_products AS (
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
    ORDER BY
      CASE WHEN p_sort = 'price_asc' THEN eff_price END ASC,
      CASE WHEN p_sort = 'price_desc' THEN eff_price END DESC,
      CASE WHEN p_sort = 'name_asc' THEN p.name END ASC,
      CASE WHEN p_sort = 'newest' THEN p.created_at END DESC,
      p.created_at DESC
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
  FROM eligible_products ep;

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

-- ---------------------------------------------------------------------------------
-- 12. RPC: search_products(...)
-- ---------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.search_products(
  p_group_id UUID DEFAULT NULL,
  p_section_ids UUID[] DEFAULT NULL,
  p_query TEXT DEFAULT '',
  p_store_id UUID DEFAULT NULL,
  p_limit INT DEFAULT 20,
  p_offset INT DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_search TEXT;
  v_group_section_ids UUID[];
  v_target_sections UUID[];
BEGIN
  IF p_query IS NULL OR trim(p_query) = '' THEN
    RETURN jsonb_build_object('items', '[]'::jsonb, 'total_count', 0, 'page', 1, 'limit', p_limit, 'total_pages', 0);
  END IF;

  v_clean_search := trim(regexp_replace(p_query, '[,()''"&|:!*]', ' ', 'g'));
  IF v_clean_search = '' THEN
    RETURN jsonb_build_object('items', '[]'::jsonb, 'total_count', 0, 'page', 1, 'limit', p_limit, 'total_pages', 0);
  END IF;

  IF p_group_id IS NOT NULL THEN
    SELECT array_agg(id) INTO v_group_section_ids
    FROM public.sections
    WHERE group_id = p_group_id AND is_active = true;
  END IF;

  IF p_section_ids IS NOT NULL AND v_group_section_ids IS NOT NULL THEN
    SELECT array_agg(val) INTO v_target_sections
    FROM unnest(p_section_ids) val
    WHERE val = ANY(v_group_section_ids);
  ELSIF p_section_ids IS NOT NULL THEN
    v_target_sections := p_section_ids;
  ELSE
    v_target_sections := v_group_section_ids;
  END IF;

  RETURN public.list_products(
    p_section_ids := v_target_sections,
    p_category_id := NULL,
    p_include_children := true,
    p_store_id := p_store_id,
    p_search := v_clean_search,
    p_sort := 'relevance',
    p_page := (COALESCE(p_offset, 0) / GREATEST(COALESCE(p_limit, 20), 1)) + 1,
    p_limit := p_limit
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_products TO anon, authenticated;

-- ---------------------------------------------------------------------------------
-- 13. RPC: admin_create_product(...)
-- ---------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_create_product(
  p_name TEXT,
  p_description TEXT DEFAULT NULL,
  p_images JSONB DEFAULT '[]'::jsonb,
  p_category_id UUID DEFAULT NULL,
  p_unit TEXT DEFAULT NULL,
  p_price NUMERIC(10,2) DEFAULT NULL,
  p_mrp NUMERIC(10,2) DEFAULT NULL,
  p_sku TEXT DEFAULT NULL,
  p_variant_label TEXT DEFAULT NULL,
  p_is_active BOOLEAN DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_section_id UUID;
  v_item_type public.catalog_item_type;
  v_product_id UUID;
  v_variant_id UUID;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can create products';
  END IF;

  IF p_name IS NULL OR trim(p_name) = '' THEN
    RAISE EXCEPTION 'Product name is required';
  END IF;

  IF p_category_id IS NULL THEN
    RAISE EXCEPTION 'Category is required';
  END IF;

  SELECT section_id, item_type INTO v_section_id, v_item_type
  FROM public.categories
  WHERE id = p_category_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Category not found';
  END IF;

  IF EXISTS (SELECT 1 FROM public.categories WHERE parent_id = p_category_id) THEN
    RAISE EXCEPTION 'Cannot assign products directly to a category with subcategories; select a leaf subcategory';
  END IF;

  IF p_mrp IS NOT NULL AND p_price IS NOT NULL AND p_mrp < p_price THEN
    RAISE EXCEPTION 'MRP cannot be less than selling price';
  END IF;

  INSERT INTO public.products (
    name, description, images, category_id, section_id, unit, is_active
  ) VALUES (
    trim(p_name), p_description, COALESCE(p_images, '[]'::jsonb),
    p_category_id, v_section_id, p_unit, p_is_active
  ) RETURNING id INTO v_product_id;

  IF p_price IS NOT NULL THEN
    INSERT INTO public.product_variants (
      product_id, label, price, mrp, sku, is_default, is_active
    ) VALUES (
      v_product_id,
      COALESCE(NULLIF(trim(p_variant_label), ''), NULLIF(trim(p_unit), ''), 'Standard'),
      p_price,
      p_mrp,
      p_sku,
      true,
      true
    ) RETURNING id INTO v_variant_id;
  END IF;

  RETURN jsonb_build_object(
    'id', v_product_id,
    'name', trim(p_name),
    'category_id', p_category_id,
    'section_id', v_section_id,
    'item_type', v_item_type,
    'variant_id', v_variant_id,
    'price', p_price,
    'mrp', p_mrp
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_product FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_create_product TO authenticated;

COMMIT;
