-- ============================================================
-- 036_products_global_price.sql
-- Add mrp and price to global products table
-- ============================================================

BEGIN;

ALTER TABLE public.products ADD COLUMN mrp NUMERIC(10,2);
ALTER TABLE public.products ADD COLUMN price NUMERIC(10,2);

ALTER TABLE public.products ADD CONSTRAINT chk_global_mrp_gte_price
  CHECK (mrp IS NULL OR price IS NULL OR mrp >= price);

COMMIT;
