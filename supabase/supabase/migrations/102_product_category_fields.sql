-- Keep partner availability compatible with rows created before stock tracking.
ALTER TABLE public.store_products ADD COLUMN IF NOT EXISTS stock_quantity integer;

-- 102_product_category_fields.sql
-- Add missing fields, constraints, and indexes to products and categories tables.
-- Backfill slugs safely. Keep status and is_active in sync.
-- Fully idempotent.

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Alter Table: categories
-- -----------------------------------------------------------------------------
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS icon TEXT,
  ADD COLUMN IF NOT EXISTS level INTEGER DEFAULT 2,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active';

-- Add status check constraint
DO $$ BEGIN
  ALTER TABLE public.categories
    ADD CONSTRAINT chk_categories_status CHECK (status IN ('active', 'inactive', 'archived'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Backfill category level: 2 for top-level (parent_id IS NULL), 3 for subcategory (parent_id IS NOT NULL)
UPDATE public.categories
SET level = CASE WHEN parent_id IS NULL THEN 2 ELSE 3 END
WHERE level IS NULL OR level NOT IN (2, 3);

-- Backfill category status from is_active
UPDATE public.categories
SET status = CASE WHEN is_active = true THEN 'active' ELSE 'inactive' END
WHERE status IS NULL;

-- Backfill slugs for categories that do not have one
UPDATE public.categories
SET slug = LOWER(REGEXP_REPLACE(REGEXP_REPLACE(BTRIM(name), '[^a-zA-Z0-9]+', '-', 'g'), '^-|-$', '', 'g'))
           || '-' || SUBSTRING(id::TEXT FROM 1 FOR 6)
WHERE slug IS NULL OR slug = '';

-- Make category slug NOT NULL and UNIQUE
ALTER TABLE public.categories ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_slug ON public.categories(slug);
CREATE INDEX IF NOT EXISTS idx_categories_level ON public.categories(level);
CREATE INDEX IF NOT EXISTS idx_categories_status ON public.categories(status);

-- Trigger to maintain category level, slug fallback, and status/is_active sync
CREATE OR REPLACE FUNCTION public.sync_category_fields()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- Compute level: 2 for L2 (parent_id IS NULL), 3 for L3
  NEW.level := CASE WHEN NEW.parent_id IS NULL THEN 2 ELSE 3 END;

  -- Ensure slug is generated if empty
  IF NEW.slug IS NULL OR BTRIM(NEW.slug) = '' THEN
    NEW.slug := LOWER(REGEXP_REPLACE(REGEXP_REPLACE(BTRIM(NEW.name), '[^a-zA-Z0-9]+', '-', 'g'), '^-|-$', '', 'g'))
                || '-' || SUBSTRING(COALESCE(NEW.id, gen_random_uuid())::TEXT FROM 1 FOR 6);
  END IF;

  -- Sync status <-> is_active
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      NEW.is_active := (NEW.status = 'active');
    ELSIF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      NEW.status := CASE WHEN NEW.is_active = true THEN 'active' ELSE 'inactive' END;
    END IF;
  ELSE
    IF NEW.status IS NOT NULL THEN
      NEW.is_active := (NEW.status = 'active');
    ELSE
      NEW.status := CASE WHEN NEW.is_active = true THEN 'active' ELSE 'inactive' END;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_category_fields ON public.categories;
CREATE TRIGGER trg_sync_category_fields
  BEFORE INSERT OR UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_category_fields();


-- -----------------------------------------------------------------------------
-- 2. Alter Table: products
-- -----------------------------------------------------------------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS brand TEXT,
  ADD COLUMN IF NOT EXISTS sku TEXT,
  ADD COLUMN IF NOT EXISTS discount_price NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS stock_quantity INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false;

-- Backfill slugs for products that do not have one
UPDATE public.products
SET slug = LOWER(REGEXP_REPLACE(REGEXP_REPLACE(BTRIM(name), '[^a-zA-Z0-9]+', '-', 'g'), '^-|-$', '', 'g'))
           || '-' || SUBSTRING(id::TEXT FROM 1 FOR 8)
WHERE slug IS NULL OR slug = '';

-- Backfill SKU if null (PRD-8chars)
UPDATE public.products
SET sku = 'PRD-' || UPPER(SUBSTRING(id::TEXT FROM 1 FOR 8))
WHERE sku IS NULL OR sku = '';

ALTER TABLE public.products ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_slug ON public.products(slug);
CREATE INDEX IF NOT EXISTS idx_products_brand ON public.products(brand);
CREATE INDEX IF NOT EXISTS idx_products_sku ON public.products(sku);
CREATE INDEX IF NOT EXISTS idx_products_is_featured ON public.products(is_featured);
CREATE INDEX IF NOT EXISTS idx_products_stock_quantity ON public.products(stock_quantity);

-- Add Check Constraints on products
DO $$ BEGIN
  ALTER TABLE public.products
    ADD CONSTRAINT chk_products_discount_price
    CHECK (discount_price IS NULL OR price IS NULL OR discount_price <= price);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.products
    ADD CONSTRAINT chk_products_price_positive
    CHECK (price IS NULL OR price >= 0);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.products
    ADD CONSTRAINT chk_products_default_price_positive
    CHECK (default_price IS NULL OR default_price >= 0);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.products
    ADD CONSTRAINT chk_products_stock_quantity
    CHECK (stock_quantity >= 0);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Trigger to auto-generate slug on product insert if missing
CREATE OR REPLACE FUNCTION public.sync_product_fields()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.slug IS NULL OR BTRIM(NEW.slug) = '' THEN
    NEW.slug := LOWER(REGEXP_REPLACE(REGEXP_REPLACE(BTRIM(NEW.name), '[^a-zA-Z0-9]+', '-', 'g'), '^-|-$', '', 'g'))
                || '-' || SUBSTRING(COALESCE(NEW.id, gen_random_uuid())::TEXT FROM 1 FOR 8);
  END IF;

  IF NEW.sku IS NULL OR BTRIM(NEW.sku) = '' THEN
    NEW.sku := 'PRD-' || UPPER(SUBSTRING(COALESCE(NEW.id, gen_random_uuid())::TEXT FROM 1 FOR 8));
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_product_fields ON public.products;
CREATE TRIGGER trg_sync_product_fields
  BEFORE INSERT OR UPDATE OF name, slug, sku ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_product_fields();

COMMIT;
