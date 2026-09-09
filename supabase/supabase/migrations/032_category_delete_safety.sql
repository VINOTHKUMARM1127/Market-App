-- ============================================================
-- 032_category_delete_safety.sql
-- Safe category deletion: never silently delete products, and give
-- the admin explicit choices for what happens to attached products
-- and subcategories.
-- ============================================================

BEGIN;

-- -------------------------------------------------------
-- 1. Fix products.category_id: it is currently ON DELETE CASCADE
--    (left over from before category_id was made nullable in
--    024_category_architecture_fix.sql). Deleting a category right
--    now silently deletes every product in it. Flip it to
--    ON DELETE SET NULL so products always survive a category delete.
-- -------------------------------------------------------
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  SELECT tc.constraint_name INTO v_constraint_name
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_name = kcu.constraint_name
   AND tc.table_schema = kcu.table_schema
  WHERE tc.table_schema = 'public'
    AND tc.table_name = 'products'
    AND tc.constraint_type = 'FOREIGN KEY'
    AND kcu.column_name = 'category_id'
  LIMIT 1;

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.products DROP CONSTRAINT %I', v_constraint_name);
  END IF;
END $$;

ALTER TABLE public.products
  ADD CONSTRAINT products_category_id_fkey
  FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;

-- -------------------------------------------------------
-- 2. admin_delete_category()
--    One atomic call that covers every combination the admin UI offers:
--      - products directly in the category being deleted -> move or unassign
--      - subcategories under it                            -> move (to another
--        top-level category) or delete-together
--      - if subcategories are deleted, products inside THEM -> move or unassign
--    Returns the image_url of the deleted category plus any deleted
--    subcategories, so the client can purge them from R2 afterwards.
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_category(
  p_category_id uuid,
  p_direct_product_action text DEFAULT NULL,          -- 'move' | 'unassign'
  p_direct_product_target_id uuid DEFAULT NULL,
  p_subcategory_action text DEFAULT NULL,              -- 'move' | 'delete'
  p_subcategory_target_parent_id uuid DEFAULT NULL,
  p_orphaned_product_action text DEFAULT NULL,         -- 'move' | 'unassign'
  p_orphaned_product_target_id uuid DEFAULT NULL
) RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_section_id uuid;
  v_own_image text;
  v_removed_images text[] := ARRAY[]::text[];
  v_sub_images text[];
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can delete categories';
  END IF;

  IF p_direct_product_action IS NOT NULL AND p_direct_product_action NOT IN ('move', 'unassign') THEN
    RAISE EXCEPTION 'Invalid p_direct_product_action: %', p_direct_product_action;
  END IF;
  IF p_subcategory_action IS NOT NULL AND p_subcategory_action NOT IN ('move', 'delete') THEN
    RAISE EXCEPTION 'Invalid p_subcategory_action: %', p_subcategory_action;
  END IF;
  IF p_orphaned_product_action IS NOT NULL AND p_orphaned_product_action NOT IN ('move', 'unassign') THEN
    RAISE EXCEPTION 'Invalid p_orphaned_product_action: %', p_orphaned_product_action;
  END IF;

  SELECT section_id, image_url INTO v_section_id, v_own_image
  FROM public.categories WHERE id = p_category_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Category not found';
  END IF;

  -- 1. Products directly attached to the category being deleted
  IF p_direct_product_action = 'move' THEN
    IF p_direct_product_target_id IS NULL THEN
      RAISE EXCEPTION 'A target category is required to move products';
    END IF;
    IF p_direct_product_target_id = p_category_id THEN
      RAISE EXCEPTION 'Cannot move products into the category being deleted';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.categories
      WHERE id = p_direct_product_target_id AND section_id = v_section_id
    ) THEN
      RAISE EXCEPTION 'Target category must belong to the same section';
    END IF;

    UPDATE public.products SET category_id = p_direct_product_target_id
    WHERE category_id = p_category_id;
  END IF;
  -- 'unassign' (or no direct products at all): nothing to do here —
  -- ON DELETE SET NULL handles it when the category row is deleted in step 3.

  -- 2. Subcategories
  IF p_subcategory_action = 'move' THEN
    IF p_subcategory_target_parent_id IS NULL THEN
      RAISE EXCEPTION 'A target parent category is required to move subcategories';
    END IF;
    IF p_subcategory_target_parent_id = p_category_id THEN
      RAISE EXCEPTION 'Cannot move subcategories into the category being deleted';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.categories
      WHERE id = p_subcategory_target_parent_id
        AND section_id = v_section_id
        AND parent_id IS NULL
    ) THEN
      RAISE EXCEPTION 'Target must be a top-level category in the same section';
    END IF;

    UPDATE public.categories SET parent_id = p_subcategory_target_parent_id
    WHERE parent_id = p_category_id;

  ELSIF p_subcategory_action = 'delete' THEN
    -- Products inside the subcategories that are about to be deleted
    IF p_orphaned_product_action = 'move' THEN
      IF p_orphaned_product_target_id IS NULL THEN
        RAISE EXCEPTION 'A target category is required to move subcategory products';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.categories
        WHERE id = p_orphaned_product_target_id AND section_id = v_section_id
      ) THEN
        RAISE EXCEPTION 'Target category must belong to the same section';
      END IF;

      UPDATE public.products SET category_id = p_orphaned_product_target_id
      WHERE category_id IN (SELECT id FROM public.categories WHERE parent_id = p_category_id);
    END IF;
    -- 'unassign' (or none): ON DELETE SET NULL handles those products
    -- automatically when the subcategory rows are deleted below.

    SELECT COALESCE(array_agg(image_url), ARRAY[]::text[]) INTO v_sub_images
    FROM public.categories
    WHERE parent_id = p_category_id AND image_url IS NOT NULL;
    v_removed_images := v_removed_images || v_sub_images;

    DELETE FROM public.categories WHERE parent_id = p_category_id;
  END IF;
  -- If there are subcategories but no action was supplied, they're simply left
  -- as-is; ON DELETE SET NULL on parent_id means they'd survive as orphaned
  -- top-level categories anyway. The admin UI always sends an explicit choice
  -- whenever subcategories exist, so this case shouldn't occur in practice.

  -- 3. The category itself
  DELETE FROM public.categories WHERE id = p_category_id;

  IF v_own_image IS NOT NULL THEN
    v_removed_images := v_removed_images || v_own_image;
  END IF;

  RETURN v_removed_images;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_delete_category FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_category TO authenticated;

COMMIT;
