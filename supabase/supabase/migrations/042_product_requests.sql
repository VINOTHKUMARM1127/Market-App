-- ============================================================
-- 042_product_requests.sql
-- Provider product requests and review workflow
-- ============================================================

CREATE TABLE public.product_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES public.users(id),
  name TEXT NOT NULL,
  description TEXT,
  category_id UUID NOT NULL REFERENCES public.categories(id),
  section_id UUID NOT NULL REFERENCES public.sections(id),
  unit TEXT,
  proposed_price NUMERIC(10,2),
  images JSONB DEFAULT '[]'::jsonb,
  status public.store_status NOT NULL DEFAULT 'pending',
  rejection_reason TEXT,
  reviewed_by UUID REFERENCES public.users(id),
  reviewed_at TIMESTAMPTZ,
  created_product_id UUID REFERENCES public.products(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_product_requests_store ON public.product_requests(store_id);
CREATE INDEX idx_product_requests_status ON public.product_requests(status);

ALTER TABLE public.product_requests ENABLE ROW LEVEL SECURITY;

-- Store owners can insert pending requests for their approved store
CREATE POLICY "store_owner_product_requests_insert" ON public.product_requests
  FOR INSERT WITH CHECK (
    status = 'pending' AND 
    EXISTS (
      SELECT 1 FROM public.stores 
      WHERE id = store_id 
        AND owner_id = auth.uid() 
        AND status = 'approved'
    )
  );

-- Store owners can see requests for their store
CREATE POLICY "store_owner_product_requests_select" ON public.product_requests
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.stores 
      WHERE id = store_id 
        AND owner_id = auth.uid()
    )
  );

-- Super admin has full access
CREATE POLICY "super_admin_product_requests_all" ON public.product_requests
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE TRIGGER set_product_requests_updated_at
  BEFORE UPDATE ON public.product_requests
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Notify admins when a new request is created
CREATE OR REPLACE FUNCTION notify_admins_of_product_request()
RETURNS TRIGGER AS $$
DECLARE
  admin_rec RECORD;
BEGIN
  FOR admin_rec IN (SELECT id FROM public.users WHERE role = 'super_admin')
  LOOP
    PERFORM public.notify_user(
      admin_rec.id,
      'New Product Request',
      'Store requested to add: ' || NEW.name,
      'product_request_admin',
      jsonb_build_object('request_id', NEW.id, 'store_id', NEW.store_id)
    );
  END LOOP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER notify_admins_on_new_product_request
  AFTER INSERT ON public.product_requests
  FOR EACH ROW
  EXECUTE FUNCTION notify_admins_of_product_request();

-- RPC for admins to review a product request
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
      name, description, images, category_id, section_id, unit
    ) VALUES (
      v_request.name, v_request.description, v_request.images, 
      v_request.category_id, v_request.section_id, v_request.unit
    ) RETURNING id INTO v_product_id;

    -- Add to store_products if price was provided
    IF v_request.proposed_price IS NOT NULL AND v_request.proposed_price > 0 THEN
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
