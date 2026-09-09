-- ============================================================
-- 037_category_images.sql
-- Add image_url to categories table
-- ============================================================

BEGIN;

ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS image_url TEXT;

COMMIT;
