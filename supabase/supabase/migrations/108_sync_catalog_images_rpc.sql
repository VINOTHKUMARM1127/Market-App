-- 108_sync_catalog_images_rpc.sql
-- Atomic helper function to update category image_url and demo product images
-- Respects the rule: never overwrite admin-uploaded images, only fill demo products and empty categories.

CREATE OR REPLACE FUNCTION public.sync_catalog_images(
  p_category_images jsonb DEFAULT '[]'::jsonb, -- array of { "slug": text, "image_url": text }
  p_product_images jsonb DEFAULT '[]'::jsonb    -- array of { "slug": text, "images": jsonb }
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cat_item jsonb;
  v_prod_item jsonb;
  v_cats_updated int := 0;
  v_prods_updated int := 0;
BEGIN
  -- 1. Update Categories
  IF p_category_images IS NOT NULL AND jsonb_array_length(p_category_images) > 0 THEN
    FOR v_cat_item IN SELECT * FROM jsonb_array_elements(p_category_images) LOOP
      UPDATE public.categories c
      SET image_url = v_cat_item->>'image_url'
      WHERE c.slug = v_cat_item->>'slug'
        AND (c.image_url IS NULL OR c.image_url = '');

      IF FOUND THEN
        v_cats_updated := v_cats_updated + 1;
      END IF;
    END LOOP;
  END IF;

  -- 2. Update Products
  IF p_product_images IS NOT NULL AND jsonb_array_length(p_product_images) > 0 THEN
    FOR v_prod_item IN SELECT * FROM jsonb_array_elements(p_product_images) LOOP
      UPDATE public.products p
      SET images = (v_prod_item->'images'),
          updated_at = NOW()
      WHERE p.slug = v_prod_item->>'slug'
        AND (p.attributes->>'demo' = 'true' OR p.attributes ? 'demo')
        AND (p.images IS NULL OR jsonb_array_length(p.images) = 0);

      IF FOUND THEN
        v_prods_updated := v_prods_updated + 1;
      END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'categories_updated', v_cats_updated,
    'products_updated', v_prods_updated
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.sync_catalog_images(jsonb, jsonb) TO anon, authenticated;
