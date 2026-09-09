-- ============================================================
-- 024_category_architecture_fix.sql
-- Merging service_categories into categories, making product categories optional
-- ============================================================

BEGIN;

-- 1. Add image_url to categories
ALTER TABLE public.categories ADD COLUMN image_url TEXT;

-- 2. Make products.category_id optional
ALTER TABLE public.products ALTER COLUMN category_id DROP NOT NULL;

-- 3. Migrate service_categories into categories (same IDs preserved,
--    so nothing referencing them needs remapping)
INSERT INTO public.categories (id, name, image_url, section_id, sort_order, is_active, created_at)
SELECT id, name, image_url, section_id, sort_order, is_active, created_at
FROM public.service_categories;

-- 4. Repoint service_requests
--    NOTE: ON DELETE RESTRICT (not CASCADE) — a service request is a customer/
--    telecalling record and must never disappear just because someone tidies up
--    the category tree later. Deleting a category that still has requests
--    attached will be blocked, same as the original service_id FK behaved.
ALTER TABLE public.service_requests RENAME COLUMN service_id TO category_id;
ALTER TABLE public.service_requests DROP CONSTRAINT IF EXISTS service_requests_service_id_fkey;
ALTER TABLE public.service_requests ADD CONSTRAINT fk_service_requests_category
  FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE RESTRICT;

-- 5. Repoint service_provider_categories
--    ON DELETE CASCADE kept here on purpose — this is a join table, so it should
--    still clean itself up when a category is removed, matching original behavior.
ALTER TABLE public.service_provider_categories DROP CONSTRAINT IF EXISTS service_provider_categories_category_id_fkey;
ALTER TABLE public.service_provider_categories ADD CONSTRAINT fk_service_provider_category
  FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE;

-- 6. Drop old telecalling policies manually (clean, explicit — not relying on
--    the CASCADE below to remove them)
DROP POLICY IF EXISTS "telecalling_service_requests_select" ON public.service_requests;
DROP POLICY IF EXISTS "telecalling_service_requests_update" ON public.service_requests;

-- 7. Drop service_categories (safe now — nothing still references it)
DROP TABLE public.service_categories CASCADE;

-- 8. Recreate RLS policies for telecalling on service_requests.
--    Granting access to a Work (parent) category covers all of its Sub-work
--    (child) categories automatically.
CREATE POLICY "telecalling_service_requests_select" ON public.service_requests
    FOR SELECT USING (
      public.is_telecalling()
      AND EXISTS (
        SELECT 1
        FROM public.categories c
        WHERE c.id = service_requests.category_id
          AND (
            c.id IN (SELECT public.get_telecalling_categories())
            OR c.parent_id IN (SELECT public.get_telecalling_categories())
          )
      )
    );

-- WITH CHECK mirrors USING exactly — a telecalling agent must not be able to
-- move a request to a category outside their own granted scope.
CREATE POLICY "telecalling_service_requests_update" ON public.service_requests
    FOR UPDATE USING (
      public.is_telecalling()
      AND EXISTS (
        SELECT 1
        FROM public.categories c
        WHERE c.id = service_requests.category_id
          AND (
            c.id IN (SELECT public.get_telecalling_categories())
            OR c.parent_id IN (SELECT public.get_telecalling_categories())
          )
      )
    ) WITH CHECK (
      public.is_telecalling()
      AND EXISTS (
        SELECT 1
        FROM public.categories c
        WHERE c.id = service_requests.category_id
          AND (
            c.id IN (SELECT public.get_telecalling_categories())
            OR c.parent_id IN (SELECT public.get_telecalling_categories())
          )
      )
    );

COMMIT;