-- ============================================================
-- 033_mrp_and_banners.sql
-- Adds MRP support to products and introduces a banner system
-- ============================================================

BEGIN;

-- Add optional MRP (Maximum Retail Price) to store_products
ALTER TABLE public.store_products ADD COLUMN mrp NUMERIC(10,2);

-- Constraint: when set, MRP must be >= price (can't show a "discount" to a higher price)
ALTER TABLE public.store_products ADD CONSTRAINT chk_mrp_gte_price
  CHECK (mrp IS NULL OR mrp >= price);

-- Banners / advertisements
CREATE TABLE public.banners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  subtitle TEXT,
  image_url TEXT NOT NULL,            -- Cloudflare R2 URL
  section_id UUID REFERENCES public.sections(id) ON DELETE SET NULL,  -- null = show on all sections
  link_type TEXT CHECK (link_type IN ('product', 'category', 'store', 'external', 'none')),
  link_target TEXT,                   -- product/category/store UUID or external URL
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_banners_section ON public.banners(section_id);
CREATE INDEX idx_banners_active ON public.banners(is_active);

ALTER TABLE public.banners ENABLE ROW LEVEL SECURITY;

CREATE POLICY "super_admin_banners_all" ON public.banners
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE POLICY "public_banners_read" ON public.banners
  FOR SELECT USING (is_active = true);

CREATE TRIGGER set_banners_updated_at
  BEFORE UPDATE ON public.banners
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

COMMIT;
