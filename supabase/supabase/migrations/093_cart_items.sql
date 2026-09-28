-- 093_cart_items.sql
-- Persistent shopping cart for customers

BEGIN;

CREATE TABLE IF NOT EXISTS public.cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  store_name TEXT,
  section_id UUID REFERENCES public.sections(id),
  quantity NUMERIC(10,2) NOT NULL DEFAULT 1,
  unit_price NUMERIC(10,2) NOT NULL DEFAULT 0,
  unit TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(customer_id, product_id, variant_id, store_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_customer ON public.cart_items(customer_id);

ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers can view their own cart" ON public.cart_items;
CREATE POLICY "Customers can view their own cart"
  ON public.cart_items FOR SELECT
  USING (customer_id = auth.uid());

DROP POLICY IF EXISTS "Customers can insert into their own cart" ON public.cart_items;
CREATE POLICY "Customers can insert into their own cart"
  ON public.cart_items FOR INSERT
  WITH CHECK (customer_id = auth.uid());

DROP POLICY IF EXISTS "Customers can update their own cart" ON public.cart_items;
CREATE POLICY "Customers can update their own cart"
  ON public.cart_items FOR UPDATE
  USING (customer_id = auth.uid());

DROP POLICY IF EXISTS "Customers can delete from their own cart" ON public.cart_items;
CREATE POLICY "Customers can delete from their own cart"
  ON public.cart_items FOR DELETE
  USING (customer_id = auth.uid());

DROP TRIGGER IF EXISTS set_cart_items_updated_at ON public.cart_items;
CREATE TRIGGER set_cart_items_updated_at
  BEFORE UPDATE ON public.cart_items
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

COMMIT;