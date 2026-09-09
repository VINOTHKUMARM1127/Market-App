-- ============================================================
-- 051_rls_hardening.sql
-- Fix public visibility of hidden reviews and workforce requests
-- ============================================================

-- 1. Reviews: only show non-hidden reviews to the public
DROP POLICY IF EXISTS "public_reviews_read" ON public.reviews;

CREATE POLICY "public_reviews_read" ON public.reviews
  FOR SELECT USING (is_hidden = false);

-- 2. Workforce requests: remove world-readable policy (no customer app access intended)
DROP POLICY IF EXISTS "customer_workforce_requests_select" ON public.workforce_requests;
