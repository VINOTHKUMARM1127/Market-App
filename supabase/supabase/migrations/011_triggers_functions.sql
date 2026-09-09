-- ============================================================
-- 011_triggers_functions.sql
-- Business logic triggers and helper functions
-- ============================================================

-- -------------------------------------------------------
-- 1. Auto-create user profile on auth signup
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email, name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', ''),
    COALESCE((NEW.raw_user_meta_data->>'role')::public.user_role, 'customer')
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- -------------------------------------------------------
-- 2. Auto-verify customer on first delivered order
-- Checks if this is the customer's first order to reach 'delivered'
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_order_delivered()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_status public.verification_status;
  v_delivered_count INTEGER;
BEGIN
  -- Only act when status changes to 'delivered'
  IF NEW.status = 'delivered' AND (OLD.status IS NULL OR OLD.status != 'delivered') THEN
    -- Check current customer verification status
    SELECT verification_status INTO v_customer_status
    FROM public.users
    WHERE id = NEW.customer_id;

    -- Only auto-verify if currently non_verified
    IF v_customer_status = 'non_verified' THEN
      -- Count delivered orders for this customer (including this one)
      SELECT COUNT(*) INTO v_delivered_count
      FROM public.orders
      WHERE customer_id = NEW.customer_id AND status = 'delivered';

      -- First delivered order → verify
      IF v_delivered_count <= 1 THEN
        UPDATE public.users
        SET verification_status = 'verified'
        WHERE id = NEW.customer_id;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_order_delivered
  AFTER UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.handle_order_delivered();

-- -------------------------------------------------------
-- 3. Log order status changes to order_status_history
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_order_status_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status != OLD.status THEN
    INSERT INTO public.order_status_history (order_id, status, changed_by)
    VALUES (NEW.id, NEW.status, auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_order_status_change
  AFTER UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.handle_order_status_change();

-- Also log initial status on insert
CREATE OR REPLACE FUNCTION public.handle_order_created()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.order_status_history (order_id, status, changed_by)
  VALUES (NEW.id, NEW.status, auth.uid());
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_order_created
  AFTER INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.handle_order_created();

-- -------------------------------------------------------
-- 4. Auto-log commission agreement changes
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_commission_agreement_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.rate != NEW.rate OR OLD.status != NEW.status THEN
    INSERT INTO public.commission_history (
      agreement_id, previous_rate, new_rate,
      previous_status, new_status, changed_by
    )
    VALUES (
      NEW.id, OLD.rate, NEW.rate,
      OLD.status, NEW.status, auth.uid()
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_commission_agreement_change
  AFTER UPDATE ON public.commission_agreements
  FOR EACH ROW EXECUTE FUNCTION public.handle_commission_agreement_change();

-- -------------------------------------------------------
-- 5. Auto-accrue commission on confirmed/delivered orders
-- Sets payable_to based on store's fulfillment_mode:
--   self_fulfilled   → payable_to = 'platform' (store owes platform)
--   commission_only  → payable_to = 'store'    (platform owes store)
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_order_commission()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_agreement RECORD;
  v_store RECORD;
  v_commission_amount NUMERIC(12,2);
  v_payable_to public.commission_payable_to;
BEGIN
  -- Only accrue commission when order is confirmed and has a store
  IF NEW.status = 'confirmed' AND (OLD.status IS NULL OR OLD.status != 'confirmed')
     AND NEW.store_id IS NOT NULL THEN

    -- Get the store's fulfillment mode
    SELECT fulfillment_mode INTO v_store
    FROM public.stores
    WHERE id = NEW.store_id;

    -- Get active commission agreement for this store
    SELECT * INTO v_agreement
    FROM public.commission_agreements
    WHERE store_id = NEW.store_id AND status = 'active'
    ORDER BY effective_from DESC
    LIMIT 1;

    IF v_agreement IS NOT NULL THEN
      -- Calculate commission amount
      IF v_agreement.structure = 'percentage' THEN
        v_commission_amount := (NEW.total * v_agreement.rate / 100);
      ELSE
        v_commission_amount := v_agreement.rate;
      END IF;

      -- Determine payable_to based on fulfillment mode
      IF v_store.fulfillment_mode = 'self_fulfilled' THEN
        v_payable_to := 'platform';
      ELSE
        v_payable_to := 'store';
      END IF;

      -- Insert commission record
      INSERT INTO public.commissions (
        order_id, store_id, amount, rate_applied,
        structure_applied, payable_to
      )
      VALUES (
        NEW.id, NEW.store_id, v_commission_amount, v_agreement.rate,
        v_agreement.structure, v_payable_to
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_order_commission
  AFTER UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.handle_order_commission();

-- -------------------------------------------------------
-- 6. Verification overrides log table (for Phase 7)
-- -------------------------------------------------------
CREATE TABLE public.verification_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  previous_status public.verification_status NOT NULL,
  new_status public.verification_status NOT NULL,
  reason TEXT NOT NULL,
  overridden_by UUID NOT NULL REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_verification_overrides_user ON public.verification_overrides(user_id);

ALTER TABLE public.verification_overrides ENABLE ROW LEVEL SECURITY;

CREATE POLICY "super_admin_verification_overrides_all" ON public.verification_overrides
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
