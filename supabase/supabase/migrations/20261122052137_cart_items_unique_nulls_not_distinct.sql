BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Serialize cleanup with cart writes until the new constraint is in place.
LOCK TABLE public.cart_items IN ACCESS EXCLUSIVE MODE;

CREATE TABLE market_private.cart_items_dedupe_backup (
  LIKE public.cart_items INCLUDING DEFAULTS,
  PRIMARY KEY (id)
);
ALTER TABLE market_private.cart_items_dedupe_backup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON market_private.cart_items_dedupe_backup FROM PUBLIC, anon, authenticated;

WITH duplicates AS (
  SELECT id, count(*) OVER (PARTITION BY customer_id, product_id, variant_id, store_id) AS copies
  FROM public.cart_items
)
INSERT INTO market_private.cart_items_dedupe_backup
SELECT cart.*
FROM public.cart_items AS cart JOIN duplicates USING (id)
WHERE duplicates.copies > 1;

WITH ranked AS (
  SELECT id, row_number() OVER (
    PARTITION BY customer_id, product_id, variant_id, store_id
    ORDER BY updated_at DESC, created_at DESC, id DESC
  ) AS position
  FROM public.cart_items
)
DELETE FROM public.cart_items AS cart USING ranked
WHERE cart.id = ranked.id AND ranked.position > 1;

ALTER TABLE public.cart_items
  DROP CONSTRAINT cart_items_customer_id_product_id_variant_id_store_id_key,
  ADD CONSTRAINT cart_items_customer_id_product_id_variant_id_store_id_key
    UNIQUE NULLS NOT DISTINCT (customer_id, product_id, variant_id, store_id);
COMMIT;
