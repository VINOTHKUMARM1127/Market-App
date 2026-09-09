-- ============================================================
-- 035_popularity_and_recommendations.sql
-- Popularity materialized view and recommendation RPC
-- ============================================================

BEGIN;

-- Materialized view: popular products by recent order count
CREATE MATERIALIZED VIEW public.popular_products AS
SELECT
  oi.product_id,
  p.name,
  p.section_id,
  COUNT(DISTINCT oi.order_id) AS order_count,
  SUM(oi.quantity) AS total_qty_sold
FROM public.order_items oi
JOIN public.products p ON p.id = oi.product_id
JOIN public.orders o ON o.id = oi.order_id
WHERE o.created_at >= NOW() - INTERVAL '30 days'
  AND o.status IN ('delivered', 'out_for_delivery', 'ready', 'processing', 'confirmed')
  AND p.is_active = true
GROUP BY oi.product_id, p.name, p.section_id
ORDER BY order_count DESC;

CREATE UNIQUE INDEX idx_popular_products_id ON public.popular_products(product_id);
CREATE INDEX idx_popular_products_section ON public.popular_products(section_id);

-- RPC to refresh (call from a cron or admin action)
CREATE OR REPLACE FUNCTION public.refresh_popular_products()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$ REFRESH MATERIALIZED VIEW CONCURRENTLY public.popular_products; $$;

-- RPC: personalized recommendations based on customer's past order categories
CREATE OR REPLACE FUNCTION public.get_recommendations(p_customer_id UUID, p_section_id UUID, p_limit INT DEFAULT 10)
RETURNS TABLE(product_id UUID, product_name TEXT, score BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  -- Products from categories the customer has previously ordered from,
  -- ranked by overall popularity, excluding products they've already bought
  SELECT
    pp.product_id,
    pp.name AS product_name,
    pp.order_count AS score
  FROM public.popular_products pp
  JOIN public.products p ON p.id = pp.product_id
  WHERE pp.section_id = p_section_id
    AND p.category_id IN (
      -- Categories this customer has bought from before
      SELECT DISTINCT p2.category_id
      FROM public.order_items oi2
      JOIN public.orders o2 ON o2.id = oi2.order_id
      JOIN public.products p2 ON p2.id = oi2.product_id
      WHERE o2.customer_id = p_customer_id
        AND p2.category_id IS NOT NULL
    )
    AND pp.product_id NOT IN (
      -- Exclude already-purchased products
      SELECT DISTINCT oi3.product_id
      FROM public.order_items oi3
      JOIN public.orders o3 ON o3.id = oi3.order_id
      WHERE o3.customer_id = p_customer_id
        AND oi3.product_id IS NOT NULL
    )
  ORDER BY pp.order_count DESC
  LIMIT p_limit;
$$;

COMMIT;
