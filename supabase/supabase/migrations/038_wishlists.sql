-- ============================================================
-- 038_wishlists.sql
-- Customer wishlists / favorites
-- ============================================================

BEGIN;

CREATE TABLE public.wishlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(customer_id, product_id)
);

CREATE INDEX idx_wishlists_customer ON public.wishlists(customer_id);
CREATE INDEX idx_wishlists_product ON public.wishlists(product_id);

ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Customers can view their own wishlist"
  ON public.wishlists FOR SELECT
  USING (customer_id = auth.uid());

CREATE POLICY "Customers can insert into their own wishlist"
  ON public.wishlists FOR INSERT
  WITH CHECK (customer_id = auth.uid());

CREATE POLICY "Customers can delete from their own wishlist"
  ON public.wishlists FOR DELETE
  USING (customer_id = auth.uid());

COMMIT;
