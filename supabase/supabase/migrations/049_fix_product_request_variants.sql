-- ============================================================
-- 049_fix_product_request_variants.sql (corrected)
-- Fix zero-price product exploit from approved product requests
--
-- CHANGED: the backfill INSERT now uses DISTINCT ON (p.id) to guarantee
-- at most one row per product. store_products only has UNIQUE(store_id,
-- product_id) — the same product_id can legitimately appear under several
-- stores. The original LEFT JOIN produced one candidate row per matching
-- store_products entry, and inserting is_default = true for more than one
-- of them violates idx_one_default_variant_per_product (added in
-- 039_product_variants.sql), aborting the whole migration the first time
-- it hits a product carried by more than one store.
-- ============================================================

CREATE OR REPLACE FUNCTION public.admin_review_product_request(
  p_request_id UUID,
  p_approve BOOLEAN,
  p_rejection_reason TEXT DEFAULT NULL
) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_request RECORD;
  v_product_id UUID;
  v_admin_id UUID := auth.uid();
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can review product requests';
  END IF;

  SELECT * INTO v_request FROM public.product_requests WHERE id = p_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found';
  END IF;

  IF v_request.status != 'pending' THEN
    RAISE EXCEPTION 'Request is already %', v_request.status;
  END IF;

  IF p_approve THEN
    -- Insert into master products
    INSERT INTO public.products (
      name, description, images, category_id, section_id, unit, price
    ) VALUES (
      v_request.name, v_request.description, v_request.images,
      v_request.category_id, v_request.section_id, v_request.unit,
      v_request.proposed_price
    ) RETURNING id INTO v_product_id;

    -- Add a default product_variant to ensure it is purchasable if it has a price
    IF v_request.proposed_price IS NOT NULL AND v_request.proposed_price > 0 THEN
      INSERT INTO public.product_variants (product_id, label, price, mrp, is_default)
      VALUES (v_product_id, COALESCE(v_request.unit, '1 Pack'), v_request.proposed_price, NULL, true);

      -- Add to store_products
      INSERT INTO public.store_products (
        store_id, product_id, price, is_available
      ) VALUES (
        v_request.store_id, v_product_id, v_request.proposed_price, true
      );
    END IF;

    -- Update request
    UPDATE public.product_requests
    SET status = 'approved',
        created_product_id = v_product_id,
        reviewed_by = v_admin_id,
        reviewed_at = now()
    WHERE id = p_request_id;

    -- Notify submitter
    PERFORM public.notify_user(
      v_request.submitted_by,
      'Product Request Approved',
      'Your request for ' || v_request.name || ' has been approved and added to your inventory.',
      'product_request_approved',
      jsonb_build_object('request_id', p_request_id, 'product_id', v_product_id)
    );
  ELSE
    -- Reject
    IF p_rejection_reason IS NULL OR trim(p_rejection_reason) = '' THEN
      RAISE EXCEPTION 'Rejection reason is required';
    END IF;

    UPDATE public.product_requests
    SET status = 'rejected',
        rejection_reason = p_rejection_reason,
        reviewed_by = v_admin_id,
        reviewed_at = now()
    WHERE id = p_request_id;

    -- Notify submitter
    PERFORM public.notify_user(
      v_request.submitted_by,
      'Product Request Rejected',
      'Your request for ' || v_request.name || ' was rejected: ' || p_rejection_reason,
      'product_request_rejected',
      jsonb_build_object('request_id', p_request_id)
    );
  END IF;

  RETURN json_build_object('success', true);
END;
$$;

-- Backfill missing variants for already approved products.
-- DISTINCT ON (p.id) guarantees exactly one row per product even when a
-- product is carried by several stores at different prices — picks the
-- highest available store price as the default (arbitrary but deterministic;
-- adjust the ORDER BY if you'd rather prefer a specific store).
INSERT INTO public.product_variants (product_id, label, price, mrp, is_default)
SELECT DISTINCT ON (p.id)
  p.id, COALESCE(p.unit, '1 Pack'), COALESCE(sp.price, p.price, 0), sp.mrp, true
FROM public.products p
LEFT JOIN public.store_products sp ON sp.product_id = p.id
WHERE NOT EXISTS (SELECT 1 FROM public.product_variants pv WHERE pv.product_id = p.id)
  AND (sp.price IS NOT NULL OR p.price IS NOT NULL)
ORDER BY p.id, sp.price DESC NULLS LAST;