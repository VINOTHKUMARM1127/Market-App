-- ============================================================
-- 094_wishlist_update_policy.sql
-- Add missing UPDATE policy for wishlists table
-- Fixes: upsert's ON CONFLICT branch was silently denied
-- ============================================================

BEGIN;

DROP POLICY IF EXISTS "Customers can update their own wishlist" ON public.wishlists;
CREATE POLICY "Customers can update their own wishlist"
  ON public.wishlists FOR UPDATE
  USING (customer_id = auth.uid())
  WITH CHECK (customer_id = auth.uid());

COMMIT;
