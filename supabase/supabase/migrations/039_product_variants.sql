-- ============================================================
-- 039_product_variants.sql
-- Product variants (sizes/pack options) and order items update
-- ============================================================

BEGIN;

-- New table
CREATE TABLE public.product_variants (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  label       TEXT NOT NULL,
  price       NUMERIC(10,2) NOT NULL,
  mrp         NUMERIC(10,2),
  sku         TEXT,
  is_default  BOOLEAN NOT NULL DEFAULT false,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_product_variants_product ON public.product_variants(product_id);

-- Constraint: mrp >= price
ALTER TABLE public.product_variants
  ADD CONSTRAINT chk_variant_mrp_gte_price
  CHECK (mrp IS NULL OR mrp >= price);

-- FIX (added): guarantee at most one default variant per product.
-- Nothing in the original stopped two variants both being marked default,
-- or a product ending up with none.
CREATE UNIQUE INDEX idx_one_default_variant_per_product
  ON public.product_variants(product_id)
  WHERE is_default;

-- FIX: migrate EVERY existing product into a default variant.
-- The original had "WHERE price IS NOT NULL", which would silently skip
-- any product with a null price and leave it with zero variants —
-- i.e. unpurchasable once the app reads price from variants instead of
-- products.price. Every product must end up with at least one row here.
INSERT INTO public.product_variants (product_id, label, price, mrp, is_default)
SELECT id, COALESCE(unit, '1 Pack'), COALESCE(price, 0), mrp, true
FROM public.products;

-- Add variant_id to order_items for historical tracking
ALTER TABLE public.order_items
  ADD COLUMN variant_id UUID REFERENCES public.product_variants(id),
  ADD COLUMN variant_label TEXT;

-- RLS: variants readable by everyone, writable by admin
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Variants are viewable by everyone"
  ON public.product_variants FOR SELECT USING (true);

-- FIX: this app's role values are 'super_admin' and 'telecalling'
-- (see admin/src/contexts/AuthContext.jsx, admin/create_admin.js —
-- and App.jsx/AdminLayout.jsx gate the catalog routes to 'super_admin'
-- specifically, not telecalling). The original policy checked
-- role = 'admin', which never exists, so it blocked every insert/
-- update/delete from the admin panel.
CREATE POLICY "Super admins can manage variants"
  ON public.product_variants FOR ALL
  USING (
    EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'super_admin')
  );

COMMIT;
