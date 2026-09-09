-- ============================================================
-- 027_delivery_resubmit_location.sql
-- Add 'location_issue' rejection reason type and a self-serve
-- location resubmission RPC — mirrors the existing documents
-- reattach flow from 020_delivery_reattach_documents.sql.
-- ============================================================

-- 1. Extend the rejection reason enum.
--    Must be its own statement — Postgres cannot read a newly added
--    enum value within the same transaction that adds it.
ALTER TYPE public.delivery_rejection_reason_type ADD VALUE IF NOT EXISTS 'location_issue';

-- 2. Location-only resubmission RPC.
--    Deliberately narrow: only callable by the owning partner, only while
--    rejected, only touches location columns + kyc_status. Never touches
--    verified, name, phone, or documents. No RLS UPDATE policy is added —
--    this RPC remains the only write path, same as every other delivery-
--    partner write in this schema.
CREATE OR REPLACE FUNCTION public.resubmit_delivery_location(
    p_lat DOUBLE PRECISION DEFAULT NULL,
    p_lng DOUBLE PRECISION DEFAULT NULL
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
        RAISE EXCEPTION 'Location can only be resubmitted while your registration is rejected';
    END IF;

    IF p_lat IS NULL OR p_lng IS NULL THEN
        RAISE EXCEPTION 'Location is required to resubmit.';
    END IF;

    UPDATE public.delivery_partners SET
        current_lat = p_lat,
        current_lng = p_lng,
        location_sharing_active = true,
        kyc_status = 'pending',
        rejection_reason_type = NULL,
        rejection_reason = NULL
    WHERE id = v_partner_id;
END;
$$;
