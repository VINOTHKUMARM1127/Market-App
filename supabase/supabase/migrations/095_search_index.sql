-- 095_search_index.sql
-- Add trigram index for product name search performance

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_products_name_trgm
  ON public.products USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_categories_name_trgm
  ON public.categories USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_stores_name_trgm
  ON public.stores USING gin (name gin_trgm_ops);