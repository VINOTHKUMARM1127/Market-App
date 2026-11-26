-- 103_hierarchy_enforcement.sql
-- Enforce catalog hierarchy rules at database level:
-- 1. Max 2 category levels: L2 (parent_id is null) and L3 (parent_id = L2)
-- 2. No circular references
-- 3. Child category section_id must match parent category section_id
-- 4. Products can only be assigned to leaf (L3) categories
-- 5. Products auto-derive section_id from category_id
-- 6. Cascading section_id updates from parent category to children and products
-- Fully idempotent.

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Category hierarchy validation trigger
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_category_hierarchy()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_parent_parent_id UUID;
  v_parent_section_id UUID;
  v_parent_is_active BOOLEAN;
BEGIN
  -- Rule 2: Cannot be own parent
  IF NEW.parent_id IS NOT NULL AND NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'Category hierarchy error: Category cannot be its own parent (id: %)', NEW.id;
  END IF;

  -- If this category has a parent:
  IF NEW.parent_id IS NOT NULL THEN
    SELECT parent_id, section_id, is_active
    INTO v_parent_parent_id, v_parent_section_id, v_parent_is_active
    FROM public.categories
    WHERE id = NEW.parent_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Category hierarchy error: Parent category % does not exist', NEW.parent_id;
    END IF;

    -- Rule 1: Parent cannot have a parent (max depth = 2 levels: L2 and L3)
    IF v_parent_parent_id IS NOT NULL THEN
      RAISE EXCEPTION 'Category depth violation: Category % parent (%) already has a parent. Catalog is strictly max 2 category levels (L2 and L3).', NEW.name, NEW.parent_id;
    END IF;

    -- Rule 3: Child section_id must match parent section_id (auto-sync)
    IF NEW.section_id IS NULL OR NEW.section_id <> v_parent_section_id THEN
      NEW.section_id := v_parent_section_id;
    END IF;
  ELSE
    -- If NEW.parent_id is NULL (L2), check that it is not being turned into a child of its own children
    IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM public.categories WHERE parent_id = NEW.id AND id = NEW.parent_id) THEN
      RAISE EXCEPTION 'Category hierarchy error: Circular reference detected.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_category_hierarchy ON public.categories;
CREATE TRIGGER trg_validate_category_hierarchy
  BEFORE INSERT OR UPDATE OF parent_id, section_id ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_category_hierarchy();


-- -----------------------------------------------------------------------------
-- 2. Cascade category section_id updates to children and products
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cascade_category_section_id()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.section_id IS DISTINCT FROM NEW.section_id THEN
    -- Cascade to subcategories
    UPDATE public.categories
    SET section_id = NEW.section_id
    WHERE parent_id = NEW.id AND section_id <> NEW.section_id;

    -- Cascade to products directly under this category
    UPDATE public.products
    SET section_id = NEW.section_id
    WHERE category_id = NEW.id AND section_id <> NEW.section_id;

    -- Cascade to products under subcategories of this category
    UPDATE public.products p
    SET section_id = NEW.section_id
    FROM public.categories sub
    WHERE sub.parent_id = NEW.id AND p.category_id = sub.id AND p.section_id <> NEW.section_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cascade_category_section_id ON public.categories;
CREATE TRIGGER trg_cascade_category_section_id
  AFTER UPDATE OF section_id ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.cascade_category_section_id();


-- -----------------------------------------------------------------------------
-- 3. Product category assignment & section auto-derivation trigger
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_and_derive_product_category()
RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_cat_parent_id UUID;
  v_cat_section_id UUID;
  v_cat_is_active BOOLEAN;
  v_cat_has_children BOOLEAN;
BEGIN
  IF NEW.category_id IS NULL THEN
    RAISE EXCEPTION 'Product catalog error: Product % must have a category_id (cannot be NULL)', NEW.name;
  END IF;

  SELECT parent_id, section_id, is_active
  INTO v_cat_parent_id, v_cat_section_id, v_cat_is_active
  FROM public.categories
  WHERE id = NEW.category_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product catalog error: Category % does not exist', NEW.category_id;
  END IF;

  -- Check if category is a parent category (has children)
  SELECT EXISTS(SELECT 1 FROM public.categories WHERE parent_id = NEW.category_id)
  INTO v_cat_has_children;

  IF v_cat_has_children THEN
    RAISE EXCEPTION 'Product catalog error: Product % cannot be assigned to category % because it is a parent (L2) category with subcategories. Products must be assigned to leaf (L3) subcategories.', NEW.name, NEW.category_id;
  END IF;

  -- Category must be an L3 leaf category (parent_id must not be null)
  IF v_cat_parent_id IS NULL THEN
    RAISE EXCEPTION 'Product catalog error: Product % cannot be assigned directly to top-level L2 category %. Products must be assigned to leaf L3 categories.', NEW.name, NEW.category_id;
  END IF;

  -- Auto-derive section_id from category so they never get out of sync
  NEW.section_id := v_cat_section_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_and_derive_product_category ON public.products;
CREATE TRIGGER trg_validate_and_derive_product_category
  BEFORE INSERT OR UPDATE OF category_id, section_id ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_and_derive_product_category();

COMMIT;
