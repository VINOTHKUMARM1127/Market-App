-- ============================================================
-- 020_delivery_reattach_documents.sql
-- Lets a rejected delivery partner fix and resubmit just their
-- Aadhar/License, instead of deleting and re-registering from scratch.
-- ============================================================

-- -------------------------------------------------------
-- 1. Structured rejection reason type
--    Free-text rejection_reason (already on delivery_partners) stays as the
--    human-readable detail. This new column is what the app branches on:
--    only a "documents_unclear" rejection should offer self-serve reattach.
-- -------------------------------------------------------
CREATE TYPE public.delivery_rejection_reason_type AS ENUM ('documents_unclear', 'other');

ALTER TABLE public.delivery_partners
  ADD COLUMN rejection_reason_type public.delivery_rejection_reason_type;

-- -------------------------------------------------------
-- 2. KYC history log
--    A partner can now cycle through reject -> resubmit -> reject more than
--    once. Keep every transition (same audit pattern as commission_history)
--    instead of only ever holding the latest reason.
-- -------------------------------------------------------
CREATE TABLE public.delivery_partner_kyc_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID NOT NULL REFERENCES public.delivery_partners(id) ON DELETE CASCADE,
  kyc_status public.kyc_status NOT NULL,
  rejection_reason_type public.delivery_rejection_reason_type,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_delivery_partner_kyc_history_partner
  ON public.delivery_partner_kyc_history(partner_id);

ALTER TABLE public.delivery_partner_kyc_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "super_admin_delivery_kyc_history_all" ON public.delivery_partner_kyc_history
  FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

CREATE POLICY "delivery_partner_kyc_history_select_own" ON public.delivery_partner_kyc_history
  FOR SELECT USING (
    partner_id IN (SELECT id FROM public.delivery_partners WHERE user_id = auth.uid())
  );
-- No INSERT/UPDATE/DELETE policy for any client role — rows are only ever
-- written by the trigger below, which bypasses RLS.

-- Auto-log every kyc_status transition (admin reject, admin approve, and the
-- resubmit-back-to-pending flip below) with zero extra app-side code needed.
CREATE OR REPLACE FUNCTION public.log_delivery_kyc_status_change()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.kyc_status IS DISTINCT FROM OLD.kyc_status THEN
    INSERT INTO public.delivery_partner_kyc_history
      (partner_id, kyc_status, rejection_reason_type, rejection_reason)
    VALUES
      (NEW.id, NEW.kyc_status, NEW.rejection_reason_type, NEW.rejection_reason);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_delivery_partner_kyc_status_change
  AFTER UPDATE ON public.delivery_partners
  FOR EACH ROW EXECUTE FUNCTION public.log_delivery_kyc_status_change();

-- -------------------------------------------------------
-- 3. Documents-only resubmission RPC
--    Deliberately narrow: only callable by the owning partner, only while
--    rejected, only touches aadhar_url/license_url + kyc_status. Never
--    touches verified, name, or phone. No RLS UPDATE policy is added for
--    delivery_partners — this RPC remains the only write path, same as
--    update_delivery_location() in 017_provider_app.sql.
-- -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resubmit_delivery_documents(
  p_aadhar_url TEXT DEFAULT NULL,
  p_license_url TEXT DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_partner_id UUID;
  v_status public.kyc_status;
BEGIN
  SELECT id, kyc_status INTO v_partner_id, v_status
  FROM public.delivery_partners
  WHERE user_id = auth.uid();

  IF v_partner_id IS NULL THEN
    RAISE EXCEPTION 'No delivery partner registration found for this account';
  END IF;

  IF v_status != 'rejected' THEN
    RAISE EXCEPTION 'Documents can only be resubmitted while your registration is rejected';
  END IF;

  IF p_aadhar_url IS NULL AND p_license_url IS NULL THEN
    RAISE EXCEPTION 'At least one document must be provided';
  END IF;

  UPDATE public.delivery_partners SET
    aadhar_url = COALESCE(p_aadhar_url, aadhar_url),
    license_url = COALESCE(p_license_url, license_url),
    kyc_status = 'pending',
    rejection_reason_type = NULL,
    rejection_reason = NULL
  WHERE id = v_partner_id;
END;
$$;
