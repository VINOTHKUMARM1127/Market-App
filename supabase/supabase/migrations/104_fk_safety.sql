-- 104_fk_safety.sql
-- 1. Tighten foreign keys to ON DELETE RESTRICT (prevent accidental product or category loss)
-- 2. Update admin_delete_category to enforce leaf L3 target for moved products, and default to archiving
-- 3. Add admin_archive_category helper function
-- Fully idempotent.

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Tighten Foreign Keys on products and categories
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_con text;
BEGIN
  -- products.category_id -> ON DELETE RESTRICT
  SELECT tc.constraint_name INTO v_con
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
  WHERE tc.table_schema = 'public'
    AND tc.table_name = 'products'
    AND tc.constraint_type = 'FOREIGN KEY'
    AND kcu.column_name = 'category_id'
  LIMIT 1;

  IF v_con IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.products DROP CONSTRAINT %I', v_con);
  END IF;
END $$;

ALTER TABLE public.products
  ADD CONSTRAINT products_category_id_fkey
  FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE RESTRICT;

DO $$
DECLARE
  v_con text;
BEGIN
  -- categories.parent_id -> ON DELETE RESTRICT
  SELECT tc.constraint_name INTO v_con
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
  WHERE tc.table_schema = 'public'
    AND tc.table_name = 'categories'
    AND tc.constraint_type = 'FOREIGN KEY'
    AND kcu.column_name = 'parent_id'
  LIMIT 1;

  IF v_con IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.categories DROP CONSTRAINT %I', v_con);
  END IF;
END $$;

ALTER TABLE public.categories
  ADD CONSTRAINT categories_parent_id_fkey
  FOREIGN KEY (parent_id) REFERENCES public.categories(id) ON DELETE RESTRICT;


