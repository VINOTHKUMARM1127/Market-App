-- ============================================================
-- 034_reviews_per_product.sql
-- Review system schema redesign for per-product reviews
-- ============================================================

BEGIN;

-- Add product_id to reviews
ALTER TABLE public.reviews ADD COLUMN product_id UUID REFERENCES public.products(id) ON DELETE SET NULL;

-- Drop the old one-per-order constraint
ALTER TABLE public.reviews DROP CONSTRAINT IF EXISTS reviews_order_id_customer_id_key;

-- New constraint: one review per product per order per customer
ALTER TABLE public.reviews ADD CONSTRAINT reviews_order_product_customer_key
  UNIQUE(order_id, product_id, customer_id);

-- Index for product-level aggregation
CREATE INDEX idx_reviews_product ON public.reviews(product_id);

-- Add moderation columns for admin
ALTER TABLE public.reviews ADD COLUMN is_hidden BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.reviews ADD COLUMN hidden_reason TEXT;
ALTER TABLE public.reviews ADD COLUMN hidden_at TIMESTAMPTZ;
ALTER TABLE public.reviews ADD COLUMN hidden_by UUID REFERENCES public.users(id);

-- Trigger: validate product belongs to the order's items
CREATE OR REPLACE FUNCTION public.validate_review_product()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  -- Only validate if product_id is set
  IF NEW.product_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.order_items oi
      WHERE oi.order_id = NEW.order_id
        AND oi.product_id = NEW.product_id
    ) THEN
      RAISE EXCEPTION 'Product % was not part of order %', NEW.product_id, NEW.order_id;
    END IF;
  END IF;

  -- Validate order is delivered
  IF NOT EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = NEW.order_id
      AND o.status = 'delivered'
  ) THEN
    RAISE EXCEPTION 'Can only review delivered orders';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_review_product ON public.reviews;
CREATE TRIGGER trg_validate_review_product
  BEFORE INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_review_product();

-- RPC: Get product rating aggregate (avg + count), excluding hidden reviews
CREATE OR REPLACE FUNCTION public.get_product_rating(p_product_id UUID)
RETURNS TABLE(avg_rating NUMERIC, review_count BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT
    COALESCE(ROUND(AVG(rating)::numeric, 1), 0) AS avg_rating,
    COUNT(*) AS review_count
  FROM public.reviews
  WHERE product_id = p_product_id
    AND is_hidden = false;
$$;

COMMIT;