-- -----------------------------------------------------------------------------
-- 2. Admin Archive Category RPC
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_archive_category(
  p_category_id UUID
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub_count INT;
  v_prod_count INT;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can archive categories';
  END IF;

  -- Archive this category
  UPDATE public.categories
  SET status = 'archived', is_active = false
  WHERE id = p_category_id;

  -- Archive any child subcategories
  UPDATE public.categories
  SET status = 'archived', is_active = false
  WHERE parent_id = p_category_id;
  GET DIAGNOSTICS v_sub_count = ROW_COUNT;

  -- Deactivate products attached directly or to subcategories
  UPDATE public.products
  SET is_active = false
  WHERE category_id = p_category_id
     OR category_id IN (SELECT id FROM public.categories WHERE parent_id = p_category_id);
  GET DIAGNOSTICS v_prod_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', true,
    'archived_category_id', p_category_id,
    'archived_subcategories_count', v_sub_count,
    'deactivated_products_count', v_prod_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_archive_category TO authenticated;


-- -----------------------------------------------------------------------------
-- 3. Hardened admin_delete_category RPC
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_category(
  p_category_id uuid,
  p_direct_product_action text DEFAULT NULL,          -- 'move' | 'archive'
  p_direct_product_target_id uuid DEFAULT NULL,       -- must be leaf L3
  p_subcategory_action text DEFAULT NULL,             -- 'move' | 'archive'
  p_subcategory_target_parent_id uuid DEFAULT NULL,   -- must be L2
  p_orphaned_product_action text DEFAULT NULL,        -- 'move' | 'archive'
  p_orphaned_product_target_id uuid DEFAULT NULL      -- must be leaf L3
) RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_section_id uuid;
  v_parent_id uuid;
  v_own_image text;
  v_removed_images text[] := ARRAY[]::text[];
  v_sub_images text[];
  v_has_products boolean;
  v_has_subcategories boolean;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can delete categories';
  END IF;

  SELECT section_id, parent_id, image_url
  INTO v_section_id, v_parent_id, v_own_image
  FROM public.categories WHERE id = p_category_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Category not found';
  END IF;

  SELECT EXISTS(SELECT 1 FROM public.products WHERE category_id = p_category_id) INTO v_has_products;
  SELECT EXISTS(SELECT 1 FROM public.categories WHERE parent_id = p_category_id) INTO v_has_subcategories;

  -- 1. Handle products attached directly to this category
  IF v_has_products THEN
    IF p_direct_product_action = 'move' THEN
      IF p_direct_product_target_id IS NULL THEN
        RAISE EXCEPTION 'A target category is required to move products';
      END IF;
      IF p_direct_product_target_id = p_category_id THEN
        RAISE EXCEPTION 'Cannot move products into the category being deleted';
      END IF;

      -- Validate target is a leaf L3 category in the same section
      IF NOT EXISTS (
        SELECT 1 FROM public.categories
        WHERE id = p_direct_product_target_id
          AND section_id = v_section_id
          AND parent_id IS NOT NULL
      ) THEN
        RAISE EXCEPTION 'Target category must be an active leaf subcategory (L3) belonging to the same section';
      END IF;

      UPDATE public.products
      SET category_id = p_direct_product_target_id,
          section_id = v_section_id
      WHERE category_id = p_category_id;
    ELSE
      -- Archiving the category instead of breaking foreign keys
      UPDATE public.categories SET status = 'archived', is_active = false WHERE id = p_category_id;
      UPDATE public.products SET is_active = false WHERE category_id = p_category_id;
      RETURN ARRAY['archived']::text[];
    END IF;
  END IF;

  -- 2. Handle subcategories
  IF v_has_subcategories THEN
    IF p_subcategory_action = 'move' THEN
      IF p_subcategory_target_parent_id IS NULL THEN
        RAISE EXCEPTION 'A target parent category is required to move subcategories';
      END IF;
      IF p_subcategory_target_parent_id = p_category_id THEN
        RAISE EXCEPTION 'Cannot move subcategories into the category being deleted';
      END IF;

      -- Target must be an L2 (parent_id IS NULL) in same section
      IF NOT EXISTS (
        SELECT 1 FROM public.categories
        WHERE id = p_subcategory_target_parent_id
          AND section_id = v_section_id
          AND parent_id IS NULL
      ) THEN
        RAISE EXCEPTION 'Target must be a top-level category (L2) in the same section';
      END IF;

      UPDATE public.categories
      SET parent_id = p_subcategory_target_parent_id
      WHERE parent_id = p_category_id;

    ELSE
      -- Move products inside subcategories if specified
      IF p_orphaned_product_action = 'move' AND p_orphaned_product_target_id IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.categories
          WHERE id = p_orphaned_product_target_id
            AND section_id = v_section_id
            AND parent_id IS NOT NULL
        ) THEN
          RAISE EXCEPTION 'Target must be a leaf subcategory (L3) in the same section';
        END IF;

        UPDATE public.products
        SET category_id = p_orphaned_product_target_id,
            section_id = v_section_id
        WHERE category_id IN (SELECT id FROM public.categories WHERE parent_id = p_category_id);
      END IF;

      -- Archive subcategories instead of cascading delete
      UPDATE public.categories
      SET status = 'archived', is_active = false
      WHERE parent_id = p_category_id;
    END IF;
  END IF;

  -- 3. If there are still products or subcategories attached, archive rather than hard delete
  IF EXISTS(SELECT 1 FROM public.products WHERE category_id = p_category_id)
     OR EXISTS(SELECT 1 FROM public.categories WHERE parent_id = p_category_id) THEN
    UPDATE public.categories SET status = 'archived', is_active = false WHERE id = p_category_id;
    RETURN ARRAY['archived']::text[];
  END IF;

  -- 4. Safe to delete
  DELETE FROM public.categories WHERE id = p_category_id;

  IF v_own_image IS NOT NULL THEN
    v_removed_images := v_removed_images || v_own_image;
  END IF;

  RETURN v_removed_images;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_delete_category TO authenticated;

COMMIT;
